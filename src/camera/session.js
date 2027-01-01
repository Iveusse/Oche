// Côté téléphone caméra : ouvre la caméra, reconnaît la cible, lit les fléchettes et raconte tout à onState / onImage.
import { calibrate, project, unproject } from './engine.js';
import { MARKS, R, polar, same, label } from './board.js';
import { findBoard } from './finder.js';
import { compare, score } from './compare.js';
import * as db from './store.js';
import { createTrace } from './trace.js';
import * as motion from './motion.js';

const ENGINE = 3; // à augmenter quand la lecture change : on n'envoie que les erreurs du moteur actuel
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const canvas = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d', { willReadFrequently: true })]; };
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(`oche.cam.${k}`)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(`oche.cam.${k}`, JSON.stringify(v)); } catch { /* tant pis */ } } };

export function createSession(video, { onState, onImage, onSend = null }) {
  const G = { phase: 'off', status: '', info: null, turn: null, n: 0, visits: 0, visit: false, pending: null, tally: ls.get('tally3', { n: 0, ok: 0 }), ratios: ls.get('ratios', []), log: [], closed: false, high: ls.get('high', true) };
  const [work, wg] = canvas(); const [tiny, tg] = canvas(); const [fc, fg] = canvas(); const [out, og] = canvas();
  let stream = null; let lock = null; let run = 0; let reopening = false;
  // ---------- calcul dans un worker ----------
  const wk = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); const wait = new Map(); let wn = 0; let ids = 0;
  wk.onmessage = ({ data }) => { const p = wait.get(data.n); wait.delete(data.n); if (!p) return; if (data.err) p.ko(new Error(data.err)); else p.ok(data.r); };
  wk.onerror = (e) => { for (const p of wait.values()) p.ko(new Error(e.message || 'worker')); wait.clear(); };
  const ask = (op, o = {}, tr = []) => new Promise((ok, ko) => { const n = ++wn; wait.set(n, { ok, ko }); wk.postMessage({ n, op, ...o }, tr); });

  const trace = createTrace();
  const note = (m) => { G.log = [...G.log, { t: Date.now(), m }].slice(-60); trace.add('note', m); };
  const pub = () => { const t = G.turn; onState({ phase: G.phase, status: G.status, info: G.info, visits: G.visits, tally: G.tally, up: G.up || null, turn: t && { id: t.id, cmp: t.cmp || null, cleared: t.cleared, darts: t.darts.map((d) => ({ id: d.id, seg: d.hit.seg, mult: d.hit.mult, x: +(d.xy[0] / 170).toFixed(4), y: +(d.xy[1] / 170).toFixed(4), sure: !d.guessed && d.sure >= 0.35, near: d.near })) } }); };
  const say = (t) => { if (t !== G.status) { note(t); G.status = t; pub(); } };
  const phase = (p, info = null) => { G.phase = p; G.info = info; pub(); };

  // ---------- caméra, et chien de garde si elle se fige ----------
  const beat = { t: 0, v: -1, n: 0, frames: 0 }; const rvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype; const count = () => { beat.frames++; if (!G.closed) video.requestVideoFrameCallback(count); }; if (rvfc) video.requestVideoFrameCallback(count);
  async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('nocam'), { name: 'NotFoundError' });
    stream?.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: G.high ? 3840 : 1920 }, height: { ideal: G.high ? 2160 : 1080 } } });
    video.srcObject = stream; await video.play(); for (let i = 0; i < 40 && !video.videoWidth; i++) await sleep(50); beat.t = Date.now();
  }
  const awake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } };
  const guard = setInterval(async () => {
    if (!stream || document.hidden || reopening || G.phase === 'off') { beat.t = Date.now(); return; }
    const tk = stream.getVideoTracks()[0]; const dead = !tk || tk.readyState !== 'live'; const v = rvfc ? beat.frames : video.currentTime;
    if (!dead && !tk.muted && !video.paused && v !== beat.v) { beat.v = v; beat.t = Date.now(); return; }
    if (video.paused) video.play().catch(() => {}); if (!dead && Date.now() - beat.t < 2500) return;
    reopening = true; beat.n++; note('caméra figée, relance');
    try { if (beat.n >= 3 && G.phase !== 'play') { G.high = false; ls.set('high', false); } await openCamera(); G.prev = null; G.dirty = true; } catch { say('La caméra ne répond plus : touche l\'écran du téléphone caméra'); }
    beat.t = Date.now(); reopening = false;
  }, 700);
  const onVis = () => { if (document.hidden) return; awake(); video.play().catch(() => {}); G.prev = null; };
  document.addEventListener('visibilitychange', onVis);

  // ---------- images envoyées à l'autre téléphone ----------
  function sendImage(src, sx, sy, sw, sh, max, q, kind, over, tips = []) {
    const k = Math.min(1, max / Math.max(sw, sh)); out.width = Math.round(sw * k); out.height = Math.round(sh * k); og.imageSmoothingQuality = 'high'; og.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height); if (over) over(og, k);
    let url = out.toDataURL('image/jpeg', q); if (url.length > 230000) url = out.toDataURL('image/jpeg', q * 0.55); if (url.length > 230000) return; // limite du canal : 256 Ko
    onImage({ src: url, kind, w: out.width, h: out.height, tips });
  }
  function overlay(g, cal, map) {
    g.strokeStyle = '#c8f031'; g.lineWidth = 1.5; const line = (P) => { g.beginPath(); P.forEach((p, i) => { const [x, y] = map(project(cal, ...p)); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); };
    for (const r of Object.values(R)) line(Array.from({ length: 73 }, (_, i) => polar(r, i * 5))); for (let i = 0; i < 20; i++) line([polar(R.outerBull, i * 18 + 9), polar(R.doubleOut, i * 18 + 9)]);
    const [x, y] = map(project(cal, ...polar(197, 0))); g.font = '800 30px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.strokeStyle = '#000'; g.strokeText('20', x, y); g.fillStyle = '#c8f031'; g.fillText('20', x, y);
  }

  // ---------- trouver la cible et calibrer, sans toucher au téléphone ----------
  function seek(src, W, H) {
    const f = Math.min(1, 700 / Math.max(W, H)); fc.width = Math.round(W * f); fc.height = Math.round(H * f); fg.imageSmoothingQuality = 'high'; fg.drawImage(src, 0, 0, fc.width, fc.height); const im = fg.getImageData(0, 0, fc.width, fc.height);
    const r = findBoard({ w: fc.width, h: fc.height, data: im.data }, { cx: fc.width / 2, cy: fc.height / 2, s: Math.max(fc.width, fc.height) / 2 }); return r && r.turns.map((t) => ({ q: t.q, marks: t.marks.map(([x, y]) => [x / f, y / f]) }));
  }
  const gapOf = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
  const sizeOf = (m) => Math.hypot(m[0][0] - m[2][0], m[0][1] - m[2][1]);
  function cropFor(m, W, H) {
    const xs = m.map((t) => t[0]); const ys = m.map((t) => t[1]); const x0 = Math.min(...xs); const x1 = Math.max(...xs); const y0 = Math.min(...ys); const y1 = Math.max(...ys);
    const g = 0.26 * Math.max(x1 - x0, y1 - y0); const x = Math.max(0, Math.floor(x0 - g)); const y = Math.max(0, Math.floor(y0 - g)); const w = Math.min(W, Math.ceil(x1 + g)) - x; const h = Math.min(H, Math.ceil(y1 + g)) - y; const k = Math.min(1, 1350 / Math.max(w, h)); return { x, y, w, h, k, ow: Math.round(w * k), oh: Math.round(h * k) };
  }
  const freeze = () => { const [c, g] = canvas(); c.width = video.videoWidth; c.height = video.videoHeight; g.drawImage(video, 0, 0); return c; };
  function fit(shot, marks) {
    const c = cropFor(marks, shot.width, shot.height); const [o, q] = canvas(); o.width = c.ow; o.height = c.oh; q.imageSmoothingQuality = 'high'; q.drawImage(shot, c.x, c.y, c.w, c.h, 0, 0, c.ow, c.oh); const im = q.getImageData(0, 0, c.ow, c.oh);
    const cam = { cx: (shot.width / 2 - c.x) * c.k, cy: (shot.height / 2 - c.y) * c.k, s: (Math.max(shot.width, shot.height) / 2) * c.k };
    const r = calibrate({ w: c.ow, h: c.oh, data: im.data }, marks.map(([x, y]) => [(x - c.x) * c.k, (y - c.y) * c.k]), MARKS.map((m) => m.at), cam); if (!r || r.rms > 1.1) return null;
    const { N, t } = r.cal.pose; const angle = (Math.acos(Math.min(1, Math.abs((N[0] * t[0] + N[1] * t[1] + N[2] * t[2]) / (Math.hypot(...t) * Math.hypot(...N))))) * 180) / Math.PI;
    return { cal: r.cal, rms: r.rms, crop: c, angle, img: { w: c.ow, h: c.oh, data: im.data }, canvas: o };
  }
  function showCheck() { const f = G.fit; const tips = []; if (f.angle < 22) tips.push('trop de face, décale le téléphone sur le côté'); if (f.angle > 58) tips.push('trop rasant, remets-le un peu plus en face'); if (sizeOf(G.found.marks) < 480) tips.push('rapproche le téléphone');
    phase('check', { angle: Math.round(f.angle), rms: +f.rms.toFixed(1), tips }); sendImage(f.canvas, 0, 0, f.crop.ow, f.crop.oh, 720, 0.7, 'check', (g, k) => overlay(g, f.cal, ([x, y]) => [x * k, y * k])); }
  async function search() {
    const me = ++run; G.turn = null; G.fit = null; G.found = null; G.status = ''; phase('search', { found: false }); let last = null; let since = 0; let sent = 0; let miss = 0;
    while (me === run) {
      await sleep(320); if (me !== run) return; if (!video.videoWidth || document.hidden || reopening) continue; const W = video.videoWidth; const H = video.videoHeight; const t = seek(video, W, H);
      if (G.phase === 'check') { // calibration proposée : si le téléphone bouge, on recommence tout seul
        if (!t) { if (++miss > 6) { miss = 0; phase('search', { found: false }); last = null; } continue; } miss = 0; const cur = t.find((q) => gapOf(q.marks, G.found.marks) < sizeOf(G.found.marks) * 0.012); if (!cur) { phase('search', { found: true }); last = null; } continue;
      }
      if (t && last && gapOf(t[0].marks, last) < sizeOf(last) * 0.006) { if (Date.now() - since > 1300) { const shot = freeze(); const t2 = seek(shot, W, H); const f = t2 && fit(shot, t2[0].marks); if (f) { G.turns = t2; G.found = t2[0]; G.fit = f; G.shot = shot; G.vw = W; showCheck(); continue; } since = Date.now(); } } else since = Date.now();
      last = t ? t[0].marks : null; const found = !!t; if (!G.info || G.info.found !== found) phase('search', { found });
      if (Date.now() - sent > 900) { sent = Date.now(); sendImage(video, 0, 0, W, H, 420, 0.5, 'search'); }
    }
  }
  function turn20() { if (G.phase !== 'check') return; const o = [...G.turns].sort((a, b) => a.q - b.q); for (let i = 1; i <= o.length; i++) { const n = o[(o.findIndex((t) => t.q === G.found.q) + i) % o.length]; const f = fit(G.shot, n.marks); if (f) { G.found = n; G.fit = f; showCheck(); return; } } }

  // ---------- jeu ----------
  async function grab(n = 4) { const c = G.crop; if (work.width !== c.ow || work.height !== c.oh) { work.width = c.ow; work.height = c.oh; } wg.imageSmoothingQuality = 'high'; if (!G.acc || G.acc.length !== c.ow * c.oh * 4) G.acc = new Uint16Array(c.ow * c.oh * 4); const acc = G.acc.fill(0);
    for (let i = 0; i < n; i++) { wg.drawImage(video, c.x, c.y, c.w, c.h, 0, 0, c.ow, c.oh); const d = wg.getImageData(0, 0, c.ow, c.oh).data; for (let j = 0; j < d.length; j++) acc[j] += d[j]; await sleep(34); }
    const o = new Uint8ClampedArray(acc.length); for (let j = 0; j < o.length; j++) o[j] = acc[j] / n; return { w: c.ow, h: c.oh, data: o }; }
  async function take() { const img = await grab(); const id = ++ids; const r = await ask('load', { id, img }, [img.data.buffer]); return { id, ...r }; }
  const tidy = () => ask('keep', { ids: [G.empty, G.ref, G.turn?.last, ...(G.turn ? [...G.turn.darts, ...G.turn.ghosts] : []).flatMap((d) => [d.before, d.after])] });
  function small() { const c = G.crop; const w = 200; const h = Math.round((w * c.h) / c.w); if (tiny.width !== w || tiny.height !== h) { tiny.width = w; tiny.height = h; } tg.drawImage(video, c.x, c.y, c.w, c.h, 0, 0, w, h); const d = tg.getImageData(0, 0, w, h).data; const o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = (d[i * 4] + 2 * d[i * 4 + 1] + d[i * 4 + 2]) >> 2; return o; }
  const moved = (a, b) => motion.moved(a, b, G.zone); const changed = (a, b) => motion.changed(a, b, G.zone);
  const ratio = () => { const r = G.ratios; return r.length >= 5 ? [...r].sort((a, b) => a - b)[r.length >> 1] : 0; };
  const inPlay = () => (G.turn && !G.turn.cleared ? G.turn.darts : []);
  const boardImage = () => sendImage(work, 0, 0, work.width, work.height, 760, 0.62, 'play', null, inPlay().map((d) => ({ id: d.id, x: d.tip[0] / work.width, y: d.tip[1] / work.height })));

  async function play() {
    const f = G.fit; if (!f) return; const me = ++run; G.cal = f.cal; G.crop = f.crop; G.turn = null; G.phase = 'play'; G.info = null; G.shot = null; say('Je regarde la cible vide…'); pub();
    const w = 200; const h = Math.round((w * G.crop.h) / G.crop.w); const k = G.crop.ow / w; G.zone = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [X, Y] = unproject(G.cal, x * k, y * k); G.zone[y * w + x] = X * X + Y * Y < 205 * 205 ? 1 : 0; }
    await ask('base', { id: 0, img: { ...f.img, data: new Uint8ClampedArray(f.img.data) }, c: { H: G.cal.H, k: G.cal.k, cam: G.cal.cam, rings: G.cal.rings } }); if (me !== run) return; let id = 0;
    for (let i = 0; !id; i++) { const c = await take(); if (me !== run) return; if (c.ok) { const d = await ask('detect', { a: 0, b: c.id }); if (me !== run) return; if (d.area < 160 || (i > 14 && d.kind === 'none')) { id = c.id; break; } } if (i > 1) say('Dégage la cible, je prends l\'image de départ'); await sleep(400); }
    G.empty = G.ref = id; G.prev = G.seen = null; G.faint = G.late = 0; G.state = 'jeu'; G.calm = 0; G.lost = 0; G.dirty = false; say('Prêt'); boardImage(); tick(me);
  }
  async function tick(me) {
    let busy = 0; let peak = 0; let last = Date.now();
    while (me === run) {
      await sleep(110); if (me !== run) return; if (Date.now() - last > 600) trace.add('trou', Date.now() - last); last = Date.now(); if (document.hidden || reopening || video.readyState < 2) continue; if (video.videoWidth !== G.vw) { search(); return; }
      const s = small(); if (!G.prev) { G.prev = s; continue; } const m = moved(G.prev, s); G.prev = s;
      if (m > 0.004) { if (m > 0.2) G.visit = true; G.calm = 0; G.dirty = true; if (!busy) { busy = Date.now(); peak = 0; trace.add('bouge', m); } peak = Math.max(peak, m); if (Date.now() - busy > 6000 && G.state === 'jeu') say('Ça bouge devant la cible, j\'attends'); continue; } if (busy) { trace.add('calme', peak); busy = 0; }
      // quelque chose de nouveau depuis la dernière photo, sans vrai mouvement : trois fois de suite, on regarde
      G.faint = !G.dirty && G.state === 'jeu' && inPlay().length < 3 && Date.now() - (G.fresh || 0) > 800 && changed(G.seen, s) ? (G.faint || 0) + 1 : 0; if (G.faint >= 3) { trace.add('discret'); G.faint = 0; G.dirty = true; G.calm = 2; }
      if (!G.dirty) { if ((G.state === 'jeu' && !inPlay().length && Date.now() - (G.fresh || 0) > 12000) || (G.lost && Date.now() - G.lost > 1500)) G.dirty = true; else continue; }
      if (++G.calm < 3) continue; G.dirty = false; G.fresh = Date.now(); const from = Date.now(); try { await look(me); } catch (e) { note(`erreur ${e.message}`); } trace.add('analyse', Date.now() - from); last = Date.now();
    }
  }
  const found = () => { G.lost = 0; };
  async function look(me) {
    const from = Date.now(); const cur = await take(); if (me !== run) return; trace.add('photo', Date.now() - from); const end = small(); const late = changed(G.prev, end) && (G.late = (G.late || 0) + 1) < 4; // une fléchette arrivée pendant la photo y serait transparente
    if (late || moved(G.prev, end) > 0.004) { trace.add('rebouge'); G.dirty = true; G.calm = 0; return; } G.late = 0; G.seen = G.prev; if (!cur.ok) { await lostBoard(me, cur); return; }
    const on = inPlay(); let area = 0;
    if (on.length) {
      const e = await ask('detect', { a: G.empty, b: cur.id }); if (me !== run) return; area = e.area; const peak = Math.max(G.areaE || 0, 1);
      // retirées ? La cible n'est jamais tout à fait comme avant (trous, cible qui a tourné, lumière) : on regarde surtout ce qui a disparu
      const typed = G.turn.hits && G.visit && (e.kind === 'none' || area < peak * 0.7); // la volée est saisie et quelqu'un est passé devant la cible
      if (e.kind === 'big') G.outAt = 0; else if (typed || area < 160 || (e.kind !== 'dart' && area < peak * 0.4)) { note(`cible vidée (${Math.round(area)} / ${Math.round(peak)} mm²)`); cleared(cur.id); return; }
      if (area < peak - Math.max(70, peak * 0.12)) { if (G.state !== 'retrait') { G.state = 'retrait'; G.outAt = Date.now(); note(`retrait (${Math.round(area)} / ${Math.round(peak)} mm²)`); } found(); say('Fléchettes en cours de retrait'); setTimeout(() => { G.dirty = true; }, 1500); return; } if (G.state === 'retrait') { if (e.kind === 'big') return; G.state = 'jeu'; }
    }
    if (on.length) G.turn.last = cur.id; // dernière image calme avec des fléchettes : une fléchette pas vue peut y être
    const opt = { a: G.ref, tipRatio: ratio(), max: Math.max(1, 3 - on.length) }; let r = await ask('darts', { ...opt, b: cur.id }); if (me !== run) return; if (r.kind === 'big') { await lostBoard(me, cur, true); return; } found();
    if (r.kind === 'none') { trace.add('rien', r.area); if (r.area > 60 && !r.odd) await odd('changement sans fléchette lue', { area: r.area }); if (!on.length && G.visit) { G.visit = false; G.visits++; note('passage devant la cible, rien lu'); pub(); } if (r.odd) { await odd('forme bizarre', { area: r.area }); note(`ignoré, pas une fléchette (${Math.round(r.area)} mm²)`); } G.ref = cur.id; if (!on.length) G.empty = cur.id; if (on.length < 3) say('Prêt'); tidy(); return; }
    if (on.length >= 3) return; let after = cur.id;
    if (!r.hit.mult || r.guessed || r.len3 > 220 || r.dev > 0.6) {
      await sleep(250); const c2 = await take(); if (me !== run) return; const r2 = c2.ok ? await ask('darts', { ...opt, b: c2.id }) : { kind: 'none' }; if (me !== run) return;
      if (r2.kind !== 'dart' || Math.hypot(r2.x - r.x, r2.y - r.y) > 10) { note(`non confirmée : ${label(r.hit)}`); await odd('non confirmée', { hit: r.hit, tip: r.tip }); G.dirty = true; G.calm = 0; if ((G.doubt = (G.doubt || 0) + 1) > 3) { G.doubt = 0; if (c2.ok) G.ref = c2.id; } return; } r = r2; after = c2.id;
    }
    G.doubt = 0; await ask('commit'); const before = G.ref; G.ref = after; G.areaE = Math.max(area || r.area, on.length ? G.areaE || 0 : 0); if (r.ratio && r.sure > 0.35) { G.ratios = [...G.ratios, r.ratio].slice(-40); ls.set('ratios', G.ratios); }
    if (!G.turn || G.turn.cleared) { G.turn = { id: `${Date.now().toString(36)}`, darts: [], ghosts: [], cleared: false }; G.n = 0; if (G.pending) { clearTimeout(G.pending.h); G.turn.hits = G.pending.hits; G.pending = null; } }
    G.visit = false; for (const q of [r, ...(r.more || [])]) { G.turn.darts.push({ id: `${G.turn.id}.${++G.n}`, hit: q.hit, got: q.hit, tip: q.tip, xy: [q.x, q.y], sure: q.sure, guessed: q.guessed, near: q.near.slice(0, 4), before, after, ratio: ratio() }); note(`lue ${label(q.hit)}${r.more?.length ? ' (plusieurs d\'un coup)' : ''}`); }
    settle(G.turn);
    G.status = 'Prêt'; pub(); boardImage(); tidy();
  }
  function cleared(id) {
    found(); G.visit = false; const t = G.turn; G.empty = G.ref = id; ask('clear'); G.areaE = 0; G.state = 'jeu'; if (t && !t.cleared) { t.cleared = true; settle(t); } G.status = 'Prêt'; pub(); boardImage(); tidy();
  }
  // demandé depuis l'autre téléphone : les fléchettes sont retirées, on repart de ce qu'on voit
  async function next() {
    if (G.phase !== 'play') return; const me = run; note('volée suivante demandée'); for (let i = 0; i < 6; i++) { const c = await take(); if (me !== run) return; if (c.ok) { if (G.turn && G.turn.cleared) { G.empty = G.ref = c.id; ask('clear'); G.state = 'jeu'; found(); say('Prêt'); boardImage(); } else cleared(c.id); G.prev = null; G.dirty = false; return; } await sleep(300); }
    if (G.turn && !G.turn.cleared) { G.turn.cleared = true; record(G.turn); } search();
  }
  async function lostBoard(me, cur, seen) {
    if (!G.lost) { G.lost = Date.now(); G.tries = 0; note(`cible perdue (${Math.round(cur.move)} px, ${Math.round(cur.good * 100)} %)`); await odd(seen ? 'image très différente' : 'cible perdue', { move: cur.move, good: cur.good }); return; }
    G.lost = Date.now(); G.tries++; const on = inPlay().length;
    if (seen) { if (!on && G.tries >= 2) { G.empty = G.ref = cur.id; ask('clear'); found(); say('Prêt'); } else if (G.tries >= 2) say('L\'image a beaucoup changé : retire les fléchettes, puis touche Volée suivante'); return; }
    if (on) { say('Je ne reconnais plus la cible : retire les fléchettes, puis touche Volée suivante'); if (G.tries > 6) { G.turn.cleared = true; record(G.turn); pub(); } return; }
    if (G.tries < 2) { say('Je cherche la cible…'); return; }
    const s = freeze(); const t = seek(s, s.width, s.height); if (me !== run) return; if (!t) { say('Je ne vois plus la cible en entier'); return; }
    const old = MARKS.map((m) => project(G.cal, ...m.at)).map(([x, y]) => [x / G.crop.k + G.crop.x, y / G.crop.k + G.crop.y]); const best = [...t].sort((a, b) => gapOf(a.marks, old) - gapOf(b.marks, old))[0]; const f = fit(s, best.marks); if (!f || f.rms > 0.9) { say('Je ne vois plus bien la cible'); return; }
    G.fit = f; G.found = best; G.vw = s.width; note('téléphone déplacé, recalé'); play();
  }

  // ---------- la volée saisie à la main sur l'autre téléphone sert de corrigé ----------
  const tallyUp = (cmp, k) => { const c = score(cmp); G.tally = { n: G.tally.n + k * c.n, ok: G.tally.ok + k * c.ok }; ls.set('tally3', G.tally); };
  function settle(t) {
    if (t.hits) { t.cmp = compare([...t.darts, ...t.ghosts].map((d) => ({ id: d.id, got: d.got, near: d.near })), t.hits); if (t.cleared) { if (t.counted) tallyUp(t.counted, -1); t.counted = t.cmp; tallyUp(t.cmp, 1); note(`corrigé : ${t.cmp.map((c) => `${c.got ? label(c.got) : 'pas vue'}/${c.truth ? (c.truth.any ? 'ailleurs' : label(c.truth)) : 'fantôme'}`).join(' ')}`); } }
    return record(t);
  }
  function turnTruth(hits, redo) {
    if (G.phase !== 'play') return; const t = G.turn;
    if (t && (!t.hits || redo)) { t.hits = hits; settle(t); pub(); return; }
    // rien lu pour l'instant : la caméra a peut-être un temps de retard, sinon la volée n'a pas été vue
    clearTimeout(G.pending?.h); G.pending = { hits, h: setTimeout(async () => { const p = G.pending; G.pending = null; if (!p) return; const cmp = compare([], p.hits); if (!cmp.length) return; tallyUp(cmp, 1); oddAt = 0; await odd('volée non vue', { hits: p.hits }); G.turn = { id: `${Date.now().toString(36)}`, darts: [], ghosts: [], cleared: true, hits: p.hits, cmp, counted: cmp }; pub(); }, 6000) };
  }

  // ---------- images gardées sur ce téléphone, pour améliorer la lecture ----------
  const saved = new Map(); const jpg = (c) => new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('jpeg'))), 'image/jpeg', 0.88));
  async function saveIm(k) { if (!saved.has(k)) { const { img } = await ask('get', { id: k }); if (!img) throw new Error('image'); const [c, g] = canvas(); c.width = img.w; c.height = img.h; g.putImageData(new ImageData(img.data, img.w, img.h), 0, 0); const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`; await db.putFrame(id, await jpg(c)); saved.set(k, id); } return saved.get(k); }
  const wrong = (d) => !d.truth?.any && !same(d.got, d.truth);
  async function record(t) {
    const all = [...t.darts, ...t.ghosts]; if (!all.length) return; const by = t.cmp && new Map(t.cmp.filter((c) => c.id).map((c) => [c.id, c.truth])); const missed = (t.cmp || []).filter((c) => !c.got);
    const prevSave = t.saving; t.saving = (async () => { try { await prevSave; const darts = []; for (const d of all) darts.push({ key: d.id, before: await saveIm(d.before), after: await saveIm(d.after), got: d.got, truth: by ? by.get(d.id) ?? null : t.fix?.[d.id] !== undefined ? t.fix[d.id] : d.hit, xy: d.xy, sure: d.sure, guessed: !!d.guessed, ratio: d.ratio }); for (const c of missed) darts.push({ key: 'missed', before: darts[0].before, after: t.last ? await saveIm(t.last) : darts[darts.length - 1].after, got: null, truth: c.truth }); t.rec = { id: t.rec?.id || Date.now(), w: G.crop.ow, h: G.crop.oh, cal: { H: G.cal.H, k: G.cal.k, cam: G.cal.cam, rings: G.cal.rings }, engine: ENGINE, checked: !!t.hits, done: !!(t.cleared || t.final), darts, trace: trace.tail(80) }; if (t.fix && !by) for (const d of darts) if (t.fix[d.key] !== undefined) d.truth = t.fix[d.key]; await db.putTurn(t.rec); if (t.cleared) later(4000); if (t.cleared) db.prune((x) => x.darts.some(wrong)).catch(() => {}); } catch (e) { note(`volée non gardée ${e.message}`); } })();
  }
  let oddAt = 0; async function odd(kind, extra) { if (Date.now() - oddAt < 4000 || !work.width) return; oddAt = Date.now(); try { const id = Date.now(); const image = `souci_${id.toString(36)}`; await db.putFrame(image, await jpg(work)); const ref = await saveIm(G.ref).catch(() => null); await db.putOdd({ id, kind, image, ref, cal: { H: G.cal.H, k: G.cal.k, cam: G.cal.cam, rings: G.cal.rings }, engine: ENGINE, w: work.width, h: work.height, ...extra, log: G.log.slice(-8), trace: trace.tail(80) }); later(4000); } catch { /* tant pis */ } }
  // le vrai score, corrigé sur l'autre téléphone (hit = null : il n'y avait pas de fléchette)
  async function truth(id, hit) {
    const t = G.turn; if (!t) return; t.fix = { ...(t.fix || {}), [id]: hit }; const i = t.darts.findIndex((d) => d.id === id);
    if (i >= 0) { if (hit) t.darts[i].hit = hit; else { const [d] = t.darts.splice(i, 1); t.ghosts.push(d); if (!t.darts.length && !t.cleared) { G.empty = G.ref; ask('clear'); t.cleared = true; record(t); } } pub(); }
    if (t.saving) { await t.saving; if (t.rec) { const d = t.rec.darts.find((q) => q.key === id); if (d) { d.truth = hit; db.putTurn(t.rec).then(() => later(4000)).catch(() => {}); } } }
  }
  async function errors() { const all = (await db.allTurns()).filter((t) => t.engine === ENGINE); return { bad: all.filter((t) => t.darts.some(wrong)), good: all.filter((t) => t.checked && !t.darts.some(wrong)).slice(-10), inc: (await db.allOdd()).filter((o) => o.engine === ENGINE), all }; }
  async function errorsZip() {
    const e = await errors(); const { inc, all } = e; const bad = [...e.bad, ...e.good]; // quelques volées justes aussi, pour vérifier qu'un réglage ne les casse pas
    const idsF = [...new Set([...bad.flatMap((t) => t.darts.flatMap((d) => [d.before, d.after])), ...inc.flatMap((o) => [o.image, o.ref])].filter(Boolean))]; const n = all.reduce((a, t) => a + t.darts.length, 0); const ko = all.reduce((a, t) => a + t.darts.filter(wrong).length, 0);
    const files = [{ name: 'resultats.json', blob: new Blob([JSON.stringify({ version: 'oche-3', bilan: { ...G.tally, gardees: n, fausses: ko }, ua: navigator.userAgent, video: [video.videoWidth, video.videoHeight], turns: bad, incidents: inc, log: G.log })]) }]; for (const id of idsF) { const f = await db.getFrame(id); if (f) files.push({ name: `${id}.jpg`, blob: f }); }
    return new File([await db.zip(files)], 'oche-camera-erreurs.zip', { type: 'application/zip' });
  }

  // ---------- envoi automatique dans la base privée (si l'autre téléphone l'autorise) ----------
  let share = false; let again = null; const done = ls.get('sent', {}); const b64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => ko(r.error); r.readAsDataURL(blob); });
  const later = (ms) => { if (!share || G.closed) return; clearTimeout(again); again = setTimeout(flush, ms); };
  let current = null; const flush = () => { current = (current || Promise.resolve()).then(push, push); return current; }; // un envoi à la fois
  async function push() {
    if (!share || !onSend) return false; let ok = true; let full = false; const tell = (v) => { if (G.wrapping) return; G.up = v; pub(); };
    try {
      const e = await errors(); const list = [...e.bad.filter((t) => t.done).map((t) => ['turn', t]), ...e.inc.map((o) => ['odd', o]), ...e.good.filter((t) => t.done).map((t) => ['good', t])];
      for (const [kind, o] of list) {
        const id = `${kind === 'odd' ? 'o' : 't'}${o.id}`; const sig = kind === 'odd' ? 'o' : JSON.stringify(o.darts.map((d) => [d.key, d.truth])); if (done[id] === sig) continue; if (kind === 'good' && !done[id] && (done.good || 0) >= 15) continue; if (G.up !== 'sending') tell('sending');
        const fr = [...new Set(kind === 'odd' ? [o.image, o.ref] : o.darts.flatMap((d) => [d.before, d.after]))].filter(Boolean);
        for (const f of fr) { if (full) break; if (done[`f${f}`]) continue; const blob = await db.getFrame(f); if (!blob) continue; if ((await onSend('oche_cam_frame', { p_id: f, p_jpg: await b64(blob) })) === 'full') { note('base pleine, images gardées ici'); full = true; break; } done[`f${f}`] = 1; }
        if ((await onSend('oche_cam_report', { p_id: id, p_kind: kind === 'odd' ? 'odd' : 'turn', p_data: { ...o, video: [video.videoWidth, video.videoHeight], ua: navigator.userAgent } })) === 'full') { tell('full'); return true; }
        if (full) continue; if (kind === 'good' && !done[id]) done.good = (done.good || 0) + 1; done[id] = sig; const k = Object.keys(done); if (k.length > 900) for (const x of k.slice(0, 300)) if (x !== 'good') delete done[x]; ls.set('sent', done);
      }
    } catch (e) { ok = false; note(`envoi reporté ${e.message}`); }
    tell(!ok ? 'ko' : full ? 'full' : 'ok');
    if (!ok) later(45000); return ok;
  }
  // fin de leg ou arrêt : la dernière volée part aussi, même si les fléchettes sont encore dans la cible
  async function wrap(ms = 0) {
    if (!share) { G.up = 'ko'; pub(); return false; }
    G.wrapping = (G.wrapping || 0) + 1; G.up = 'sending'; pub();
    try { if (ms) await sleep(ms); for (let i = 0; G.pending && i < 30; i++) await sleep(250); const t = G.turn; if (t && !t.cleared) { t.final = true; await record(t); } if (t?.saving) await t.saving; } catch { /* le reste part quand même */ } finally { G.wrapping--; }
    return flush();
  }
  const session = {
    share(v) { if (v === share) return; share = v; if (v) later(3000); }, flush: () => wrap(),
    async start() { await openCamera(); awake(); search(); },
    cmd(m) { if (['hits', 'truth', 'missed', 'next'].includes(m.c)) trace.add(m.c, m.at ? Date.now() - m.at : undefined); if (m.c === 'hi') { pub(); if (G.phase === 'play' && work.width) boardImage(); else if (G.phase === 'check') showCheck(); } else if (m.c === 'ok' && G.phase === 'check') play(); else if (m.c === 'turn20') turn20(); else if (m.c === 'search' && stream) search(); else if (m.c === 'truth') truth(m.id, m.hit); else if (m.c === 'next') next(); else if (m.c === 'flush') wrap(1500); else if (m.c === 'hits') turnTruth(m.hits, m.redo); else if (m.c === 'missed' && G.phase === 'play') { oddAt = 0; odd('fléchette non vue', { hit: m.hit }); } },
    pub, errors, errorsZip,
    close() { G.closed = true; clearTimeout(again); run++; clearInterval(guard); document.removeEventListener('visibilitychange', onVis); lock?.release?.().catch(() => {}); stream?.getTracks().forEach((t) => t.stop()); stream = null; wk.terminate(); },
  };
  return session;
}
