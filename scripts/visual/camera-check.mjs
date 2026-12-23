// Deux téléphones simulés : la partie d'un côté, la caméra (vidéo de synthèse) de l'autre, avec un faux serveur temps réel.
// usage : npx vite preview --port 4173 & node scripts/visual/camera-check.mjs DOSSIER VIDEO.mjpeg [secondes]
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PW || '/opt/npm-tools/node_modules/')('playwright');
const [OUT, VID, SEC = '60'] = process.argv.slice(2); const t0 = Date.now(); const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
const socks = new Set(); let big = 0; let msgs = 0;
const relay = (ctx) => ctx.routeWebSocket(/realtime\/v1/, (ws) => {
  const me = { ws, topics: new Set() }; socks.add(me); ws.onClose(() => socks.delete(me));
  ws.onMessage((m) => {
    if (typeof m === 'string') { const [jr, ref, topic, ev] = JSON.parse(m); if (ev === 'phx_join') me.topics.add(topic); if (ev === 'phx_leave') me.topics.delete(topic); ws.send(JSON.stringify([jr, ref, topic, 'phx_reply', { status: 'ok', response: ev === 'phx_join' ? { postgres_changes: [] } : {} }])); return; }
    const b = Buffer.from(m); big = Math.max(big, b.length); msgs++; const L = [...b.subarray(1, 6)]; let o = 7 + L[0] + L[1]; const topic = b.subarray(o, o + L[2]); o += L[2]; const ev = b.subarray(o, o + L[3]); o += L[3] + L[4]; const body = b.subarray(o);
    const out = Buffer.concat([Buffer.from([4, topic.length, ev.length, 0, 1]), topic, ev, body]); for (const s of socks) if (s !== me && s.topics.has(topic.toString())) s.ws.send(out);
  });
});
const rpc = (ctx) => ctx.route('**/rest/v1/rpc/**', (route) => { const fn = route.request().url().split('/rpc/')[1]; const d = fn === 'oche_join' ? { id: 'team-x', name: 'Test', has_admin: false } : fn === 'oche_check' ? true : fn === 'oche_players' ? [{ id: 'p1', name: 'Yves', color: '#5fc8ff' }, { id: 'p2', name: 'Max', color: '#ff9f5a' }] : fn === 'oche_games' ? [] : null; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) }); });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${VID}`] });
const mk = async (name) => { const c = await browser.newContext({ viewport: { width: 393, height: 780 }, deviceScaleFactor: 2, hasTouch: true, permissions: ['camera'], serviceWorkers: 'block' }); await relay(c); await rpc(c); const p = await c.newPage(); p.on('pageerror', (e) => log(`ERREUR ${name}`, e.stack?.slice(0, 400))); p.on('console', (m) => m.type() === 'error' && log(`console ${name}`, m.text().slice(0, 200))); return p; };
const a = await mk('main'); const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
await a.goto('http://localhost:4173'); await a.evaluate(() => { localStorage.setItem('oche.seenNews', '99'); });
await a.getByText('Rejoindre une équipe').click(); await a.getByLabel("Code de l'équipe").fill('x'); await a.getByRole('button', { name: 'Continuer' }).click(); await a.getByRole('button', { name: 'Rejoindre' }).click(); await a.getByRole('button', { name: /Yves/ }).first().click();
await a.getByRole('button', { name: 'Réglages' }).click(); const sw = a.getByRole('switch', { name: 'Score à la caméra (bêta)' }); await sw.scrollIntoViewIfNeeded(); await sw.click(); await shot(a, '0-reglages'); await a.getByRole('button', { name: 'OK', exact: true }).click();
const id = 'g1'; await a.evaluate((gid) => { const g = { id: gid, mode: 'x01', settings: { start: 501, in: 'single', out: 'double' }, player_ids: ['p1', 'p2'], created_at: new Date().toISOString(), updated_at: new Date().toISOString(), status: 'in_progress', data: { legsToWin: 1, legs: [{ order: ['p1', 'p2'], darts: [], validated: 0, continueForPlaces: null }] } }; localStorage.setItem('oche.t.team-x.lives', JSON.stringify({ [gid]: g })); }, id);
await a.reload(); await a.getByText(/501/).first().click(); await a.waitForSelector('.play'); await a.getByRole('radio', { name: 'Caméra' }).click(); await a.waitForSelector('.cam-qr'); await a.waitForTimeout(500); await shot(a, '1-qr');
const room = await a.evaluate(() => JSON.parse(localStorage.getItem('oche.camRoom'))); const b = await mk('cam'); await b.goto(`http://localhost:4173/?cam=${room}`); await b.waitForTimeout(1200); await shot(b, '2-cam-accueil'); await shot(a, '2-relie');
await b.getByRole('button', { name: 'Lancer la caméra' }).click(); await a.getByText('Calibrer', { exact: true }).waitFor(); await a.waitForTimeout(700); await shot(a, '3-cherche'); await a.getByRole('button', { name: 'Oui, on joue' }).waitFor({ timeout: 30000 }); await a.waitForTimeout(400); await shot(a, '4-calibre'); await shot(b, '4-cam'); await a.getByRole('button', { name: 'Tourner le 20' }).click(); await a.waitForTimeout(700); for (let i = 0; i < 9; i++) { await a.getByRole('button', { name: 'Tourner le 20' }).click(); await a.waitForTimeout(350); } await a.getByRole('button', { name: 'Oui, on joue' }).click(); log('joue');
let last = ''; const seen = new Set(); const end = Date.now() + SEC * 1000;
while (Date.now() < end) {
  const s = await a.evaluate(() => `${[...document.querySelectorAll('.score-card')].map((e) => e.innerText.split('\n').slice(0, 2).join(' ')).join(', ')} | ${[...document.querySelectorAll('.dart-box')].map((e) => e.innerText.replace('\n', ' ')).join(' ; ')} | ${document.querySelector('.cam-msg')?.innerText.replaceAll('\n', ' ') || '-'}`); if (s !== last) { log(s); last = s; }
  if (/Retire tes/.test(s) && !seen.has('v')) { seen.add('v'); await a.waitForTimeout(400); await shot(a, '5-volee'); await a.locator('.dart-box.cam').nth(1).click(); await a.waitForTimeout(300); await shot(a, '6-corriger'); const alt = a.locator('.cam-opts .btn-ghost').first(); log('corrige en', await alt.innerText()); await alt.click(); }
  if (process.env.COUPE && seen.has('v') && !seen.has('c') && /Prêt/.test(s)) { seen.add('c'); await b.close(); log('caméra fermée'); }
  await a.waitForTimeout(150);
}
await shot(a, '7-suite'); if (!b.isClosed()) { await shot(b, '7-cam'); if (await b.locator('.cam-dim').count()) await b.locator('.cam-dim').click(); await b.getByRole('button', { name: 'Arrêter la caméra' }).click(); await b.waitForTimeout(2500); await shot(b, '8-fin'); log('fin cam :', (await b.locator('.cam-page').innerText()).replaceAll('\n', ' ')); const [z] = await Promise.all([b.waitForEvent('download', { timeout: 8000 }).catch(() => null), b.getByRole('button', { name: 'Envoyer les images' }).click({ timeout: 3000 }).catch(() => null)]); if (z) await z.saveAs(`${OUT}/err.zip`); log('zip', !!z); }
await a.waitForTimeout(800); await shot(a, '9-main-fin'); log('messages', msgs, 'plus gros', Math.round(big / 1024), 'Ko'); console.log(await a.evaluate((g) => JSON.stringify(JSON.parse(localStorage.getItem('oche.t.team-x.lives'))[g].data.legs[0].darts), id));
await browser.close();
