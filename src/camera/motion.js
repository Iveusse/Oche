// Petites images en gris de la cible (200 px de large), comparées dix fois par seconde. zone : 1 = pixel à surveiller.
function count(a, b, zone, level) {
  let s = 0; let k = 0; for (let i = 0; i < a.length; i++) if (zone[i]) { s += b[i] - a[i]; k++; } if (!k) return [0, 1]; s /= k; // la lumière générale ne compte pas
  let n = 0; for (let i = 0; i < a.length; i++) if (zone[i] && Math.abs(b[i] - a[i] - s) > level) n++; return [n, k];
}
// part de la cible qui bouge d'une image à l'autre
export function moved(a, b, zone) { const [n, k] = count(a, b, zone, 16); return n / k; }
// Une fléchette sombre sur un secteur noir change trop peu de pixels pour passer pour un mouvement : on compare aussi à la dernière photo.
export const FAINT = 20; // pixels ; la plus discrète des fléchettes du 27 décembre en changeait 31, une cible immobile 0
export function changed(a, b, zone) { return !!a && a.length === b.length && count(a, b, zone, 12)[0] > FAINT; }
