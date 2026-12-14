import { load, save } from './store.js';

export const THEMES = [
  ['neon', 'Néon'],
  ['club', 'Club'],
  ['ocean', 'Océan'],
  ['violet', 'Violet'],
  ['clair', 'Clair'],
  ['qlik', 'Qlik'],
  ['qlik-sombre', 'Qlik sombre'],
  ['noel', 'Noël'],
  ['noel-sombre', 'Noël sombre'],
];

export const BOARDS = [
  ['classique', 'Classique'],
  ['bois', 'Pub'],
  ['electro', 'Électronique'],
  ['daltonien', 'Daltonien'],
  ['mono', 'Mono'],
  ['qlik', 'Qlik'],
  ['noel', 'Noël'],
];

// Thèmes Qlik réservés pour l'instant à l'équipe SYLLAM
const QLIK_TEAM = '4c17ac78-fff0-4f3e-8cf5-b6025e7e3d04';
export const isQlikTeam = () => load('team', null) === QLIK_TEAM;
export const allowedLooks = (list) => (isQlikTeam() ? list : list.filter(([k]) => !k.startsWith('qlik')));

export function getLook() {
  return { theme: load('theme', 'neon'), board: load('board', 'classique') };
}

export function applyLook({ theme, board }) {
  const el = document.documentElement;
  // le choix reste enregistré : une autre équipe sur le même téléphone voit juste le thème par défaut
  el.dataset.theme = allowedLooks(THEMES).some(([k]) => k === theme) ? theme : 'neon';
  el.dataset.board = allowedLooks(BOARDS).some(([k]) => k === board) ? board : 'classique';
  const bg = getComputedStyle(el).getPropertyValue('--bg').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && bg) meta.setAttribute('content', bg);
}

export function setLook(look) {
  save('theme', look.theme);
  save('board', look.board);
  applyLook(look);
}
