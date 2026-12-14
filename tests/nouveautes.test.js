import { describe, it, expect, beforeEach } from 'vitest';
import { CHANGELOG, initSeen, markNewsSeen, unseenNews } from '../src/lib/changelog.js';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
beforeEach(() => { for (const k of Object.keys(mem)) delete mem[k]; });

describe('nouveautés', () => {
  it('ids uniques, du plus récent au plus ancien', () => {
    const ids = CHANGELOG.map((e) => e.id);
    expect(ids).toEqual([...new Set(ids)].sort((a, b) => b - a));
  });
  it('un joueur existant voit tout ce qu’il a manqué, puis plus rien', () => {
    mem['oche.team'] = '"x"'; initSeen();
    expect(unseenNews(true)).toHaveLength(CHANGELOG.length);
    expect(unseenNews(false).some((e) => e.teamOnly)).toBe(false);
    markNewsSeen();
    expect(unseenNews(true)).toHaveLength(0);
  });
  it('un nouveau joueur ne voit rien', () => {
    initSeen();
    expect(unseenNews(true)).toHaveLength(0);
  });
});
