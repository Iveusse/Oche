import { describe, it, expect } from 'vitest';
import { rerouteSpeech, missedFinishSpeech } from '../src/screens/Play.jsx';
import { runLeg } from '../src/engine/runner.js';

const game = { mode: 'x01', settings: { start: 101, out: 'double' } };
const d = (seg, mult) => ({ seg, mult });
const run = (darts) => runLeg(game.mode, game.settings, { order: ['a', 'b'], darts, validated: 0 });
const step = (fn, darts, ...rest) => fn(game, run(darts.slice(0, -1)), run(darts), ...rest);

describe('annonces sur un finish', () => {
  it('fléchette conforme : silence, sauf si elle a coupé une annonce', () => {
    expect(step(rerouteSpeech, [d(20, 3)])).toBeNull(); // 101 : T20, 9, D16
    const redit = step(rerouteSpeech, [d(20, 3)], true);
    expect(redit).toMatch(/^Reste 41\. /);
  });
  it('plus de finish possible en cours de volée : le restant seul', () => {
    expect(step(rerouteSpeech, [d(1, 1), d(1, 1)])).toBe('Reste 99');
  });
  it('dernière fléchette ratée sur un finish : le restant est dit', () => {
    expect(step(missedFinishSpeech, [d(20, 3), d(1, 1), d(0, 0)])).toBe('Reste 40');
  });
  it('déjà annoncé en cours de volée : pas répété à la fin', () => {
    expect(step(missedFinishSpeech, [d(1, 1), d(1, 1), d(0, 0)])).toBeNull();
  });
});
