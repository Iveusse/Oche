// Saisie « Caméra » pendant une partie, côté téléphone en main.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { Dartboard } from '../components/Dartboard.jsx';
import { Icon, Sheet } from '../components/ui.jsx';
import { dartLabel } from '../lib/board.js';
import { dartWords } from '../lib/voice.js';
import { useWakeLock } from '../lib/playclock.js';
import { camBeta, camShare } from './link.js';
import { camUrl, remote, useRemote } from './remote.js';
import { nextAction, replaceDart } from './reconcile.js';
import { isOk, score, unknown } from './compare.js';

export function useCamera({ on, obs = false, legKey, loose = false }) {
  const S = useRemote(); const mem = useRef({ map: null, applied: new Set(), visits: null }); const ctx = useRef(null);
  const [pick, setPick] = useState(null); const [asked, setAsked] = useState(false);
  const [view, setView] = useState(null); // observation : null | 'sheet' | 'setup'
  useEffect(() => { if (on || (obs && remote.observing())) remote.start(); }, [on, obs]);
  useEffect(() => { if (S.phase === 'play' && view === 'setup') setView(null); }, [S.phase]);
  // observation : chaque tour saisi à la main part vers la caméra, comme corrigé
  const typed = useRef({ leg: null, len: 0, max: 0 });
  useEffect(() => {
    const c = ctx.current; if (!c) return; const T = typed.current; const n = c.r.turns.length; if (T.leg !== legKey) { typed.current = { leg: legKey, len: n, max: n }; return; }
    if (n > T.len && obs && S.phase === 'play' && S.online) { const t = c.r.turns[n - 1]; if (!t.darts.some((d) => d.cam)) remote.cmd('hits', { hits: t.darts.map((d) => (loose && !d.mult ? { any: true } : { seg: d.seg, mult: d.mult })), redo: n <= T.max }); }
    T.len = n; T.max = Math.max(T.max, n);
  });
  // au moment où on passe en caméra, ce qu'elle a déjà lu ne compte pas
  const was = useRef(false);
  useEffect(() => { if (on && !was.current) { const t = remote.get().turn; if (t) { mem.current.map = { id: t.id, at: -1, leg: -1 }; } mem.current.visits = null; setAsked(false); } was.current = on; }, [on]);
  useEffect(() => {
    const c = ctx.current; const m = mem.current; if (!on || !c || S.phase !== 'play') return;
    const a = nextAction({ turn: S.turn, map: m.map, applied: m.applied, legNo: legKey, turnsDone: c.r.turns.length, inTurn: !!c.r.current, blocked: c.blocked });
    if (S.visits !== null) { if (m.visits !== null && S.visits > m.visits && !c.r.current && !c.blocked) setAsked(true); m.visits = S.visits; }
    if (!a) return; if (a.map) m.map = a.map; const first = a.map ? nextAction({ turn: S.turn, map: m.map, applied: m.applied, legNo: legKey, turnsDone: c.r.turns.length, inTurn: !!c.r.current, blocked: c.blocked }) : a;
    if (!first?.add) return; const d = first.add; m.applied.add(d.id); setAsked(false); m.owner = m.map.id;
    const dart = { seg: d.seg, mult: d.mult, cam: d.auto ? `${d.cam}${m.applied.size}` : d.cam }; if (d.x !== undefined) { dart.x = d.x; dart.y = d.y; }
    if (d.auto) dart.auto = 1; else if (!d.sure) dart.doubt = 1;
    c.addDarts([dart], dartWords(dart));
  });

  const bind = (c) => {
    ctx.current = c; const { leg, r } = c; const turnId = mem.current.map?.leg === legKey ? mem.current.map.id : null;
    // on montre le tour en cours ; s'il est vide, la dernière volée lue, pour pouvoir encore la corriger
    const curN = r.current ? r.current.darts.length : 0; let idx = [];
    const total = r.turns.reduce((a, t) => a + t.darts.length, 0);
    if (curN) idx = Array.from({ length: curN }, (_, k) => total + k);
    else { const lt = r.turns[r.turns.length - 1]; if (lt) { const s = total - lt.darts.length; const l = Array.from({ length: lt.darts.length }, (_, k) => s + k); if (l.some((i) => turnId && leg.darts[i]?.cam?.startsWith(turnId))) idx = l; } }
    const past = !curN && idx.length > 0; const near = Object.fromEntries((S.turn?.darts || []).map((d) => [d.id, d.near]));
    const slots = [0, 1, 2].map((k) => { const i = idx[k]; if (i === undefined) return null; const d = leg.darts[i]; return { ...d, i, near: near[d.cam] || [], doubt: !!(d.doubt || d.auto) }; });
    const change = (i, d) => { const darts = replaceDart(leg.darts, i, d); const r2 = c.rerun(darts); c.setLeg({ darts, validated: Math.min(leg.validated || 0, r2.turns.length), ...(r2.finishedOrder.length === 0 ? { continueForPlaces: null } : {}) }); };
    return {
      view, setView,
      S, slots, past, asked, pick, setup: S.phase !== 'play' && !mem.current.live,
      open: (k) => setPick(k), close: () => setPick(null), noAsk: () => setAsked(false),
      threeMiss: () => { setAsked(false); c.addDarts([0, 1, 2].map(() => ({ seg: 0, mult: 0 })), 'Raté'); },
      set: (k, h) => { // h : { seg, mult, x?, y? } ou null (pas de fléchette)
        const s = k === 'new' ? null : slots[k]; setPick(null);
        if (!s) { if (h) { remote.cmd('missed', { hit: { seg: h.seg, mult: h.mult } }); setAsked(false); c.addDarts([h]); } return; }
        const real = s.cam && !s.auto; if (real) remote.cmd('truth', { id: s.cam, hit: h && { seg: h.seg, mult: h.mult } }); else if (h?.mult) remote.cmd('missed', { hit: { seg: h.seg, mult: h.mult } });
        if (!h) { change(s.i, null); return; }
        const ok = h.seg === s.seg && h.mult === s.mult; const nd = { seg: h.seg, mult: h.mult, ...(s.cam ? { cam: s.cam } : {}), ...(ok && s.x !== undefined ? { x: s.x, y: s.y } : h.x !== undefined ? { x: h.x, y: h.y } : {}), ...(ok ? {} : { fixed: 1 }) }; change(s.i, nd);
      },
    };
  };
  return { bind };
}

