'use client';
import { useState } from 'react';
import '../app/announcement.css';

// The announcement card with a picture. Used for real on the guests' home screen and, with the cropped
// file, as the organiser's preview, so what you preview is exactly what guests get.
// shape: 'arch' = 4:5 portrait inside the brass arch, 'wide' = 16:9 in a framed plate.
// If the picture can't be loaded it quietly falls back to the plain announcement card.
export default function PictureAnnouncement({ kick = 'Now happening', title, note, when, url, shape = 'arch' }) {
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const kind = shape === 'wide' ? 'wide' : 'arch';
  return (
    <section className={'stage' + (broken ? '' : ' pic ' + kind)}>
      {!broken && (
        <figure className="pic-frame">
          <div className={'pic-img' + (loaded ? ' on' : '')}>
            <img src={url} alt="" decoding="async" onLoad={() => setLoaded(true)} onError={() => setBroken(true)} />
          </div>
          <i className="pic-gem" aria-hidden="true" />
        </figure>
      )}
      <span className="kick">{kick}</span>
      <h1>{title}</h1>
      {note && <p className="msg">{note}</p>}
      {when && <p className="when"><i className="dot" /> {when}</p>}
    </section>
  );
}
