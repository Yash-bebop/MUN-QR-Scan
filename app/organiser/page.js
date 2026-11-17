'use client';
import { useEffect, useRef, useState } from 'react';
import { sb, useUser } from '../../lib/supabase';
import AuthBox from '../../components/AuthBox';
import Profile from '../../components/Profile';
import PicPicker from '../../components/PicPicker';

const COLORS = { ok: 'var(--ok)', duplicate: 'var(--bad)', wrong_phase: 'var(--warn)', invalid: 'var(--bad)', error: 'var(--bad)' };
const LABEL = { entry: 'Entry', food: 'Lunch', tea: 'High tea' };
const STAGES = [
  ['opening', 'Opening Ceremony'], ['chief_guest', 'Chief Guest Address'], ['session1', 'Session 1'], ['lunch', 'Lunch'],
  ['lobbying', 'Lobbying'], ['closing_statements', 'Closing Statements'], ['closing_ceremony', 'Closing Ceremony'], ['tea', 'Social and High Tea'],
];

const I = {
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  add: 'M12 5v14M5 12h14',
  mic: 'M4 10v4h3l5 4V6L7 10H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21c.6-4 3.8-6 7.5-6s6.9 2 7.5 6',
};
const Icon = ({ d }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

function Glyph({ s }) {
  const d = s === 'ok' ? 'M5 12.5l4.5 4.5L19 7.5' : s === 'wrong_phase' ? 'M12 7v6m0 4h.01' : 'M6 6l12 12M18 6L6 18';
  return <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

function useToast() {
  const [text, setText] = useState('');
  const timer = useRef();
  const show = (m) => { setText(m); clearTimeout(timer.current); timer.current = setTimeout(() => setText(''), 3200); };
  return [text, show];
}

// Admin sets (or resets) a password for someone on the guest or OC list. Runs on the server with the service key.
async function setPassword(email, password, name) {
  const { data } = await sb.auth.getSession();
  const res = await fetch('/api/admin/password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify({ email, password, name }),
  });
  const j = await res.json().catch(() => ({}));
  return res.ok ? null : j.error || 'Could not set the password.';
}
const gen = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

function Scanner() {
  const [res, setRes] = useState(null);
  const last = useRef({ t: '', at: 0 });

  useEffect(() => {
    let sc;
    (async () => {
      const { Html5Qrcode } = await import('html5-qrcode');
      sc = new Html5Qrcode('reader');
      sc.start({ facingMode: 'environment' }, { fps: 10, qrbox: 240 }, async (text) => {
        const t = text.trim();
        // ignore the same QR still sitting in frame
        if (t === last.current.t && Date.now() - last.current.at < 5000) return;
        last.current = { t, at: Date.now() };
        const { data, error } = await sb.rpc('scan_qr', { p_token: t });
        const r = error ? { status: 'error', message: error.message } : data;
        setRes(r);
        navigator.vibrate?.(r.status === 'ok' ? 80 : [80, 60, 80]);
      }, () => {}).catch((e) => setRes({ status: 'error', message: 'Camera unavailable. Allow camera access for this site, then reload.' }));
    })();
    return () => { sc?.isScanning && sc.stop().then(() => sc.clear()).catch(() => {}); };
  }, []);

  const L = res?.phase ? LABEL[res.phase] : '';
  const msg = res && {
    ok: res.phase === 'entry' ? 'Entry marked' : `${L} recorded`,
    duplicate: `Already ${res.phase === 'entry' ? 'checked in' : 'used for ' + L.toLowerCase()} at ${res.at ? new Date(res.at).toLocaleTimeString() : 'an earlier time'}`,
    wrong_phase: 'That QR isn’t open yet',
    invalid: 'Unknown QR',
    error: res.message,
  }[res.status];

  return (
    <>
      <div className="finder"><i /><i /><i /><i /><div id="reader" /></div>
      {!res && <p className="muted hint">Hold the QR inside the corners. Entry, lunch and high tea passes all scan here.</p>}
      {res && (
        <div className="res" role="status" style={{ background: COLORS[res.status] }}>
          <Glyph s={res.status} />
          {res.photo_url && <img src={res.photo_url} alt="" width="96" height="96" referrerPolicy="no-referrer" />}
          <h2>{msg}</h2>
          {res.name && <><b>{res.name}</b><span>{res.portfolio}</span></>}
        </div>
      )}
    </>
  );
}

function PasswordSetter({ email, name, has, toast, onDone }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (pw.length < 8) return toast('Use 8 or more characters.');
    setBusy(true);
    const err = await setPassword(email, pw, name);
    setBusy(false);
    if (err) return toast(err);
    toast('Password saved. Copy it now, it can’t be shown again.');
    onDone?.();
  };
  return (
    <div>
      <label className="field" style={{ margin: '4px 0 8px' }}>{has ? 'Set a new password' : 'Set a password (optional)'}
        <span className="pw">
          <input value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" placeholder="8+ characters" />
          <button type="button" className="btn link" onClick={() => setPw(gen())}>Generate</button>
        </span>
      </label>
      <div className="btns" style={{ margin: 0 }}>
        <button className="btn sm" onClick={save} disabled={busy || !pw}>{busy ? 'Saving…' : 'Save password'}</button>
        {pw && <button className="btn alt sm" onClick={() => navigator.clipboard?.writeText(pw).then(() => toast('Copied'))}>Copy</button>}
      </div>
    </div>
  );
}