function Pill({ S }) {
  const ok = S.up && S.online; return <div className={`cam-pill ${ok ? '' : 'bad'}`}><i />{ok ? 'Caméra connectée' : 'Caméra perdue'}</div>;
}

export function CamPanel({ cam, next, solo }) {
  const { S, slots, past, asked } = cam; const [sent, setSent] = useState(0); const img = S.img?.kind === 'play' ? S.img : null; const lost = !(S.up && S.online); const odd = S.status && S.status !== 'Prêt';
  const wait = past && S.turn && !S.turn.cleared;
  const msg = lost ? 'Je ne reçois plus la caméra. Vérifie l\'autre téléphone, ou passe sur Cible.' : odd ? S.status : wait ? (solo || !next ? 'Retire tes fléchettes' : `Retire tes fléchettes, ensuite c'est à ${next}`) : slots.some((s) => s?.doubt) ? 'Touche une fléchette orange pour la vérifier' : solo || !next ? 'Prêt, lance' : `Prêt, à ${next} de lancer`;
  return (
    <div className="board-slot cam-slot">
      <div className="cam-view">
        {img ? <CamImage img={img} doubt={new Set(slots.filter((s) => s?.doubt).map((s) => s.cam))} /> : <div className="muted">J'attends l'image…</div>}
        <Pill S={S} />
      </div>
      {asked ? (
        <div className="cam-msg ask"><b>Je n'ai rien vu. C'était une volée ?</b>
          <div className="row"><button className="btn btn-primary grow" onClick={() => cam.open('new')}>Saisir</button><button className="btn btn-ghost grow" onClick={cam.threeMiss}>3 ratés</button><button className="btn btn-ghost grow" onClick={cam.noAsk}>Non</button></div>
        </div>
      ) : <div className={`cam-msg ${lost || odd ? 'warn' : ''}`} role="status">{msg}</div>}
      {!lost && !asked && (
        <div className="row cam-tools">
          <button className="btn btn-ghost grow" disabled={Date.now() - sent < 1500} onClick={() => { remote.cmd('next'); setSent(Date.now()); setTimeout(() => setSent(0), 1600); }}>{sent ? 'OK…' : 'Volée suivante'}</button>
          <button className="btn btn-ghost grow" onClick={() => remote.cmd('search')}>Recalibrer</button>
        </div>
      )}
    </div>
  );
}
function CamImage({ img, doubt = new Set() }) {
  return (
    <svg viewBox={`0 0 ${img.w} ${img.h}`} aria-label="Cible vue par le téléphone caméra">
      <image href={img.src} width={img.w} height={img.h} />
      {img.tips.map((t) => <circle key={t.id} cx={t.x * img.w} cy={t.y * img.h} r={img.w * 0.026} fill="none" stroke={doubt.has(t.id) ? '#ffc24b' : '#ff4fd8'} strokeWidth={img.w * 0.008} />)}
    </svg>
  );
}

