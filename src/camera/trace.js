// Journal des temps de la caméra : [heure en ms, événement, valeur]. Les images seules ne disent pas quand les choses se sont passées.
export function createTrace(max = 120, now = Date.now) {
  const list = [];
  return {
    add(code, value) { list.push(value === undefined ? [now(), code] : [now(), code, typeof value === 'number' ? Math.round(value * 1000) / 1000 : value]); if (list.length > max) list.shift(); },
    tail: (n = max) => list.slice(-n),
  };
}