const when = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Attendees({ admin, toast }) {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  const [open, setOpen] = useState(null);
  const load = () => sb.rpc('staff_attendees').then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, []);

  const set = (id, k, v) => setRows(rows.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  const save = async (r) => {
    const { error } = await sb.rpc('staff_update_attendee', { p_id: r.id, p_name: r.name, p_portfolio: r.portfolio, p_photo: r.photo_url || '' });
    toast(error ? error.message : 'Saved');
  };
  const del = async (r) => {
    if (!confirm(`Delete ${r.name || r.email}? Their scan history is removed too.`)) return;
    const { error } = await sb.rpc('admin_delete_attendee', { p_id: r.id });
    if (error) toast(error.message); else { toast('Deleted'); setOpen(null); load(); }
  };

  if (!rows) return <div className="skeleton" style={{ height: 240 }} aria-label="Loading attendees" />;

  const total = rows.length, seen = rows.filter((r) => r.logged_in).length, entered = rows.filter((r) => r.entered).length;
  const ate = rows.filter((r) => r.ate).length, tea = rows.filter((r) => r.tea).length;
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0) + '%';
  const FILTERS = [['all', 'Everyone'], ['unseen', 'Not signed in'], ['out', 'Not in yet'], ['hungry', 'No lunch yet']];
  const pass = { all: () => true, unseen: (r) => !r.logged_in, out: (r) => !r.entered, hungry: (r) => !r.ate };
  const shown = rows.filter(pass[f]).filter((r) => [r.email, r.name, r.portfolio].join(' ').toLowerCase().includes(q.toLowerCase()));
  const Stat = ({ n, label }) => <div className="stat"><b>{n}</b><small>/ {total}</small><div>{label}</div><div className="meter"><i style={{ width: pct(n) }} /></div></div>;

  return (
    <>
      <div className="stats">
        <Stat n={seen} label="Signed in" /><Stat n={entered} label="Entered" /><Stat n={ate} label="Lunch served" /><Stat n={tea} label="High tea served" />
      </div>
      <input type="search" placeholder="Search by name, email or portfolio" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search attendees" />
      <div className="chips" style={{ marginTop: 10 }}>
        {FILTERS.map(([k, label]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{label}</button>)}
      </div>

      {shown.length === 0 && <p className="empty">{total ? 'No one matches that.' : 'No attendees yet.'}</p>}
      {shown.map((r) => {
        const isOpen = open === r.id;
        return (
          <div className={'guest' + (isOpen ? ' open' : '')} key={r.id}>
            <button className="guest-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
              <span className={'avatar-w' + (r.logged_in ? ' seen' : '')} title={r.logged_in ? 'Has signed in' : 'Has not signed in yet'}>
                {r.photo_url ? <img className="thumb" src={r.photo_url} alt="" referrerPolicy="no-referrer" /> : <span className="thumb">{(r.name || r.email)[0].toUpperCase()}</span>}
              </span>
              <span className="who-t"><b>{r.name || 'No name yet'}</b><span className="muted">{r.portfolio || r.email}</span></span>
              <span className="mini">
                <span className={'chip' + (r.entered ? ' ok' : '')}>{r.entered ? '✓ Entry' : 'Entry'}</span>
                <span className={'chip' + (r.ate ? ' ok' : '')}>{r.ate ? '✓ Lunch' : 'Lunch'}</span>
                <span className={'chip' + (r.tea ? ' ok' : '')}>{r.tea ? '✓ Tea' : 'Tea'}</span>
              </span>
            </button>
            {isOpen && (
              <div className="guest-edit">
                <div className="muted">{r.email}</div>
                <div className="btns" style={{ margin: 0 }}>
                  <span className={'chip' + (r.logged_in ? ' ok' : '')}>{r.logged_in ? `Signed in${r.last_login ? ', last ' + when(r.last_login) : ''}` : 'Hasn’t signed in yet'}</span>
                  <span className="chip">{r.has_password ? 'Has a password' : 'No password (Google)'}</span>
                </div>
                <input value={r.name || ''} placeholder="Name" aria-label="Name" onChange={(e) => set(r.id, 'name', e.target.value)} />
                <input value={r.portfolio || ''} placeholder="Portfolio" aria-label="Portfolio" onChange={(e) => set(r.id, 'portfolio', e.target.value)} />
                <input value={r.photo_url || ''} placeholder="Photo URL" aria-label="Photo URL" inputMode="url" onChange={(e) => set(r.id, 'photo_url', e.target.value)} />
                <div className="btns" style={{ margin: 0 }}>
                  <button className="btn sm" onClick={() => save(r)}>Save changes</button>
                  {admin && <button className="btn danger sm" onClick={() => del(r)}>Delete</button>}
                </div>
                {admin && <PasswordSetter email={r.email} name={r.name} has={r.has_password} toast={toast} onDone={load} />}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function AddPeople({ toast }) {
  const [kind, setKind] = useState('attendee');
  const [f, setF] = useState({ name: '', email: '', portfolio: '', password: '' });
  const [bulk, setBulk] = useState('');
  const [msg, setMsg] = useState('');
  const [oc, setOc] = useState([]);
  const [ocOpen, setOcOpen] = useState(null);
  const isOc = kind === 'oc';

  const loadOc = () => sb.rpc('admin_staff').then(({ data }) => setOc(data || []));
  useEffect(() => { loadOc(); }, []);

  const send = async (rows) => {
    const { data, error } = await sb.rpc(isOc ? 'admin_add_staff' : 'admin_add_attendees', { p_rows: rows });
    if (error) { setMsg(error.message); return null; }
    setMsg(`Added ${data.added}. Skipped ${data.skipped} (already on the list or invalid email).`);
    loadOc();
    return data;
  };
  const addOne = async (e) => {
    e.preventDefault();
    const data = await send([f]);
    if (!data) return;
    if (f.password) {
      const err = await setPassword(f.email, f.password, f.name);
      setMsg((m) => m + (err ? ` Password not set: ${err}` : ` Password set to ${f.password}. Copy it now, it can’t be shown again.`));
    }
    setF({ name: '', email: '', portfolio: '', password: '' });
  };
  const addMany = async () => {
    const rows = bulk.split('\n')
      .map((l) => l.split(/[,\t]/).map((x) => x.trim()))
      .filter((c) => c.some(Boolean))
      .map(([name, email, ...rest]) => ({ name, email, portfolio: rest.join(', ') }));
    if (await send(rows)) setBulk('');
  };
  const removeOc = async (s) => {
    if (!confirm(`Remove ${s.name || s.email} from the organising committee?`)) return;
    const { error } = await sb.rpc('admin_remove_staff', { p_email: s.email });
    if (error) toast(error.message); else { toast('Removed'); loadOc(); }
  };

  return (
    <>
      <div className="seg" role="tablist" aria-label="Who are you adding?">
        <button role="tab" aria-selected={!isOc} onClick={() => { setKind('attendee'); setMsg(''); }}>Attendee</button>
        <button role="tab" aria-selected={isOc} onClick={() => { setKind('oc'); setMsg(''); }}>OC member</button>
      </div>

      <form className="panel" style={{ marginTop: 0 }} onSubmit={addOne}>
        <h2>{isOc ? 'Add one OC member' : 'Add one attendee'}</h2>
        <label className="field">Name<input autoComplete="off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field">Email they’ll sign in with<input type="email" required inputMode="email" autoCapitalize="none" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        {!isOc && <label className="field">Portfolio (optional)<input value={f.portfolio} onChange={(e) => setF({ ...f, portfolio: e.target.value })} /></label>}
        <label className="field">Password (optional)
          <span className="pw">
            <input autoComplete="off" placeholder="Leave empty if they will use Google" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
            <button type="button" className="btn link" onClick={() => setF({ ...f, password: gen() })}>Generate</button>
          </span>
        </label>
        <button type="submit" className="btn">{isOc ? 'Add OC member' : 'Add attendee'}</button>
      </form>

      <div className="panel">
        <h2>Add many at once</h2>
        <p className="muted">One person per line: name, email{isOc ? '' : ', portfolio (optional)'}. You can paste straight from Excel or Google Sheets. Set passwords afterwards from the Guests tab.</p>
        <textarea rows={7} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder="Aarav Sharma, aarav@gmail.com" aria-label="People to add, one per line" />
        <button className="btn" style={{ marginTop: 12 }} onClick={addMany}>Add all</button>
      </div>
      {msg && <p className="note" role="status">{msg}</p>}

      {isOc && (
        <>
          <h2 style={{ margin: '26px 0 6px' }}>Organising committee</h2>
          {oc.map((s) => {
            const isOpen = ocOpen === s.email;
            return (
              <div className={'guest' + (isOpen ? ' open' : '')} key={s.email}>
                <button className="guest-head" aria-expanded={isOpen} onClick={() => setOcOpen(isOpen ? null : s.email)}>
                  <span className={'avatar-w' + (s.logged_in ? ' seen' : '')}><span className="thumb">{(s.name || s.email)[0].toUpperCase()}</span></span>
                  <span className="who-t"><b>{s.name || s.email}</b><span className="muted">{s.name ? s.email : s.role === 'admin' ? 'Admin' : 'OC member'}</span></span>
                  <span className={'chip' + (s.role === 'admin' ? ' ok' : '')}>{s.role === 'admin' ? 'Admin' : s.logged_in ? 'Signed in' : 'Not yet'}</span>
                </button>
                {isOpen && (
                  <div className="guest-edit">
                    <div className="btns" style={{ margin: 0 }}>
                      <span className={'chip' + (s.logged_in ? ' ok' : '')}>{s.logged_in ? 'Has signed in' : 'Hasn’t signed in yet'}</span>
                      <span className="chip">{s.has_password ? 'Has a password' : 'No password (Google)'}</span>
                    </div>
                    <PasswordSetter email={s.email} name={s.name} has={s.has_password} toast={toast} onDone={loadOc} />
                    {s.role !== 'admin' && <button className="btn danger sm" style={{ justifySelf: 'start' }} onClick={() => removeOc(s)}>Remove from committee</button>}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </>
  );
}

function Announce({ stage, push, pushPic }) {
  const [text, setText] = useState('');
  const [head, setHead] = useState('');
  const [pic, setPic] = useState(null);       // { blob, shape } once a picture has been cropped. Uploaded only when pushed.
  const [picKey, setPicKey] = useState(0);    // bumping it resets the picker after a push
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (busy || (!text.trim() && !pic)) return;
    if (!pic) { push('custom', head.trim() || 'Announcement', text); setText(''); setHead(''); return; }   // unchanged text-only path
    setBusy(true);
    const ok = await pushPic(head.trim() || 'Announcement', text, pic);
    setBusy(false);
    if (ok) { setText(''); setHead(''); setPic(null); setPicKey((k) => k + 1); }
  };
  const cur = stage?.stage;
  const onScreen = stage ? (cur === 'registration' ? 'The registration QR' : cur === 'none' ? 'Nothing announced' : stage.title || 'Nothing announced') : '…';
  return (
    <>
      <div className="panel" style={{ marginTop: 0 }}>
        <h2>On every guest’s screen</h2>
        <p style={{ margin: 0 }}><span className="pill"><i className={'dot' + (stage?.phase === 'food' || stage?.phase === 'tea' ? ' food' : '')} />{onScreen}</span></p>
        <p className="muted" style={{ margin: '10px 0 0' }}>It stays there until you push something else. Lunch and Social and High Tea open their QR for everyone. Every other button shows a big announcement and moves the QR into each guest’s profile.</p>
      </div>

      <h2 className="sec" style={{ marginBottom: 4 }}>Itinerary</h2>
      <div className="stagegrid">
        {STAGES.map(([key, label]) => (
          <button key={key} className="btn alt" aria-pressed={cur === key} onClick={() => push(key, label)}>{label}</button>
        ))}
      </div>

      <form className="panel" onSubmit={submit}>
        <h2>Custom message</h2>
        <label className="field">Heading (optional)<input value={head} maxLength={60} onChange={(e) => setHead(e.target.value)} placeholder="Announcement" /></label>
        <label className="field">Message<textarea rows={4} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} placeholder="Delegates, please move to the main hall." /></label>
        <PicPicker key={picKey} title={head.trim() || 'Announcement'} note={text.trim()} onChange={setPic} />
        <button type="submit" className="btn" disabled={(!text.trim() && !pic) || busy}>{busy ? 'Uploading…' : 'Push to every guest'}</button>
      </form>

      <div className="panel">
        <h2>Fix a mistake</h2>
        <p className="muted">Pushed Lunch by accident? Put everyone back on the registration QR. The Lunch and high tea QRs are hidden again.</p>
        <div className="btns" style={{ margin: 0 }}>
          <button className="btn warn" onClick={() => push('registration', 'Registration', '', 'Put every guest back on the registration QR? The Lunch and high tea QRs will be hidden again.')}>Back to the entry QR</button>
          <button className="btn alt" onClick={() => push('none', '', '', 'Clear the announcement from every guest’s home screen?')}>Clear announcement</button>
        </div>
      </div>
    </>
  );
}

function MyProfile({ uid }) {
  const [p, setP] = useState(null);
  const load = () => sb.rpc('my_profile').then(({ data }) => setP(data));
  useEffect(() => { load(); }, []);
  if (!p) return <div className="skeleton" style={{ height: 260 }} aria-label="Loading your profile" />;
  return <Profile uid={uid} data={p} onChanged={load} />;
}

export default function Organiser() {
  const user = useUser();
  const [role, setRole] = useState(undefined);
  const [stage, setStage] = useState(null);
  const [tab, setTab] = useState('scan');
  const [toastText, toast] = useToast();

  const loadStage = () => sb.rpc('current_stage').then(({ data }) => data && setStage(data));
  useEffect(() => { if (user) sb.rpc('my_role').then(({ data }) => setRole(data)); }, [user]);
  useEffect(() => {
    if (!role) return;
    loadStage();
    const t = setInterval(loadStage, 10000);
    return () => clearInterval(t);
  }, [role]);

  const push = async (key, title, note, ask) => {
    const qr = key === 'lunch' || key === 'tea';
    if (ask ? !confirm(ask) : qr && !confirm(`Show the ${title} QR on every guest’s screen?`)) return;
    const { error } = await sb.rpc('set_stage', { p_stage: key, p_title: title || null, p_note: note || null });
    if (error) toast(error.message); else { toast(key === 'none' ? 'Announcement cleared' : `${title} is live`); loadStage(); }
  };

  // Custom announcement with a picture: upload the cropped JPEG, then push text and picture together in one step.
  const pushPic = async (title, note, pic) => {
    const setup = 'Picture setup is missing. Run the latest database migration.';
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const up = await sb.storage.from('announcements').upload(name, pic.blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (up.error) { toast(/bucket not found/i.test(up.error.message) ? setup : up.error.message); return false; }
    const url = sb.storage.from('announcements').getPublicUrl(name).data.publicUrl;
    const { error } = await sb.rpc('push_announcement', { p_title: title, p_note: note || null, p_image_url: url, p_shape: pic.shape });
    if (error) {
      sb.storage.from('announcements').remove([name]);   // don't leave an orphaned file behind
      toast(/could not find the function/i.test(error.message) ? setup : error.message);
      return false;
    }
    toast(`${title} is live`); loadStage();
    return true;
  };

  if (user === undefined || (user && role === undefined)) return <div className="skeleton" style={{ height: 300 }} aria-label="Loading" />;
  if (!user) return <AuthBox next="/organiser" title="Organiser sign in" note="Sign in with Google, or with an email and password." />;
  if (!role) return (
    <div className="panel">
      <p className="note bad" role="status" style={{ marginTop: 0 }}>{user.email} isn’t an organiser account. Ask an admin to add it.</p>
      <button className="btn alt" onClick={() => sb.auth.signOut()}>Sign out</button>
    </div>
  );

  const admin = role === 'admin';
  const tabs = [['scan', 'Scan', I.scan], ['list', 'Guests', I.list], ...(admin ? [['announce', 'Announce', I.mic], ['add', 'Add', I.add]] : []), ['me', 'Profile', I.me]];
  const live = stage ? (stage.stage === 'registration' ? 'Registration QR' : stage.stage === 'none' ? 'Nothing announced' : stage.title || 'Nothing announced') : '…';

  return (
    <>
      <div className="oc-head">
        <span className="pill"><i className={'dot' + (stage?.phase === 'food' || stage?.phase === 'tea' ? ' food' : '')} />Live: {live}</span>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {admin && <span className="chip">Admin</span>}
          <button className="btn alt sm" onClick={() => sb.auth.signOut()}>Sign out</button>
        </span>
      </div>

      {tab === 'scan' && <Scanner />}
      {tab === 'list' && <Attendees admin={admin} toast={toast} />}
      {tab === 'announce' && admin && <Announce stage={stage} push={push} pushPic={pushPic} />}
      {tab === 'add' && admin && <AddPeople toast={toast} />}
      {tab === 'me' && <MyProfile uid={user.id} />}

      <div style={{ height: 'calc(96px + env(safe-area-inset-bottom))' }} aria-hidden="true" />
      <nav className="nav" role="tablist" aria-label="Organiser sections">
        {tabs.map(([k, label, d]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}><Icon d={d} />{label}</button>
        ))}
      </nav>
      <div className={'toast' + (toastText ? ' on' : '')} role="status" aria-live="polite">{toastText}</div>
    </>
  );
}