export function CamPicker({ cam }) {
  const { pick, slots, S } = cam; const [full, setFull] = useState(false); useEffect(() => { setFull(false); }, [pick]);
  const s = pick === null || pick === 'new' ? null : slots[pick]; const open = pick !== null;
  // on garde la dernière image où cette fléchette est visible : elle disparaît quand on retire les fléchettes
  const keep = useRef({}); if (S.img?.kind === 'play') for (const t of S.img.tips) keep.current[t.id] = { img: S.img, t }; const shot = s?.cam ? keep.current[s.cam] : null;
  useEffect(() => { const k = Object.keys(keep.current); if (k.length > 12) for (const x of k.slice(0, k.length - 12)) delete keep.current[x]; });
  if (!open) return null; const same = (h) => s && h.seg === s.seg && h.mult === s.mult; const opts = s ? s.near.filter((h) => h.mult && !same(h)).slice(0, 2) : [];
  const board = full || !s; const set = (h) => cam.set(pick, h);
  return (
    <Sheet onClose={cam.close} label="Corriger une fléchette">
      <div className="between"><span className="h2">{s ? `Fléchette ${pick + 1} : ${s.auto ? 'pas vue' : `j'ai lu ${s.mult ? dartLabel(s) : 'Raté'}`}` : 'Quelle fléchette ?'}</span><button style={{ color: 'var(--accent)', fontWeight: 700, minHeight: 44 }} onClick={cam.close}>Fermer</button></div>
      {!board && shot && (() => { const { img, t } = shot; const w = img.w * 0.36; const h = w * 0.62; return (
        <svg className="cam-zoom" viewBox={`${t.x * img.w - w / 2} ${t.y * img.h - h / 2} ${w} ${h}`} aria-label="Zoom sur la fléchette"><image href={img.src} width={img.w} height={img.h} /><circle cx={t.x * img.w} cy={t.y * img.h} r={w * 0.045} fill="none" stroke="#ffc24b" strokeWidth={w * 0.009} /></svg>); })()}
      {board ? <><div className="small muted">Pose le doigt où la fléchette est plantée.</div><div className="cam-board"><Dartboard onHit={set} /></div></> : (
        <div className="cam-opts">
          <button className="btn btn-primary" onClick={() => set({ seg: s.seg, mult: s.mult })}>{s.mult ? dartLabel(s) : 'Raté'}, OK</button>
          {opts.map((h) => <button key={dartLabel(h)} className="btn btn-ghost" onClick={() => set({ seg: h.seg, mult: h.mult })}>{dartLabel(h)}</button>)}
        </div>
      )}
      <div className="cam-opts">
        {!board && <button className="btn btn-ghost" onClick={() => setFull(true)}>Autre score</button>}
        {!(s && !s.mult && !board) && <button className="btn btn-ghost" onClick={() => set({ seg: 0, mult: 0 })}>Raté</button>}
        {s && !s.auto && <button className="btn btn-ghost" style={{ color: 'var(--bad)', borderColor: 'var(--bad)' }} onClick={() => set(null)}>Fantôme</button>}
      </div>
      {s && !s.auto && <div className="small muted">« Fantôme » : il n'y avait pas de fléchette. Les corrections servent à améliorer la caméra.</div>}
    </Sheet>
  );
}

function Qr({ url }) {
  const { n, path } = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); const c = q.getModuleCount(); let p = ''; for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) if (q.isDark(y, x)) p += `M${x} ${y}h1v1h-1z`; return { n: c, path: p }; }, [url]);
  return <svg className="cam-qr" viewBox={`-3 -3 ${n + 6} ${n + 6}`} shapeRendering="crispEdges" role="img" aria-label="QR code à scanner avec l'autre téléphone"><rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" /><path d={path} fill="#0d1320" /></svg>;
}

