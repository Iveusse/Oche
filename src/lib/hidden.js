// Mode caché « verres » : s'active en touchant 5 fois le titre des Réglages. Rien n'apparaît tant qu'il n'est pas activé.
const KEY = 'oche.drinks';
export const drinksOn = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const setDrinksOn = (v) => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* stockage indisponible */ } };

// verres cumulés par joueur dans la partie : portés par le dernier leg, et recopiés sur le leg suivant
export const drinksOf = (game) => game.data.legs[game.data.legs.length - 1]?.drinks || {};
export function withDrink(game, pid, delta) {
  const legs = game.data.legs; const last = legs[legs.length - 1];
  const cur = last.drinks || {};
  const drinks = { ...cur, [pid]: Math.max(0, (cur[pid] || 0) + delta) };
  return { ...game, data: { ...game.data, legs: [...legs.slice(0, -1), { ...last, drinks }] } };
}
