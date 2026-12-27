import { describe, expect, it, vi } from 'vitest';

// vraie bibliothèque Supabase, faux serveur : il accepte tout, et on peut lui faire lâcher le canal
const serveur = vi.hoisted(() => ({ join: null, sock: null }));
vi.mock('../src/lib/api.js', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  class WS {
    constructor() { this.readyState = 0; serveur.sock = this; setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 10); }
    send(raw) { if (typeof raw !== 'string') return; const [j, ref, topic, event] = JSON.parse(raw); if (event === 'phx_join') serveur.join = [j, topic]; if (['phx_join', 'phx_leave', 'heartbeat'].includes(event)) setTimeout(() => this.emit([j, ref, topic, 'phx_reply', { status: 'ok', response: {} }]), 20); }
    emit(a) { this.onmessage?.({ data: JSON.stringify(a) }); }
    close() { this.readyState = 3; setTimeout(() => this.onclose?.({ code: 1000 }), 5); }
  }
  return { sb: createClient('http://x.test', 'k', { auth: { persistSession: false }, realtime: { transport: WS } }) };
});
vi.mock('../src/lib/store.js', () => ({ load: (k, d) => d, save: () => {} }));
vi.mock('../src/lib/theme.js', () => ({ isQlikTeam: () => false }));

describe('caméra : liaison entre les deux téléphones', () => {
  it('après une coupure, se reconnecte une fois et reste ouverte', async () => {
    const { openLink } = await import('../src/camera/link.js'); const etats = [];
    const link = openLink('abcdefghijklmnopqrst', 'main', () => {}, (up) => etats.push(up));
    await vi.waitFor(() => expect(etats).toEqual([true]));
    serveur.sock.emit([serveur.join[0], null, serveur.join[1], 'phx_error', {}]);
    await new Promise((r) => setTimeout(r, 9000));
    link.close();
    // une coupure, une reconnexion, et plus rien ensuite
    expect(etats).toEqual([true, false, true]);
  }, 15000);
  it('quand le serveur ferme le canal, en rouvre un et s\'arrête là', async () => {
    const { openLink } = await import('../src/camera/link.js'); const etats = [];
    const link = openLink('abcdefghijklmnopqrst', 'main', () => {}, (up) => etats.push(up));
    await vi.waitFor(() => expect(etats).toEqual([true]));
    serveur.sock.emit([serveur.join[0], serveur.join[0], serveur.join[1], 'phx_close', {}]);
    await new Promise((r) => setTimeout(r, 9000));
    link.close();
    // une coupure, une reconnexion, et plus rien ensuite
    expect(etats).toEqual([true, false, true]);
  }, 15000);
});
