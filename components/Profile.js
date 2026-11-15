'use client';
import { useState } from 'react';
import Cropper from 'react-easy-crop';
import { sb } from '../lib/supabase';

// Crop the chosen area to a 512x512 JPEG.
async function cropToBlob(src, a) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  c.getContext('2d').drawImage(img, a.x, a.y, a.width, a.height, 0, 0, 512, 512);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
}

// Shared by guests and OC members: photo (with a circular crop preview), name, optional password.
export default function Profile({ uid, data, guest, onChanged }) {
  const [src, setSrc] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null); // { text, kind }
  const [form, setForm] = useState({ name: data.name || '', portfolio: data.portfolio || '' });
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const say = (text, kind = 'ok') => setNote({ text, kind });

  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return say('Choose an image file.', 'bad');
    if (f.size > 15e6) return say('That photo is too large. Choose one under 15 MB.', 'bad');
    setNote(null); setCrop({ x: 0, y: 0 }); setZoom(1); setArea(null);
    setSrc(URL.createObjectURL(f));
  };
  const closeCrop = () => { URL.revokeObjectURL(src); setSrc(null); };

  const savePhoto = async () => {
    setBusy('photo');
    try {
      const blob = await cropToBlob(src, area);
      const path = `${uid}/avatar.jpg`;
      const up = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
      const r = await sb.rpc('set_my_photo', { p_url: url });
      if (r.error) throw r.error;
      closeCrop(); say('Photo updated.'); onChanged?.();
    } catch (e) { say(e.message || 'Could not save the photo. Try again.', 'bad'); }
    setBusy('');
  };

  const saveDetails = async (e) => {
    e.preventDefault();
    setBusy('details');
    const { error } = await sb.rpc('update_my_profile', { p_name: form.name.trim(), p_portfolio: form.portfolio.trim() });
    setBusy('');
    if (error) say(error.message, 'bad'); else { say('Details saved.'); onChanged?.(); }
  };

  const savePw = async (e) => {
    e.preventDefault();
    if (pw.length < 8) return say('Use 8 or more characters.', 'bad');
    setBusy('pw');
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy('');
    if (error) say(error.message, 'bad'); else { setPw(''); say('Password saved. You can sign in with it, or with Google.'); onChanged?.(); }
  };

  return (
    <>
      <div className="panel profile-head">
        {data.photo_url ? <img className="bigthumb" src={data.photo_url} alt="" referrerPolicy="no-referrer" /> : <span className="bigthumb">{(data.name || '?')[0].toUpperCase()}</span>}
        <div><h2 style={{ margin: 0 }}>{data.name || 'Your profile'}</h2>{data.portfolio && <div className="portfolio-t">{data.portfolio}</div>}</div>
      </div>
      {note && <p className={'note ' + note.kind} role="status">{note.text}</p>}

      {src ? (
        <div className="panel">
          <h2>Crop your photo</h2>
          <p className="muted">Drag to move it and use the slider to zoom. The circle is exactly what appears in the middle of your QR and on the scanner.</p>
          <div className="crop">
            <Cropper image={src} crop={crop} zoom={zoom} aspect={1} cropShape="round" showGrid onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_, px) => setArea(px)} />
          </div>
          <label className="field">Zoom
            <input type="range" min="1" max="3" step="0.02" value={zoom} onChange={(e) => setZoom(+e.target.value)} />
          </label>
          <div className="btns">
            <button className="btn" onClick={savePhoto} disabled={busy === 'photo' || !area}>{busy === 'photo' ? 'Saving…' : 'Use this photo'}</button>
            <button className="btn alt" onClick={closeCrop}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="panel">
          <h2>Profile photo</h2>
          <p className="muted">Shown in the centre of your QR and to the committee when you are scanned.</p>
          <label className="btn alt" style={{ cursor: 'pointer' }}>Choose a photo<input type="file" accept="image/*" className="sr" onChange={pick} /></label>
        </div>
      )}

      <form className="panel" onSubmit={saveDetails}>
        <h2>Your details</h2>
        <label className="field">Name<input required autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        {guest && <label className="field">Portfolio you’re representing<input autoComplete="off" value={form.portfolio} onChange={(e) => setForm({ ...form, portfolio: e.target.value })} /></label>}
        <button type="submit" className="btn" disabled={busy === 'details'}>{busy === 'details' ? 'Saving…' : 'Save details'}</button>
      </form>

      <form className="panel" onSubmit={savePw}>
        <h2>{data.has_password ? 'Change password' : 'Set a password'}</h2>
        <p className="muted">{data.has_password ? 'You can already sign in with a password.' : 'Optional. Most people sign in with Google, so you can skip this.'}</p>
        <label className="field">New password (8+ characters)
          <span className="pw">
            <input type={show ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <button type="button" className="btn link" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        <button type="submit" className="btn" disabled={busy === 'pw' || !pw}>{busy === 'pw' ? 'Saving…' : 'Save password'}</button>
      </form>
    </>
  );
}
