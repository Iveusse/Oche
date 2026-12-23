import { describe, expect, it } from 'vitest';
import { nextAction, replaceDart } from '../src/camera/reconcile.js';
import { runLeg } from '../src/engine/runner.js';
import { hitTest, polar } from '../src/camera/board.js';
import { hitTest as ocheHit } from '../src/lib/board.js';

const D = (id, seg, mult = 1) => ({ id, seg, mult, sure: true });
// rejoue ce que fait l'écran : applique les actions jusqu'à ce qu'il n'y en ait plus
function table(settings = { start: 501, in: 'single', out: 'double' }) {
  const leg = { order: ['a', 'b'], darts: [], validated: 0, continueForPlaces: null }; const st = { map: null, applied: new Set() };
  const run = () => runLeg('x01', settings, leg);
  const feed = (turn) => { for (let k = 0; k < 20; k++) { const r = run(); leg.validated = r.turns.length; const r2 = run(); const a = nextAction({ turn, map: st.map, applied: st.applied, legNo: 1, turnsDone: r2.turns.length, inTurn: !!r2.current, blocked: r2.over }); if (!a) return; if (a.map) { st.map = a.map; continue; } st.applied.add(a.add.id); leg.darts.push({ seg: a.add.seg, mult: a.add.mult, cam: a.add.cam }); } };
  return { leg, st, feed, run };
}
describe('caméra : rapprochement avec la partie', () => {
  it('ajoute chaque fléchette une seule fois, même si le message est répété', () => {
    const t = table(); const turn = { id: 'v1', cleared: false, darts: [D('v1.1', 20, 3), D('v1.2', 5)] }; t.feed(turn); t.feed(turn); expect(t.leg.darts.length).toBe(2);
  });
  it('complète avec des ratés quand on retire moins de 3 fléchettes', () => {
    const t = table(); t.feed({ id: 'v1', cleared: true, darts: [D('v1.1', 20), D('v1.2', 5)] }); expect(t.leg.darts.length).toBe(3); expect(t.leg.darts[2].mult).toBe(0); expect(t.run().turns.length).toBe(1);
  });
  it('ne donne jamais les fléchettes d\'une volée au joueur suivant', () => {
    const t = table({ start: 40, in: 'single', out: 'double' }); t.feed({ id: 'v1', cleared: false, darts: [D('v1.1', 20, 3), D('v1.2', 5), D('v1.3', 5)] });
    expect(t.leg.darts.length).toBe(1); expect(t.run().turns[0].bust).toBe(true); t.feed({ id: 'v1', cleared: true, darts: [D('v1.1', 20, 3), D('v1.2', 5), D('v1.3', 5)] }); expect(t.leg.darts.length).toBe(1);
    t.feed({ id: 'v2', cleared: false, darts: [D('v2.1', 1)] }); expect(t.run().current.p).toBe(1);
  });
  it('un bust corrigé rend ses fléchettes au même joueur', () => {
    const t = table({ start: 40, in: 'single', out: 'double' }); const turn = { id: 'v1', cleared: false, darts: [D('v1.1', 20, 3), D('v1.2', 5), D('v1.3', 5)] }; t.feed(turn);
    t.leg.darts = replaceDart(t.leg.darts, 0, { seg: 20, mult: 1, cam: 'v1.1' }); t.leg.validated = 0; t.feed(turn); expect(t.leg.darts.length).toBe(3); expect(t.run().ps[0].rem).toBe(10);
  });
  it('une fléchette annulée à la main ne revient pas', () => {
    const t = table(); const turn = { id: 'v1', cleared: false, darts: [D('v1.1', 20), D('v1.2', 5)] }; t.feed(turn); t.leg.darts.pop(); t.feed(turn); expect(t.leg.darts.length).toBe(1);
  });
  it('même lecture des zones que la cible tactile', () => {
    for (let r = 3.5; r < 180; r += 4) for (let a = 1; a < 360; a += 7) { const [x, y] = polar(r, a); const h = ocheHit(x / 170, y / 170); const c = hitTest(x, y); if (Math.abs(r - 170) > 2 && a % 18 !== 9) expect([c.seg, c.mult], `${r} ${a}`).toEqual([h.seg, h.mult]); }
  });
});
import { compare, score } from '../src/camera/compare.js';
describe('caméra : comparaison avec la saisie', () => {
  const h = (seg, mult = 1) => ({ seg, mult }); const d = (id, got, near = []) => ({ id, got, near });
  it('même volée dans un autre ordre : tout est juste', () => { expect(score(compare([d('1', h(5)), d('2', h(20, 3))], [h(20, 3), h(5), h(0, 0)]))).toEqual({ n: 2, ok: 2 }); });
  it('associe une erreur à la zone voisine', () => { const c = compare([d('1', h(1), [h(20)]), d('2', h(7))], [h(20), h(7), h(3)]); expect(c[0].truth).toEqual(h(20)); expect(c[2]).toEqual({ got: null, truth: h(3) }); });
  it('« Raté » au Shanghai : ailleurs dans la cible, ni juste ni faux', () => {
    const c = compare([d('1', h(3)), d('2', h(19)), d('3', h(7))], [h(3), { any: true }, { any: true }]); expect(score(c)).toEqual({ n: 1, ok: 1 }); expect(c.some((x) => x.truth === null)).toBe(false);
  });
  it('vrai hors cible au 501 : une fléchette lue dans la cible est une erreur, pas un fantôme', () => { expect(compare([d('1', h(3))], [h(0, 0)])[0].truth).toEqual(h(0, 0)); });
  it('repère un fantôme', () => { expect(compare([d('1', h(12)), d('2', h(9))], [h(9)]).find((c) => c.id === '1').truth).toBe(null); });
});
