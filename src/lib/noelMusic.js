import { load, save } from './store.js';

// Petite musique des thèmes de Noël : le refrain de « Jingle Bells » (J. Pierpont, 1857, domaine public),
// joué en boîte à musique par le navigateur. Aucun fichier audio.
// [note MIDI, durée en temps]
const E = 76; const F = 77; const G = 79; const C = 72; const D = 74;
const A_PART = [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4],
  [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5]];
export const TUNE = [...A_PART, [E, 1], [D, 1], [D, 1], [E, 1], [D, 2], [G, 2], ...A_PART, [G, 1], [G, 1], [F, 1], [D, 1], [C, 4]];
export const BEAT = 0.26; // secondes
const PAUSE = 4; // silence entre deux passages

export function playNote(ctx, out, midi, at, length) {
  const freq = 440 * 2 ** ((midi - 69) / 12);
  for (const [mult, vol] of [[1, 1], [2, 0.25], [3, 0.08]]) {
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.frequency.value = freq * mult;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.35, length * 1.3));
    osc.connect(gain).connect(out);
    osc.start(at); osc.stop(at + Math.max(0.4, length * 1.4));
  }
}

let ctx = null; let out = null; let timer = null; let micBusy = false;
const listeners = new Set();

export const musicOn = () => load('noelMusic', true);
export const setMusicOn = (v) => { save('noelMusic', v); listeners.forEach((f) => f(v)); sync(); };
export const onMusicChange = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const setMicBusy = (v) => { micBusy = v; sync(); };

function loop() {
  let at = ctx.currentTime + 0.1;
  const start = at;
  for (const [midi, beats] of TUNE) { playNote(ctx, out, midi, at, beats * BEAT); at += beats * BEAT; }
  timer = setTimeout(loop, (at - start + PAUSE) * 1000);
}

function stop() {
  clearTimeout(timer); timer = null;
  out?.disconnect(); out = null; // coupe aussi les notes déjà programmées
}

export function sync() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const wanted = musicOn() && !micBusy && !document.hidden && (document.documentElement.dataset.theme || '').startsWith('noel');
  if (!wanted) { if (timer) stop(); return; }
  ctx ||= new AC();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  if (timer) return;
  out = ctx.createGain(); out.gain.value = 0.07; out.connect(ctx.destination); // volume discret
  loop();
}

// iPhone n'autorise le son qu'après un geste : on (re)vérifie à chaque tap
export function initNoelMusic() {
  document.addEventListener('click', sync);
  document.addEventListener('visibilitychange', sync);
}
