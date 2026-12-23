// Page ouverte par le QR code sur le téléphone posé sur le trépied.
import React, { useEffect, useRef, useState } from 'react';
import { camSend } from '../lib/api.js';
import { openLink, validRoom } from './link.js';
import { createSession } from './session.js';

export default function CameraScreen({ room }) {
  const video = useRef(null); const ses = useRef(null); const link = useRef(null); const last = useRef({ phase: 'hello' });
  const [up, setUp] = useState(false); const [peer, setPeer] = useState(false); const heard = useRef(0); const share = useRef(false); const [shared, setShared] = useState(false); const [st, setSt] = useState({ phase: 'hello' }); const [err, setErr] = useState(''); const [dim, setDim] = useState(false); const [stopped, setStopped] = useState(null); const [busy, setBusy] = useState(false); const zip = useRef(null); const [zipMsg, setZipMsg] = useState('');
  const ok = validRoom(room);
  useEffect(() => {
    if (!ok) return undefined;
    const push = () => link.current?.send({ t: 'state', ...last.current });
    link.current = openLink(room, 'cam', (m) => { if (m.t !== 'cmd') return; heard.current = Date.now(); setPeer(true); if (m.share !== undefined) { share.current = m.share; setShared(m.share); ses.current?.share(m.share); } if (m.c === 'ping') return; if (m.c === 'stop') { end(false); return; } if (ses.current) ses.current.cmd(m); else push(); }, (u) => { setUp(u); if (u) push(); });
    const beat = setInterval(() => { push(); if (Date.now() - heard.current > 9000) setPeer(false); }, 3000);
    return () => { clearInterval(beat); link.current?.send({ t: 'bye' }); link.current?.close(); ses.current?.close(); ses.current = null; };
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps
  // l'écran s'assombrit pendant le jeu (il doit rester allumé pour filmer)
  useEffect(() => { if (st.phase !== 'play' || dim) return undefined; const h = setTimeout(() => setDim(true), 12000); return () => clearTimeout(h); }, [st.phase, dim]);
  useEffect(() => { if (st.phase !== 'play') setDim(false); }, [st.phase]);

  const start = async () => {
    setErr(''); setBusy(true);
    try {
      const s = createSession(video.current, { onState: (x) => { last.current = x; setSt(x); link.current?.send({ t: 'state', ...x }); }, onImage: (i) => link.current?.send({ t: 'img', ...i }), onSend: (fn, a) => camSend(fn, { p_room: room, ...a }) });
      try { await s.start(); ses.current = s; s.share(share.current); } catch (e) { s.close(); throw e; }
    } catch (e) {
      setErr(e.name === 'NotAllowedError' ? "Accès à la caméra refusé. Sur iPhone : Réglages, puis Chrome ou Safari, et autorise l'appareil photo. Recharge ensuite la page." : e.name === 'NotFoundError' ? 'Aucune caméra trouvée sur cet appareil.' : `La caméra ne s'ouvre pas (${e.name}). Ferme les applis qui l'utilisent et réessaie.`);
    }
    setBusy(false);
  };
  async function end(tell = true) {
    const s = ses.current; last.current = { phase: 'off' }; if (tell) link.current?.send({ t: 'bye' }); setSt({ phase: 'off' }); let n = 0; let sent = false;
    if (s) { try { setStopped({ wait: true }); sent = share.current && await s.flush(); const e = await s.errors(); n = e.bad.length + e.inc.length; if (n && !sent) zip.current = await s.errorsZip(); } catch { n = 0; } s.close(); ses.current = null; } setStopped({ n, sent });
  }
  const sendZip = async () => { const f = zip.current; if (!f) return; try { if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); } setZipMsg('Merci !'); } catch (e) { if (e.name !== 'AbortError') setZipMsg('Envoi impossible, réessaie.'); } };

  if (!ok) return <div className="cam-page"><div className="h2">Ce lien n'est pas complet</div><div>Rescanne le QR code affiché sur l'autre téléphone.</div></div>;
  const live = !stopped && st.phase !== 'hello';
  return (
    <div className="cam-page">
      {!stopped && <div className="cam-pill flat"><i style={up && peer ? undefined : { background: 'var(--bad)' }} />{!up ? 'Connexion…' : peer ? 'Relié à l\'autre téléphone' : 'J\'attends l\'autre téléphone…'}</div>}
      <video ref={video} playsInline muted autoPlay className={live ? '' : 'off'} />
      {stopped ? (<>
        <div className="h1">Caméra arrêtée</div>
        {stopped.wait ? <div>J'envoie les dernières images, garde la page ouverte…</div> : stopped.sent ? <div style={{ lineHeight: 1.45 }}>Tout est envoyé, tu n'as rien à faire. {stopped.n > 0 ? `${stopped.n} erreur${stopped.n > 1 ? 's' : ''} ou incident${stopped.n > 1 ? 's' : ''} à étudier.` : 'Aucune erreur.'}</div> : stopped.n > 0 ? (<><div style={{ lineHeight: 1.45 }}>{stopped.n} erreur{stopped.n > 1 ? 's' : ''} ou incident{stopped.n > 1 ? 's' : ''} gardé{stopped.n > 1 ? 's' : ''} en image sur ce téléphone. Rien n'est envoyé sans toi.</div><button className="btn btn-primary" onClick={sendZip}>Envoyer les images</button>{zipMsg && <div>{zipMsg}</div>}</>) : <div>Aucune erreur à envoyer.</div>}
        <button className="btn btn-ghost" onClick={() => location.reload()}>Relancer la caméra</button>
      </>) : st.phase === 'hello' ? (<>
        <div className="h1">Ce téléphone sera la caméra</div>
        <div style={{ lineHeight: 1.45 }}>Pose-le sur le trépied, de biais, à 50-100 cm de la cible. Toute la cible doit être visible.</div>
        {err && <div role="alert" style={{ color: 'var(--bad)' }}>{err}</div>}
        <button className="btn btn-primary" disabled={busy} onClick={start}>{busy ? 'J\'ouvre la caméra…' : 'Lancer la caméra'}</button>
        <div className="small muted">Les images passent par internet jusqu'à l'autre téléphone. {shared ? 'Celles des erreurs, et quelques volées justes, sont aussi gardées 30 jours au plus dans la base privée d\'Oche, pour améliorer la lecture. Ça se coupe dans les Réglages.' : 'Elles ne sont pas stockées sur un serveur.'}</div>
      </>) : (<>
        <div className="h1">{st.phase === 'search' ? (st.info?.found ? 'Ne bouge plus…' : 'Montre-moi toute la cible') : 'Ne me touche plus'}</div>
        <div style={{ lineHeight: 1.45 }}>{st.phase === 'search' ? 'Cible vide, entière dans l\'image, vue de biais.' : 'Tout se passe sur l\'autre téléphone : calibrer, corriger, jouer.'}</div>
        <div className="grow" />
        <button style={{ minHeight: 48, fontWeight: 700, color: 'var(--text-2)' }} onClick={() => end()}>Arrêter la caméra</button>
      </>)}
      {dim && st.phase === 'play' && !stopped && <button className="cam-dim" aria-label="Rallumer l'écran" onClick={() => setDim(false)}><span>Caméra en cours<br />Touche pour rallumer</span></button>}
    </div>
  );
}
