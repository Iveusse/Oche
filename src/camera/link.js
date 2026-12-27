// Lien entre le téléphone en main et le téléphone caméra : un canal Supabase Realtime (broadcast).
// Rien n'est enregistré en base. Le nom du canal est un secret de 20 caractères, donné par le QR code.
import { sb } from '../lib/api.js';
import { load, save } from '../lib/store.js';
import { isQlikTeam } from '../lib/theme.js';

export const camBeta = () => load('camBeta', false) === true;
// envoi automatique des images des erreurs : d'office pour l'équipe d'Yves, sur demande pour les autres
export const camShare = () => load('camShare', null) ?? isQlikTeam();
export const setCamShare = (v) => save('camShare', v);
export const setCamBeta = (v) => save('camBeta', v);

const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newRoom = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => ALPHA[b % ALPHA.length]).join('');
export const validRoom = (r) => /^[a-z0-9]{20}$/.test(r || '');

// onMsg reçoit les messages de l'autre téléphone, onUp dit si le canal est ouvert
export function openLink(room, me, onMsg, onUp = () => {}) {
  let up = false; let closed = false; let ch = null; let retry = null;
  const connect = () => {
    if (closed) return;
    const mine = sb.channel(`oche-cam-${room}`, { config: { broadcast: { self: false } } }); ch = mine;
    mine.on('broadcast', { event: 'm' }, ({ payload }) => { if (payload && payload.from !== me) onMsg(payload); });
    mine.subscribe((status) => {
      if (ch !== mine) return; // l'ancien canal qu'on ferme n'a plus son mot à dire, sinon on se reconnecte sans fin
      up = status === 'SUBSCRIBED'; if (!closed) onUp(up);
      if (up && retry) { clearTimeout(retry); retry = null; } // la bibliothèque s'est reconnectée toute seule : on garde ce canal
      if (!up && !closed && !retry) retry = setTimeout(async () => { ch = null; await sb.removeChannel(mine); retry = null; connect(); }, 2500);
    });
  };
  connect();
  return {
    send(msg) { if (up && ch) ch.send({ type: 'broadcast', event: 'm', payload: { ...msg, from: me } }); return up; },
    close() { closed = true; clearTimeout(retry); if (ch) sb.removeChannel(ch); },
  };
}
