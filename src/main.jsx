import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { NoelDecor } from './components/NoelDecor.jsx';
import './styles.css';
import { applyLook, getLook } from './lib/theme.js';
import { initSeen } from './lib/changelog.js';
import { initNoelMusic } from './lib/noelMusic.js';

const CameraScreen = lazy(() => import('./camera/CameraScreen.jsx'));
const camRoom = new URLSearchParams(location.search).get('cam'); // ouvert par le QR code : ce téléphone sert de caméra

applyLook(getLook());
initSeen();
if (camRoom === null) initNoelMusic();

createRoot(document.getElementById('root')).render(camRoom !== null ? <Suspense fallback={null}><CameraScreen room={camRoom} /></Suspense> : <><App /><NoelDecor /></>);

if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
