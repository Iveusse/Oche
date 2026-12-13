// Performance selon les verres bus : on regroupe les legs d'un joueur par nombre de verres cumulés (valeur notée sur le leg),
// puis on calcule la même mesure qu'ailleurs dans l'appli : moyenne 3 fléchettes en X01, points par volée au Count Up, MPR au Cricket.
import { replayed } from './stats.js';

export const DRINK_BUCKETS = [
  { k: '0', label: 'Aucun verre', test: (n) => n === 0 },
  { k: '1-2', label: '1 à 2 verres', test: (n) => n >= 1 && n <= 2 },
  { k: '3-4', label: '3 à 4 verres', test: (n) => n >= 3 && n <= 4 },
  { k: '5+', label: '5 verres et plus', test: (n) => n >= 5 },
];

export function drinkStats(games, pid) {
  const acc = DRINK_BUCKETS.map((b) => ({ ...b, legs: 0, xd: 0, xp: 0, ct: 0, cp: 0, mt: 0, mm: 0 }));
  let tracked = 0;
  for (const g of games) {
    if (!g.player_ids?.includes(pid) || !['x01', 'countup', 'cricket'].includes(g.mode)) continue;
    for (const { leg, r } of replayed(g)) {
      if (!leg.drinks) continue; // leg sans compteur : on ne sait pas
      const n = leg.drinks[pid] || 0;
      const idx = leg.order.indexOf(pid); if (idx < 0) continue;
      const b = acc.find((x) => x.test(n)); if (!b) continue;
      const turns = r.turns.filter((t) => t.p === idx);
      b.legs += 1; tracked += 1;
      if (g.mode === 'x01') for (const t of turns) { b.xd += t.darts.length; b.xp += t.bust ? 0 : t.darts.reduce((a, d) => a + (d.pts || 0), 0); }
      else if (g.mode === 'countup') for (const t of turns) { b.ct += 1; b.cp += t.darts.reduce((a, d) => a + (d.pts || 0), 0); }
      else for (const t of turns) { b.mt += 1; b.mm += t.darts.reduce((a, d) => a + (d.marks || 0), 0); }
    }
  }
  const rows = acc.filter((b) => b.legs > 0).map((b) => ({
    k: b.k, label: b.label, legs: b.legs,
    x01: b.xd ? (b.xp / b.xd) * 3 : null, countup: b.ct ? b.cp / b.ct : null, mpr: b.mt ? b.mm / b.mt : null,
  }));
  return { rows, tracked };
}
