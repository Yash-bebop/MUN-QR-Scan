'use client';
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { sb, useUser } from '../../lib/supabase';
import AuthBox from '../../components/AuthBox';
import Profile from '../../components/Profile';
import PictureAnnouncement from '../../components/PictureAnnouncement';

const PASS = { entry: 'Entry pass', food: 'Lunch pass', tea: 'High tea pass' };
const HEAD = { entry: 'Registration', food: 'Lunch', tea: 'Social and High Tea' };
const USED = { entry: 'Checked in', food: 'Plate collected', tea: 'Collected' };
const DONE = { entry: 'You’re checked in', food: 'Lunch recorded', tea: 'High tea recorded' };
const WHERE = { entry: 'entry desk', food: 'lunch counter', tea: 'high tea counter' };
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const ICON = { home: 'M3 11l9-8 9 8M5 9.5V20h14V9.5', me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21c.6-4 3.8-6 7.5-6s6.9 2 7.5 6' };
const Icon = ({ d }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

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

function Qr({ p, photo }) {
  return (
    <div className={'qr' + (p.used ? ' used' : '')}>
      <QRCodeSVG value={p.token} size={260} level="H" marginSize={2} />
      {photo && !p.used && <img className="avatar" src={photo} alt="" referrerPolicy="no-referrer" />}
      {p.used && <div className="stamp"><span>{USED[p.phase]}</span></div>}
    </div>
  );
}

// The QR that is live right now, full size.
function BigPass({ card, p }) {
  return (
    <>
      <div className="headline"><span className="kick">{p.phase === 'entry' ? 'Welcome' : 'Now serving'}</span><h1>{HEAD[p.phase]}</h1></div>
      <div className={'pass ' + (p.phase === 'entry' ? 'entry' : p.phase)}>
        <div className="pass-top"><span>{PASS[p.phase]}</span><span className="chip">Ready</span></div>
        <div className="pass-body"><Qr key={p.phase} p={p} photo={card.photo_url} /></div>
        <div className="tear" />
        <div className="who">
          <h2>{card.name}</h2>
          {card.portfolio && <div className="portfolio">{card.portfolio}</div>}
          <p className="muted">Show this QR at the {WHERE[p.phase]}. It works once. Raise your brightness for a faster scan.</p>
        </div>
      </div>
    </>
  );
}

function Home({ card, go }) {
  const entry = card.passes.find((p) => p.phase === 'entry');
  const active = card.phase && card.passes.find((p) => p.phase === card.phase);

  if (active && !active.used) return <BigPass card={card} p={active} />;

  if (active) return (
    <section className="stage done">
      <span className="kick">All set</span>
      <h1>{DONE[active.phase]}</h1>
      <p className="msg">Your pass is saved in your profile. What happens next will appear right here.</p>
      <button className="btn alt" style={{ maxWidth: 260, margin: '0 auto' }} onClick={() => go('me')}>See my passes</button>
    </section>
  );

  const announced = card.stage !== 'none' && card.title;
  return (
    <>
      {announced && card.pic ? (
        <PictureAnnouncement key={card.pic.url} url={card.pic.url} shape={card.pic.shape} title={card.title} note={card.note} when={`Updated ${clock(card.pushed_at)}`} />
      ) : (
      <section className="stage">
        <span className="kick">{announced ? 'Now happening' : 'Welcome'}</span>
        <h1>{announced ? card.title : 'The programme appears here'}</h1>
        {card.note && <p className="msg">{card.note}</p>}
        {announced && <p className="when"><i className="dot" /> Updated {clock(card.pushed_at)}</p>}
      </section>
      )}
      {entry && !entry.used && (
        <div className="note">
          You haven’t checked in yet. Your entry pass is waiting in your profile.
          <button className="btn alt sm" style={{ marginTop: 10 }} onClick={() => go('me')}>Open my entry pass</button>
        </div>
      )}
    </>
  );
}

function Passes({ card }) {
  const [open, setOpen] = useState(null);
  return (
    <section>
      <h2 className="sec" style={{ marginTop: 18 }}>My passes</h2>
      {card.passes.map((p) => (
        <div className={'guest' + (open === p.phase ? ' open' : '')} key={p.phase}>
          <button className="guest-head" aria-expanded={open === p.phase} onClick={() => setOpen(open === p.phase ? null : p.phase)}>
            <span className="who-t"><b>{PASS[p.phase]}</b><span className="muted">{p.used ? USED[p.phase] : 'Not used yet. Tap to show the QR'}</span></span>
            <span className={'chip' + (p.used ? ' ok' : '')}>{p.used ? 'Used' : 'Ready'}</span>
          </button>
          {open === p.phase && <div style={{ padding: '6px 12px 18px' }}><Qr p={p} photo={card.photo_url} /></div>}
        </div>
      ))}
      <p className="muted" style={{ marginTop: 10 }}>Lunch and high tea passes show up here once the committee opens them.</p>
    </section>
  );
}

export default function Attendee() {
  const user = useUser();
  const [card, setCard] = useState(null);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [form, setForm] = useState({ name: '', portfolio: '' });
  const [tab, setTab] = useState('home');

  const ready = !!card?.name;   // sign-up is complete once we know the person's name
  useWakeLock(ready);

  const load = async () => {
    const [{ data, error }, img] = await Promise.all([sb.rpc('my_card'), sb.rpc('my_announcement_image')]);
    if (error) {
      setErr(error.message.includes('not_registered')
        ? 'This email isn’t on the guest list. Sign in with the email you registered with, or ask the organising committee.'
        : error.message);
    } else {
      setErr('');
      // A failed picture lookup keeps whatever picture was showing, so a blip never flickers it away.
      setCard((prev) => ({ ...data, pic: img.error ? prev?.pic ?? null : img.data }));
    }
  };

  // Poll so the home screen follows the committee (announcements, QR switches) without a refresh.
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

  return (
    <>
      {tab === 'home' && <Home card={card} go={setTab} />}
      {tab === 'me' && (
        <>
          <Passes card={card} />
          <Profile uid={user.id} guest data={card} onChanged={load} />
          <div className="btns"><button className="btn alt" onClick={() => sb.auth.signOut()}>Sign out</button></div>
        </>
      )}
      <div style={{ height: 'calc(96px + env(safe-area-inset-bottom))' }} aria-hidden="true" />
      <nav className="nav" role="tablist" aria-label="Sections">
        <button role="tab" aria-selected={tab === 'home'} onClick={() => setTab('home')}><Icon d={ICON.home} />Home</button>
        <button role="tab" aria-selected={tab === 'me'} onClick={() => setTab('me')}><Icon d={ICON.me} />Profile</button>
      </nav>
    </>
  );
}
