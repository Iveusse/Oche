// Règles de rapprochement entre ce que voit la caméra et la partie. Fonctions pures, testées à part.
// map : { id: volée caméra, at: nombre de tours finis dans la partie quand cette volée a commencé, leg }
// Renvoie la prochaine action : { map?, add?, skip? } ou null.
export function nextAction({ turn, map, applied, legNo, turnsDone, inTurn, blocked }) {
  if (!turn) return null;
  const fresh = !map || map.id !== turn.id || map.leg !== legNo;
  const todo = turn.darts.filter((d) => !applied.has(d.id));
  if (fresh) {
    // volée déjà connue sur un leg précédent, ou déjà terminée avant qu'on arrive : elle ne compte pas ici
    if (map && map.id === turn.id) return null;
    if (!todo.length || blocked) return null;
    return { map: { id: turn.id, at: turnsDone, leg: legNo } };
  }
  if (blocked || turnsDone !== map.at) return null; // tour fini (3 fléchettes, bust ou victoire) : le reste ne compte plus
  if (todo.length) return { add: { ...todo[0], cam: todo[0].id } };
  // fléchettes retirées avant d'en avoir 3 : celles qui manquent (rebond, pas vue) comptent « raté », à corriger si besoin
  if (turn.cleared && inTurn) return { add: { id: `${turn.id}.auto${applied.size}`, cam: `${turn.id}.auto`, seg: 0, mult: 0, auto: true } };
  return null;
}
// Remplace, ajoute ou retire une fléchette, et dit où couper les tours validés
export function replaceDart(darts, i, d) { return d ? [...darts.slice(0, i), d, ...darts.slice(i + 1)] : [...darts.slice(0, i), ...darts.slice(i + 1)]; }
