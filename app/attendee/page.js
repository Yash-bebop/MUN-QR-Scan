'use client';
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { sb, useUser } from '../../lib/supabase';
import AuthBox from '../../components/AuthBox';

// Keep the screen awake while the QR is showing, so it never dims at the desk.
function useWakeLock(on) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock;
    const grab = async () => { try { lock = await navigator.wakeLock.request('screen'); } catch {} };
    const again = () => { if (document.visibilityState === 'visible') grab(); };
    grab();
    document.addEventListener('visibilitychange', again);
    return () => { document.removeEventListener('visibilitychange', again); lock?.release().catch(() => {}); };
  }, [on]);
}

function ProfileForm({ form, setForm, onSave, onCancel, saving, error, finish }) {
  return (
    <form className="panel" onSubmit={onSave}>
      <h2>{finish ? 'Finish signing up' : 'Edit my details'}</h2>
      {finish && <p className="muted">Add your name and your pass appears right after.</p>}
      <label className="field">Your name
        <input required autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
      <label className="field">Portfolio you’re representing
        <input autoComplete="off" value={form.portfolio} onChange={(e) => setForm({ ...form, portfolio: e.target.value })} />
      </label>
      {error && <p className="note bad" role="status">{error}</p>}
      <div className="btns">
        <button type="submit" className="btn" disabled={saving}>{saving ? 'Saving…' : finish ? 'Save and show my pass' : 'Save changes'}</button>
        {onCancel && <button type="button" className="btn alt" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export default function Attendee() {
  const user = useUser();
  const [card, setCard] = useState(null);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [form, setForm] = useState({ name: '', portfolio: '' });

  const ready = !!card?.name;   // sign-up is complete once we know the person's name
  useWakeLock(ready);

  const load = async () => {
    const { data, error } = await sb.rpc('my_card');
    if (error) {
      setErr(error.message.includes('not_registered')
        ? 'This email isn’t on the guest list. Sign in with the email you registered with, or ask the organising committee.'
        : error.message);
    } else { setErr(''); setCard(data); }
  };

  // Poll so the QR flips to the food QR (and shows "used") without a refresh.
  useEffect(() => {
    if (!user) return;
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [user]);

  // First-time visitors: start the form with the portfolio the organisers already entered.
  useEffect(() => { if (card && !card.name) setForm({ name: '', portfolio: card.portfolio || '' }); }, [card === null, card?.name]);

  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setFormErr('Add your name.');
    setSaving(true); setFormErr('');
    const { error } = await sb.rpc('update_my_profile', { p_name: form.name.trim(), p_portfolio: form.portfolio.trim() });
    setSaving(false);
    if (error) return setFormErr(error.message);
    setEditing(false);
    load();
  };

  if (user === undefined) return <div className="skeleton" aria-label="Loading" />;
  if (!user) return <AuthBox next="/attendee" title="Sign in to see your pass" note="Your QR appears once you are signed in." />;
  if (err) return (
    <div className="panel">
      <p className="note bad" role="status" style={{ marginTop: 0 }}>{err}</p>
      <button className="btn alt" onClick={() => sb.auth.signOut()}>Sign out</button>
    </div>
  );
  if (!card) return <div className="skeleton" aria-label="Loading your pass" />;
  if (!card.name) return (
    <>
      <ProfileForm finish form={form} setForm={setForm} onSave={save} saving={saving} error={formErr} />
      <div className="btns" style={{ justifyContent: 'center' }}>
        <button className="btn link" onClick={() => sb.auth.signOut()}>Not you? Sign out</button>
      </div>
    </>
  );

  const isEntry = card.phase === 'entry';
  return (
    <>
      <div className={'pass ' + (isEntry ? 'entry' : 'food')}>
        <div className="pass-top">
          <span>{isEntry ? 'Entry pass' : 'Food pass'}</span>
          <span className="chip">{card.used ? 'Used' : 'Ready'}</span>
        </div>
        <div className="pass-body">
          <div key={card.phase} className={'qr' + (card.used ? ' used' : '')}>
            <QRCodeSVG value={card.token} size={260} level="H" marginSize={2} />
            {card.photo_url && !card.used &&
              <img className="avatar" src={card.photo_url} alt="" referrerPolicy="no-referrer" />}
            {card.used && <div className="stamp"><span>{isEntry ? 'Checked in' : 'Plate collected'}</span></div>}
          </div>
        </div>
        <div className="tear" />
        <div className="who">
          <h2>{card.name}</h2>
          {card.portfolio && <div className="portfolio">{card.portfolio}</div>}
          <p className="muted">
            {card.used
              ? (isEntry ? 'You’re checked in. This screen switches to your food QR when entry closes.' : 'Your plate is recorded. Nothing more to scan.')
              : `Show this QR at the ${isEntry ? 'entry desk' : 'food counter'}. It works once. Raise your brightness for a faster scan.`}
          </p>
        </div>
      </div>

      {editing ? (
        <ProfileForm form={form} setForm={setForm} onSave={save} onCancel={() => setEditing(false)} saving={saving} error={formErr} />
      ) : (
        <div className="btns">
          <button className="btn alt" onClick={() => { setForm({ name: card.name || '', portfolio: card.portfolio || '' }); setFormErr(''); setEditing(true); }}>Edit my details</button>
          <button className="btn alt" onClick={() => sb.auth.signOut()}>Sign out</button>
        </div>
      )}
    </>
  );
}
