import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTrace } from '../src/camera/trace.js';

const turn = (id) => ({ id, engine: 2, done: true, checked: true, darts: [{ key: `${id}.1`, before: `a${id}`, after: `b${id}`, got: { seg: 1, mult: 1 }, truth: { seg: 20, mult: 1 } }] });
vi.mock('../src/camera/store.js', () => ({
  allTurns: async () => [turn(1), turn(2)],
  allOdd: async () => [],
  getFrame: async () => ({}),
}));

describe('caméra : journal des temps', () => {
  it('garde les derniers événements, avec l\'heure et la valeur arrondie', () => {
    let now = 1000; const t = createTrace(3, () => now);
    for (const c of ['a', 'b', 'c']) { t.add(c); now += 10; }
    t.add('d', 12.34567);
    expect(t.tail()).toEqual([[1010, 'b'], [1020, 'c'], [1030, 'd', 12.346]]);
    expect(t.tail(1)).toEqual([[1030, 'd', 12.346]]);
  });
});

describe('caméra : envoi quand la place des images est pleine', () => {
  let createSession; let session;
  beforeEach(async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    vi.stubGlobal('HTMLVideoElement', class {});
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({}) }), addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal('Worker', class { postMessage() {} terminate() {} });
    vi.stubGlobal('FileReader', class { readAsDataURL() { this.result = 'data:image/jpeg;base64,xx'; queueMicrotask(() => this.onload()); } });
    ({ createSession } = await import('../src/camera/session.js'));
  });
  afterEach(() => { session?.close(); vi.unstubAllGlobals(); });
  it('envoie quand même les rapports, sans réessayer chaque image', async () => {
    const sent = [];
    session = createSession({}, { onState: () => {}, onImage: () => {}, onSend: async (fn, a) => { sent.push(`${fn}:${a.p_id}`); return fn === 'oche_cam_frame' ? 'full' : 'ok'; } });
    session.share(true); await session.flush();
    expect(sent).toEqual(['oche_cam_frame:a1', 'oche_cam_report:t1', 'oche_cam_report:t2']);
  });
});
