'use client';
import { useEffect, useRef, useState } from 'react';
import Cropper from 'react-easy-crop';
import PictureAnnouncement from './PictureAnnouncement';
import '../app/announcement.css';

// Output sizes. A crop is never scaled up past what the source really has.
const SHAPES = {
  arch: { label: 'Portrait arch', ratio: 4 / 5, w: 960, h: 1200, mask: '999px 999px 16px 16px' },
  wide: { label: 'Wide', ratio: 16 / 9, w: 1280, h: 720, mask: '14px' },
};
const clock = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

async function cropToBlob(src, a, shape) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not read that picture.')); i.src = src; });
  const S = SHAPES[shape];
  const w = Math.min(S.w, Math.round(a.width));
  const h = Math.round((w * S.h) / S.w);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#0a251d';                       // transparent PNGs end up on the app's green, not black
  g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, a.x, a.y, a.width, a.height, 0, 0, w, h);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not process that picture.'))), 'image/jpeg', 0.86));
}

const IMG_ICON = 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01';

// Pick a picture, crop it to the frame guests will see, preview it in the real announcement card.
// Nothing is uploaded here. onChange gets { blob, shape } (or null) and the parent uploads when the announcement is pushed.
export default function PicPicker({ title, note, onChange }) {
  const [src, setSrc] = useState(null);        // the picture the current result was cropped from
  const [draft, setDraft] = useState(null);    // the picture open in the cropper right now
  const [result, setResult] = useState(null);  // { blob, url, shape } once cropped
  const [shape, setShape] = useState('arch');
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const urls = useRef({});
  urls.current = { src, draft, result: result?.url };
  useEffect(() => () => Object.values(urls.current).forEach((u) => u && URL.revokeObjectURL(u)), []);   // tidy up on unmount

  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return setErr('Choose an image file.');
    if (f.size > 15e6) return setErr('That picture is too large. Choose one under 15 MB.');
    setErr('');
    if (draft && draft !== src) URL.revokeObjectURL(draft);
    setDraft(URL.createObjectURL(f));
    setCrop({ x: 0, y: 0 }); setZoom(1); setArea(null);
  };
  const changeShape = (s) => { setShape(s); setCrop({ x: 0, y: 0 }); setZoom(1); setArea(null); };
  const cancel = () => { if (draft !== src) URL.revokeObjectURL(draft); setDraft(null); setErr(''); };
  const adjust = () => { setShape(result.shape); setDraft(src); setArea(null); };
  const remove = () => {
    URL.revokeObjectURL(result.url); URL.revokeObjectURL(src);
    setResult(null); setSrc(null); setDraft(null); setErr(''); onChange(null);
  };

  const use = async () => {
    setBusy(true); setErr('');
    try {
      const blob = await cropToBlob(draft, area, shape);
      if (result) URL.revokeObjectURL(result.url);
      if (draft !== src && src) URL.revokeObjectURL(src);
      setSrc(draft);
      setResult({ blob, url: URL.createObjectURL(blob), shape });
      setDraft(null);
      onChange({ blob, shape });
    } catch (e) { setErr(e.message || 'Could not crop that picture. Try another.'); }
    setBusy(false);
  };

  // A plain helper, not a component: a component defined here would remount (and drop the OS file picker's selection) on every parent re-render.
  const choose = (className, children) => (
    <label className={className}>{children}<input type="file" accept="image/*" className="sr" onChange={pick} /></label>
  );

  return (
    <div className="field" style={{ gap: 0 }}>
      <span>Picture (optional)</span>
      {err && <p className="note bad" role="status" style={{ margin: '8px 0 0' }}>{err}</p>}

      {/* 1. nothing chosen yet */}
      {!draft && !result && (
        choose('pic-add', <>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={IMG_ICON} /></svg>
          <b>Add a picture</b>
          <span>You’ll crop it and see exactly how it looks before anything is sent.</span>
        </>)
      )}

      {/* 2. cropping */}
      {draft && (
        <div className="pic-box">
          <div className="seg" role="tablist" aria-label="Picture shape">
            {Object.entries(SHAPES).map(([k, s]) => (
              <button type="button" key={k} role="tab" aria-selected={shape === k} onClick={() => changeShape(k)}>{s.label}</button>
            ))}
          </div>
          <div className="crop pic-crop">
            <Cropper
              image={draft} crop={crop} zoom={zoom} maxZoom={4} aspect={SHAPES[shape].ratio} cropShape="rect" showGrid
              style={{ cropAreaStyle: { borderRadius: SHAPES[shape].mask } }}
              onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_, px) => setArea(px)}
            />
          </div>
          <p className="muted" style={{ margin: '10px 2px 0' }}>Drag to move, pinch or use the slider to zoom. The shape is what guests will see.</p>
          <label className="field" style={{ margin: '6px 0 0', fontWeight: 600 }}>Zoom
            <input type="range" min="1" max="4" step="0.02" value={zoom} onChange={(e) => setZoom(+e.target.value)} />
          </label>
          <div className="btns" style={{ marginBottom: 0 }}>
            <button type="button" className="btn" onClick={use} disabled={busy || !area}>{busy ? 'Cropping…' : 'Use this crop'}</button>
            <button type="button" className="btn alt" onClick={cancel} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}

      {/* 3. cropped: preview in the real card */}
      {!draft && result && (
        <div className="pic-preview" role="group" aria-label="Preview of the announcement">
          <div className="pic-preview-head">
            <span className="pill"><i className="dot" />Preview</span>
            <span className="muted">Not sent yet. This is how guests will see it.</span>
          </div>
          <PictureAnnouncement url={result.url} shape={result.shape} title={title} note={note} when={`Updated ${clock()}`} />
          <div className="btns" style={{ marginTop: 8 }}>
            <button type="button" className="btn alt sm" onClick={adjust}>Adjust crop</button>
            {choose('btn alt sm', 'Change picture')}
            <button type="button" className="btn danger sm" onClick={remove}>Remove</button>
          </div>
        </div>
      )}
    </div>
  );
}
