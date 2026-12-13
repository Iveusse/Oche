// Bilan de la journée : on compare ce que le joueur a fait aujourd'hui à son niveau habituel (les 90 jours d'avant)
// sur chaque mesure disponible, puis on en tire un verdict. Les mesures avec trop peu de volume ne comptent pas.
import { x01Advanced, cricketAdvanced, countupAdvanced, shanghaiAdvanced, baseballAdvanced, atcAdvanced } from './advanced.js';
import { replayed } from './stats.js';
import { isTraining } from './modes.js';

const DAY = 86400000;
export const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };

// [clé, libellé, plus haut = mieux, décimales, unité, valeur(aujourd'hui | habituel), volume minimum]
const METRICS = [
  ['x01avg', 'Moyenne X01', true, 1, '', (a) => a.avgAll, (a) => a.darts, 30],
  ['x01dbl', 'Réussite aux doubles', true, 0, ' %', (a) => (a.dblRate == null ? null : a.dblRate * 100), (a) => a.dblAtt, 8],
  ['x01co', 'Réussite aux finish', true, 0, ' %', (a) => (a.coRate == null ? null : a.coRate * 100), (a) => a.coAtt, 4],
  ['cricket', 'Cricket, marques par volée', true, 2, '', (a) => a.mpr, (a) => a.turns, 6],
  ['countup', 'Count Up, points par volée', true, 1, '', (a) => a.turnAvg, (a) => a.turns || a.legs * 8, 8],
  ['shanghai', 'Shanghai, points par manche', true, 0, '', (a) => (a.legs ? a.pts / a.legs : null), (a) => a.legs, 1],
  ['baseball', 'Baseball, points par partie', true, 1, '', (a) => a.ptsAvg, (a) => a.legs, 1],
  ['atc', 'Around the Clock, fléchettes pour finir', false, 1, '', (a) => a.finAvg, (a) => a.finished, 1],
];
const ENG = { x01avg: x01Advanced, x01dbl: x01Advanced, x01co: x01Advanced, cricket: cricketAdvanced, countup: countupAdvanced, shanghai: shanghaiAdvanced, baseball: baseballAdvanced, atc: atcAdvanced };

export function dayReport(games, pid, day = Date.now()) {
  const t0 = startOfDay(day); const t1 = t0 + DAY;
  const mine = games.filter((g) => g.player_ids?.includes(pid) && !isTraining(g.mode));
  const today = mine.filter((g) => { const t = new Date(g.created_at).getTime(); return t >= t0 && t < t1; });
  const base = mine.filter((g) => { const t = new Date(g.created_at).getTime(); return t >= t0 - 90 * DAY && t < t0; });
  if (!today.length) return { has: false };

  const cache = {};
  const run = (k, gs, tag) => { const key = `${ENG[k].name}|${tag}`; return (cache[key] ||= ENG[k](gs, pid)); };
  const rows = [];
  for (const [k, label, up, dec, unit, val, vol, min] of METRICS) {
    const a = run(k, today, 't'); const b = run(k, base, 'b');
    const vt = val(a); const vb = val(b);
    if (vt == null || vb == null || vol(a) < min || vol(b) < min * 2 || vb === 0) continue;
    const delta = ((vt - vb) / Math.abs(vb)) * (up ? 1 : -1);
    rows.push({ k, label, today: vt, usual: vb, dec, unit, delta: Math.max(-0.5, Math.min(0.5, delta)), up });
  }

  // victoires en duel : legs gagnés / legs joués contre d'autres joueurs
  const duel = (gs) => { let n = 0; let w = 0; for (const g of gs) for (const { leg } of replayed(g)) if (leg.order.length > 1 && leg.order.includes(pid) && leg.ranking?.length) { n += 1; if (leg.ranking[0] === pid) w += 1; } return { n, w }; };
  const dt = duel(today); const db = duel(base);
  if (dt.n >= 3 && db.n >= 8) rows.push({ k: 'wins', label: 'Legs gagnés', today: (dt.w / dt.n) * 100, usual: (db.w / db.n) * 100, dec: 0, unit: ' %', delta: Math.max(-0.5, Math.min(0.5, (dt.w / dt.n - db.w / db.n) / Math.max(db.w / db.n, 0.2))), up: true });

  const score = rows.length ? rows.reduce((s, r) => s + r.delta, 0) / rows.length : null;
  const verdict = score == null ? { k: 'unknown', title: "Pas encore assez pour juger", sub: "Il faut un peu plus de volume aujourd'hui, et un historique de comparaison." }
    : score >= 0.08 ? { k: 'great', title: 'Très bonne journée', sub: "Nettement au-dessus de ton niveau habituel." }
    : score >= 0.03 ? { k: 'good', title: 'Bonne journée', sub: "Un peu au-dessus de ton niveau habituel." }
    : score > -0.03 ? { k: 'ok', title: 'Journée normale', sub: "Pile dans ton niveau habituel." }
    : score > -0.08 ? { k: 'meh', title: 'Journée un peu en dessous', sub: "Légèrement sous ton niveau habituel." }
    : { k: 'bad', title: 'Journée difficile', sub: "Nettement sous ton niveau habituel." };

  // faits marquants du jour
  const x = x01Advanced(today, pid);
  let legs = 0; for (const g of today) legs += replayed(g).length;
  let c180 = 0; let high = 0;
  for (const g of today) if (g.mode === 'x01') for (const { leg, r } of replayed(g)) { const idx = leg.order.indexOf(pid); for (const t of r.turns) if (t.p === idx && !t.bust) { const s = t.darts.reduce((a, d) => a + (d.pts || 0), 0); high = Math.max(high, s); if (s === 180) c180 += 1; } }
  return { has: true, games: today.length, legs, score, verdict, rows: rows.sort((a, b) => b.delta - a.delta), high, c180, dt, bestLegAvg: x.bestLegAvg };
}
