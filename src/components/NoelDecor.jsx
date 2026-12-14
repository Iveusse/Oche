import React, { useEffect, useState } from 'react';
import { musicOn, onMusicChange, setMusicOn } from '../lib/noelMusic.js';

// Décor des thèmes de Noël : guirlande en haut et neige. Toujours monté, affiché seulement par le CSS.
const SWAGS = [0, 130, 260, 390];
const COLORS = ['#d7263d', '#f2b134', '#2f80c9', '#d7263d'];
const LIGHTS = [[24, 12], [52, 18], [82, 18], [108, 11]];

// positions pseudo-aléatoires fixes : la neige ne change pas à chaque rendu
const FLAKES = Array.from({ length: 36 }, (_, i) => {
  const r = (n) => ((i * n) % 101) / 101;
  return { left: `${(r(37) * 100).toFixed(1)}%`, size: 3 + Math.round(r(53) * 4), fall: 8 + r(71) * 9, delay: -r(89) * 17, drift: Math.round((r(29) - 0.5) * 60), opacity: 0.45 + r(43) * 0.45 };
});

function MusicButton() {
  const [on, setOn] = useState(musicOn);
  useEffect(() => onMusicChange(setOn), []);
  return (
    <button type="button" className={`noel-music ${on ? '' : 'off'}`} aria-pressed={on} aria-label={on ? 'Couper la musique de Noël' : 'Remettre la musique de Noël'} onClick={() => setMusicOn(!on)}>♪</button>
  );
}

export function NoelDecor() {
  return (<>
    <MusicButton />
    <div className="noel-decor" aria-hidden="true">
      <svg className="garland" viewBox="0 0 520 48" preserveAspectRatio="xMidYMin meet">
        {SWAGS.map((x, i) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d="M0 2Q65 34 130 2" fill="none" stroke="#1f6b43" strokeWidth="7" strokeLinecap="round" />
            <path d="M0 2Q65 34 130 2" fill="none" stroke="#3a9461" strokeWidth="11" strokeDasharray="1.5 5" />
            {LIGHTS.map(([cx, cy], k) => <circle key={cx} className="light" cx={cx} cy={cy} r="2.6" fill="#ffd66b" style={{ animationDelay: `${(i + k) * -0.45}s` }} />)}
            <g className="bauble">
              <line x1="65" y1="18" x2="65" y2="29" stroke="#c9a54a" strokeWidth="1.2" />
              <rect x="62" y="27" width="6" height="4" rx="1" fill="#c9a54a" />
              <circle cx="65" cy="38" r="8" fill={COLORS[i]} />
              <circle cx="62" cy="35" r="2.2" fill="#ffffff" opacity="0.6" />
            </g>
          </g>
        ))}
      </svg>
      {FLAKES.map((f, i) => (
        <span key={i} className="flake" style={{ left: f.left, width: f.size, height: f.size, opacity: f.opacity, animationDuration: `${f.fall}s`, animationDelay: `${f.delay}s`, '--drift': `${f.drift}px` }} />
      ))}
    </div>
  </>);
}
