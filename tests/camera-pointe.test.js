import { describe, expect, it } from 'vitest';
import { lightGap, suspect } from '../src/camera/engine.js';

// Fond clair à droite de x = 50, noir à gauche ; un trait sombre horizontal arrive par la droite et s'arrête à x = end.
const w = 120; const h = 40; const mm = 2;
function scene(end) {
  const lo = new Float32Array(w * h * 3); const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; const bg = x > 50 ? 200 : 15; const v = x >= end && Math.abs(y - 20) <= 2 ? 15 : bg;
    for (let q = 0; q < 3; q++) { lo[i * 3 + q] = bg; data[i * 4 + q] = v; } data[i * 4 + 3] = 255;
  }
  return [{ lo, hi: lo, G: new Float32Array(w * h).fill(1) }, { data }];
}
describe('caméra : pointe au bord d\'un secteur noir', () => {
  it('fond clair visible avant le noir : la pointe est plantée dans le clair', () => {
    const [dm, cur] = scene(54); const a = lightGap(dm, cur, w, h, [51, 20], 1, 0, mm); expect(a).not.toBe(null); expect(51 + a).toBeGreaterThan(51); expect(51 + a).toBeLessThan(56);
  });
  it('trait continu jusqu\'au noir : la pointe est dedans', () => { const [dm, cur] = scene(30); expect(lightGap(dm, cur, w, h, [51, 20], 1, 0, mm)).toBe(null); });
});
describe('caméra : fausses fléchettes en plus', () => {
  const dart = (x, y, tip) => ({ x, y, mm, tip, tail: [tip[0] + 300, tip[1]] }); const first = dart(0, 0, [500, 500]);
  it('écarte un reste le long du corps', () => { expect(suspect(dart(40, 2, [600, 505]), [first])).toBe(true); });
  it('écarte ce qui est loin de la cible', () => { expect(suspect(dart(230, 0, [500, 900]), [first])).toBe(true); });
  it('garde une vraie fléchette voisine', () => { expect(suspect(dart(0, 15, [500, 530]), [first])).toBe(false); expect(suspect(dart(-20, 0, [460, 500]), [first])).toBe(false); });
});
