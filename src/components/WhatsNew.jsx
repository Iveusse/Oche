import React, { useState } from 'react';
import { Sheet } from './ui.jsx';
import { markNewsSeen, unseenNews } from '../lib/changelog.js';
import { getLook, isQlikTeam, setLook } from '../lib/theme.js';

export function WhatsNew() {
  const [news, setNews] = useState(() => unseenNews(isQlikTeam()));
  if (!news.length) return null;
  const close = () => { markNewsSeen(); setNews([]); };
  const apply = (look) => { setLook({ ...getLook(), ...look }); close(); };
  return (
    <Sheet onClose={close} label="Nouveautés">
      <span className="h2">Quoi de neuf ?</span>
      {news.map((e) => (
        <div key={e.id} className="col" style={{ gap: 8 }}>
          <span className="label">{e.date}</span>
          <b style={{ fontSize: 18 }}>{e.title}</b>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.5 }}>{e.items.map((t) => <li key={t}>{t}</li>)}</ul>
          {e.looks && (
            <div className="row" style={{ gap: 8 }}>
              {e.looks.map(([name, look]) => <button key={name} className="btn btn-primary grow" onClick={() => apply(look)}>{name}</button>)}
            </div>
          )}
        </div>
      ))}
      <button className="btn" onClick={close}>Fermer</button>
    </Sheet>
  );
}
