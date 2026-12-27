// Côté téléphone en main : garde la liaison ouverte d'un leg et d'une partie à l'autre.
import { useSyncExternalStore } from 'react';
import { load, save } from '../lib/store.js';
import { camClose, camOpen } from '../lib/api.js';
import { camShare, newRoom, openLink, validRoom } from './link.js';

// phase : off (personne) | hello (page ouverte, caméra pas encore lancée) | search | check | play
const EMPTY = { room: null, up: false, seen: 0, online: false, phase: 'off', status: '', info: null, turn: null, visits: null, tally: null, sent: null, img: null };
let S = EMPTY; let link = null; let timer = null; const subs = new Set();
let allowed = false; // la base accepte les images de cette liaison
let tried = 0;
let lost = null; // une coupure de quelques secondes se répare seule : on ne l'affiche pas
async function allow() { tried = Date.now(); const want = camShare(); try { if (want) await camOpen(S.room); else if (load('camRoomOpen', false)) await camClose(S.room); save('camRoomOpen', want); allowed = want; } catch { allowed = false; } }
const set = (p) => { S = { ...S, ...p }; for (const f of subs) f(); };

function onMsg(m) {
  if (m.t === 'state') set({ seen: Date.now(), online: true, phase: m.phase, status: m.status || '', info: m.info || null, turn: m.turn || null, visits: m.visits ?? 0, tally: m.tally || null, sent: m.up || null });
  else if (m.t === 'img') set({ seen: Date.now(), online: true, img: { src: m.src, tips: m.tips || [], kind: m.kind, w: m.w, h: m.h } });
  else if (m.t === 'bye') set({ online: false, phase: 'off', img: null, turn: null });
}
export const remote = {
  get: () => S,
  sub: (f) => { subs.add(f); return () => subs.delete(f); },
  start() {
    if (link) return;
    let room = load('camRoom', null); if (!validRoom(room)) { room = newRoom(); save('camRoom', room); }
    set({ ...EMPTY, room });
    link = openLink(room, 'main', onMsg, (up) => { if (up) { clearTimeout(lost); lost = null; set({ up }); } else if (!lost) lost = setTimeout(() => { lost = null; set({ up }); }, 4000); if (up) { remote.cmd('hi', { share: allowed }); allow().then(() => remote.cmd('hi', { share: allowed })); } });
    timer = setInterval(() => { if (S.online && Date.now() - S.seen > 9000) set({ online: false }); else if (S.up) { if (camShare() && !allowed && Date.now() - tried > 20000) allow(); remote.cmd(S.online ? 'ping' : 'hi', { share: allowed }); } }, 3000);
  },
  share() { if (link) allow().then(() => remote.cmd('ping', { share: allowed })); },
  // nouveau QR : l'ancien téléphone caméra n'est plus relié
  reset() { remote.cmd('stop'); remote.stop(); save('camRoom', null); remote.start(); },
  // la caméra observe pendant qu'on saisit à la main
  observing: () => load('camObs', false) === true,
  observe(v) { save('camObs', v); if (v) remote.start(); else { remote.cmd('stop'); remote.stop(); } for (const f of subs) f(); },
  stop() { link?.close(); link = null; clearInterval(timer); clearTimeout(lost); lost = null; set(EMPTY); },
  cmd(c, o = {}) { return link?.send({ t: 'cmd', c, at: Date.now(), ...o }); },
};
export const useRemote = () => useSyncExternalStore(remote.sub, remote.get);
export const camUrl = (room) => `${location.origin}/?cam=${room}`;