export function CamSetup({ cam, onQuit }) {
  const { S } = cam; useWakeLock(true); const [msg, setMsg] = useState(''); const url = S.room ? camUrl(S.room) : ''; const live = S.online && S.phase !== 'off';
  const share = async () => { try { if (navigator.share) await navigator.share({ url }); else { await navigator.clipboard.writeText(url); setMsg('Lien copié'); } } catch { /* annulé */ } };
  const head = (t) => <div className="row"><button className="icon-btn" aria-label="Quitter la caméra" onClick={onQuit}><Icon.Back /></button><span className="h2">{t}</span><span className="cam-beta">BÊTA</span></div>;
  let body;
  if (!live || S.phase === 'hello') {
    body = (<>{head('Ajouter la caméra')}
      <div style={{ color: 'var(--text-2)', lineHeight: 1.45 }}>Il faut un deuxième téléphone, posé sur le trépied. Celui-ci reste dans ta main pour jouer.</div>
      {S.phase === 'hello' && live ? <div className="cam-msg">Téléphone relié ! Dessus, touche « Lancer la caméra ».</div> : url && <Qr url={url} />}
      <ol className="panel cam-steps"><li>Scanne ce code avec l'appareil photo de l'autre téléphone</li><li>Touche « Lancer la caméra », puis « Autoriser »</li><li>Pose-le de biais, à 50-100 cm de la cible</li></ol>
      <div className="grow" />{msg && <div className="small" style={{ textAlign: 'center' }}>{msg}</div>}
      {!S.up && <div className="small" style={{ color: 'var(--bad)', textAlign: 'center' }}>Connexion au serveur…</div>}
      <button className="btn btn-ghost" onClick={share}>Envoyer le lien à la place</button></>);
  } else {
    const c = S.phase === 'check'; const i = S.info || {}; const img = S.img && (S.img.kind === 'search' || S.img.kind === 'check') ? S.img : null;
    body = (<>{head('Calibrer')}
      <div className="cam-view">{img ? <CamImage img={img} /> : <div className="muted">J'attends l'image…</div>}<div className="cam-pill low"><i />Vu par l'autre téléphone</div></div>
      {c ? (<>
        <div className="panel"><div className="between"><span>Cible</span><b style={{ color: 'var(--good)' }}>trouvée</b></div><div className="between"><span>Angle</span><b style={{ color: i.tips?.length ? '#ffc24b' : 'var(--good)' }}>{i.angle}°</b></div><div className="between"><span>Précision</span><b style={{ color: 'var(--good)' }}>{String(i.rms).replace('.', ',')} mm</b></div>{i.tips?.map((t) => <div key={t} className="small" style={{ color: '#ffc24b' }}>Conseil : {t}.</div>)}</div>
        <div className="h3" style={{ fontSize: 18, lineHeight: 1.35 }}>Le 20 vert est sur le vrai 20, et la cible est vide ?</div><div className="grow" />
        <button className="btn btn-primary" onClick={() => remote.cmd('ok')}>Oui, on joue</button>
        <div className="row"><button className="btn btn-ghost grow" onClick={() => remote.cmd('turn20')}>Tourner le 20</button><button className="btn btn-ghost grow" onClick={() => remote.cmd('search')}>Recommencer</button></div>
      </>) : (<><div className="h3" style={{ fontSize: 18, lineHeight: 1.35 }}>{i.found ? 'Cible trouvée, ne bouge plus le téléphone…' : 'Je cherche la cible.'}</div>{!i.found && <div style={{ color: 'var(--text-2)', lineHeight: 1.45 }}>Elle doit être vide, entière dans l'image, et vue de biais. Évite les reflets.</div>}<div className="grow" /></>)}</>);
  }
  return <div className="cam-setup">{body}</div>;
}

// ---------- observation : on saisit comme d'habitude, la caméra lit de son côté et se compare ----------
export function CamStrip({ cam, mini = false }) {
  const { S, setView } = cam; const linked = remote.observing() && S.room; const ok = S.up && S.online; const play = linked && S.phase === 'play'; const t = S.turn; const cmp = t?.cmp; const y = S.tally;
  const open = () => { if (!linked) remote.observe(true); setView(play ? 'sheet' : 'setup'); };
  const img = play && S.img?.kind === 'play' ? S.img : null; let main; let sub = null;
  if (!linked) { main = 'Faire observer la caméra'; sub = 'Tu saisis comme d\'habitude, elle apprend'; }
  else if (!play) main = S.online ? 'Calibrer la caméra' : 'Relier la caméra';
  else if (!ok) main = 'Caméra perdue, la partie continue';
  else if (S.status && S.status !== 'Prêt') main = S.status;
  else if (cmp?.length) main = <span className="cam-cmp">{cmp.map((c, i) => <span key={i} className={unknown(c) ? '' : isOk(c) ? 'ok' : 'ko'}>{c.got ? (c.got.mult ? dartLabel(c.got) : 'Hors') : 'Pas vue'} {unknown(c) ? '' : isOk(c) ? '✓' : `✗ ${c.got ? (c.truth ? (c.truth.mult ? dartLabel(c.truth) : 'raté') : 'fantôme') : dartLabel(c.truth)}`}</span>)}</span>;
  else if (t && t.darts.length && !t.cleared) main = `Lu : ${t.darts.map((d) => (d.mult ? dartLabel(d) : 'Hors')).join(' · ')}`;
  else main = 'J\'observe';
  if (mini) { const c = cmp ? score(cmp) : null; const st = play && !ok ? 'warn' : c?.n ? (c.ok === c.n ? 'good' : 'warn') : ''; return <button className={`cam-mini ${st}`} aria-label="Caméra" onClick={open}><span className="cam-thumb">{img ? <CamImage img={img} /> : <Icon.Target />}</span>{c?.n > 0 && <b>{c.ok}/{c.n}</b>}</button>; }
  return (
    <button className={`cam-strip ${play && !ok ? 'warn' : ''}`} onClick={open}>
      <span className="cam-thumb">{img ? <CamImage img={img} /> : <Icon.Target />}</span>
      <span className="grow cam-txt"><b>{main}</b>{sub && <span className="small muted">{sub}</span>}</span>
      {play && y?.n > 0 ? <span className="cam-pct"><b>{Math.round((100 * y.ok) / y.n)} %</b><span>{y.ok}/{y.n}</span></span> : <Icon.Right />}
    </button>
  );
}
export function CamObserve({ cam }) {
  const { S, view, setView } = cam; if (!view) return null;
  if (view === 'setup') return <CamSetup cam={cam} onQuit={() => setView(null)} />;
  const img = S.img?.kind === 'play' ? S.img : null; const y = S.tally;
  return (
    <Sheet onClose={() => setView(null)} label="Caméra">
      <div className="between"><span className="h2">Ce que voit la caméra</span><button style={{ color: 'var(--accent)', fontWeight: 700, minHeight: 44 }} onClick={() => setView(null)}>Fermer</button></div>
      <div className="cam-view" style={{ flex: 'none', height: 'min(40dvh, 330px)' }}>{img ? <CamImage img={img} /> : <div className="muted">J'attends l'image…</div>}<Pill S={S} /></div>
      <div style={{ lineHeight: 1.45 }}>{y?.n > 0 ? <><b>{y.ok} fléchettes bien lues sur {y.n}</b> par rapport à ta saisie.</> : 'Elle se compare à chaque volée que tu saisis.'} Ta partie ne dépend pas d'elle.</div>
      <div className="row"><button className="btn btn-ghost grow" onClick={() => { remote.cmd('next'); setView(null); }}>Cible vidée</button><button className="btn btn-ghost grow" onClick={() => { remote.cmd('search'); setView('setup'); }}>Recalibrer</button></div>
      <button className="btn btn-ghost" onClick={() => { remote.observe(false); setView(null); }}>Débrancher la caméra</button>
    </Sheet>
  );
}

// Fin de leg ou de partie : la caméra envoie ce qui reste, sans qu'on ait à y toucher
export function CamSent({ now }) {
  const S = useRemote(); useEffect(() => { if (camBeta() && S.room) remote.cmd('flush'); }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!camBeta() || !camShare() || !S.room || S.phase !== 'play') return null;
  const t = !S.online ? 'Caméra déconnectée : ses images partiront au prochain lancement' : S.sent === 'sending' ? 'J\'envoie les images de la caméra…' : S.sent === 'ok' ? 'Images de la caméra envoyées ✓' : S.sent === 'full' ? 'Stockage plein : les images restent sur le téléphone caméra' : S.sent === 'ko' ? 'Images pas encore parties, je réessaie tout seul' : 'Je prépare les images de la caméra…';
  return <div className="small" role="status" style={{ textAlign: 'center', color: 'var(--text-2)' }}>{t}</div>;
}
