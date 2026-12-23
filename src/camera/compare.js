// Compare ce que la caméra a lu à ce que le joueur a saisi pour la même volée.
const same = (a, b) => !!a && !!b && !a.any && !b.any && a.seg === b.seg && a.mult === b.mult;
// darts : [{ id, got, near }] ; hits : [{ seg, mult }]. Renvoie [{ id?, got, truth }] (got null : pas vue, truth null : fantôme)
export function compare(darts, hits) {
  const rest = hits.map((h) => (h.any ? { any: true, seg: 0, mult: 0 } : { seg: h.seg, mult: h.mult })); const out = darts.map((d) => ({ id: d.id, got: d.got, truth: undefined, near: d.near || [] }));
  const give = (o, i) => { o.truth = rest.splice(i, 1)[0]; };
  for (const o of out) { const i = rest.findIndex((h) => same(h, o.got)); if (i >= 0) give(o, i); }
  for (const o of out) if (o.truth === undefined) { const i = rest.findIndex((h) => o.near.some((n) => same(n, h))); if (i >= 0) give(o, i); }
  // « Raté » au Shanghai et autres : la fléchette est ailleurs dans la cible, on ne sait pas où. Ni juste, ni faux.
  for (const o of out) if (o.truth === undefined) { let i = rest.findIndex((h) => h.mult); if (i < 0) i = rest.findIndex((h) => h.any); if (i < 0) i = rest.findIndex(() => true); if (i >= 0) give(o, i); else o.truth = null; }
  // un « raté » que la caméra n'a pas vu n'est pas une erreur (rebond, mur) : on ne le compte pas
  return [...out.map(({ near, ...o }) => o), ...rest.filter((h) => h.mult).map((h) => ({ got: null, truth: h }))];
}
export const isOk = (c) => same(c.got, c.truth);
export const unknown = (c) => !!c.truth?.any;
export const score = (cmp) => ({ n: cmp.filter((c) => !unknown(c)).length, ok: cmp.filter(isOk).length });
