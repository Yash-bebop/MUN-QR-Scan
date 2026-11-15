'use client';
import { useEffect, useRef, useState } from 'react';
import { sb, useUser } from '../../lib/supabase';
import AuthBox from '../../components/AuthBox';

const COLORS = { ok: 'var(--ok)', duplicate: 'var(--bad)', wrong_phase: 'var(--warn)', invalid: 'var(--bad)', error: 'var(--bad)' };

const I = {
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  add: 'M12 5v14M5 12h14',
};
const Icon = ({ d }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

function Glyph({ s }) {
  const d = s === 'ok' ? 'M5 12.5l4.5 4.5L19 7.5' : s === 'wrong_phase' ? 'M12 7v6m0 4h.01' : 'M6 6l12 12M18 6L6 18';
  return <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

function useToast() {
  const [text, setText] = useState('');
  const timer = useRef();
  const show = (m) => { setText(m); clearTimeout(timer.current); timer.current = setTimeout(() => setText(''), 2600); };
  return [text, show];
}

function Scanner({ phase }) {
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

  const msg = res && {
    ok: phase === 'entry' ? 'Entry marked' : 'Plate recorded',
    duplicate: `Already ${phase === 'entry' ? 'checked in' : 'took a plate'} at ${res.at ? new Date(res.at).toLocaleTimeString() : 'an earlier time'}`,
    wrong_phase: 'Old QR. Ask them to refresh their pass',
    invalid: 'Unknown QR',
    error: res.message,
  }[res.status];

  return (
    <>
      <div className="finder"><i /><i /><i /><i /><div id="reader" /></div>
      {!res && <p className="muted hint">Hold the QR inside the corners. Results appear here.</p>}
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

  const total = rows.length, entered = rows.filter((r) => r.entered).length, ate = rows.filter((r) => r.ate).length;
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0) + '%';
  const FILTERS = [['all', 'Everyone'], ['out', 'Not in yet'], ['hungry', 'Not eaten']];
  const shown = rows
    .filter((r) => f === 'all' || (f === 'out' ? !r.entered : !r.ate))
    .filter((r) => [r.email, r.name, r.portfolio].join(' ').toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <div className="stats">
        <div className="stat"><b>{entered}</b><small>/ {total}</small><div>Entered</div><div className="meter"><i style={{ width: pct(entered) }} /></div></div>
        <div className="stat"><b>{ate}</b><small>/ {total}</small><div>Food served</div><div className="meter"><i style={{ width: pct(ate) }} /></div></div>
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
              {r.photo_url ? <img className="thumb" src={r.photo_url} alt="" referrerPolicy="no-referrer" /> : <span className="thumb">{(r.name || r.email)[0].toUpperCase()}</span>}
              <span className="who-t"><b>{r.name || 'No name yet'}</b><span className="muted">{r.portfolio || r.email}</span></span>
              <span className="mini"><span className={'chip' + (r.entered ? ' ok' : '')}>{r.entered ? '✓ Entry' : 'Entry'}</span><span className={'chip' + (r.ate ? ' ok' : '')}>{r.ate ? '✓ Food' : 'Food'}</span></span>
            </button>
            {isOpen && (
              <div className="guest-edit">
                <div className="muted">{r.email}</div>
                <input value={r.name || ''} placeholder="Name" aria-label="Name" onChange={(e) => set(r.id, 'name', e.target.value)} />
                <input value={r.portfolio || ''} placeholder="Portfolio" aria-label="Portfolio" onChange={(e) => set(r.id, 'portfolio', e.target.value)} />
                <input value={r.photo_url || ''} placeholder="Photo URL" aria-label="Photo URL" inputMode="url" onChange={(e) => set(r.id, 'photo_url', e.target.value)} />
                <div className="btns" style={{ margin: 0 }}>
                  <button className="btn sm" onClick={() => save(r)}>Save changes</button>
                  {admin && <button className="btn danger sm" onClick={() => del(r)}>Delete</button>}
                </div>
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
  const [f, setF] = useState({ name: '', email: '', portfolio: '' });
  const [bulk, setBulk] = useState('');
  const [msg, setMsg] = useState('');
  const [oc, setOc] = useState([]);
  const isOc = kind === 'oc';

  const loadOc = () => sb.rpc('admin_staff').then(({ data }) => setOc(data || []));
  useEffect(() => { loadOc(); }, []);

  const send = async (rows) => {
    const { data, error } = await sb.rpc(isOc ? 'admin_add_staff' : 'admin_add_attendees', { p_rows: rows });
    if (error) { setMsg(error.message); return false; }
    setMsg(`Added ${data.added}. Skipped ${data.skipped} (already on the list or invalid email).`);
    loadOc();
    return data.added > 0;
  };
  const addOne = async (e) => { e.preventDefault(); if (await send([f])) setF({ name: '', email: '', portfolio: '' }); };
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
        <button type="submit" className="btn">{isOc ? 'Add OC member' : 'Add attendee'}</button>
      </form>

      <div className="panel">
        <h2>Add many at once</h2>
        <p className="muted">One person per line: name, email{isOc ? '' : ', portfolio (optional)'}. You can paste straight from Excel or Google Sheets.</p>
        <textarea rows={7} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder="Aarav Sharma, aarav@gmail.com" aria-label="People to add, one per line" />
        <button className="btn" style={{ marginTop: 12 }} onClick={addMany}>Add all</button>
      </div>
      {msg && <p className="note" role="status">{msg}</p>}

      {isOc && (
        <>
          <h2 style={{ margin: '26px 0 6px' }}>Organising committee</h2>
          {oc.map((s) => (
            <div className="guest" key={s.email}>
              <div className="guest-head" style={{ cursor: 'default' }}>
                <span className="thumb">{(s.name || s.email)[0].toUpperCase()}</span>
                <span className="who-t"><b>{s.name || s.email}</b><span className="muted">{s.name ? s.email : s.role === 'admin' ? 'Admin' : 'OC member'}</span></span>
                {s.role === 'admin' ? <span className="chip ok">Admin</span> : <button className="btn danger sm" onClick={() => removeOc(s)}>Remove</button>}
              </div>
            </div>
          ))}
        </>
      )}
    </>
  );
}

export default function Organiser() {
  const user = useUser();
  const [role, setRole] = useState(undefined);
  const [phase, setPhase] = useState('entry');
  const [tab, setTab] = useState('scan');
  const [toastText, toast] = useToast();

  const loadPhase = () => sb.rpc('current_phase').then(({ data }) => data && setPhase(data));
  useEffect(() => { if (user) sb.rpc('my_role').then(({ data }) => setRole(data)); }, [user]);
  useEffect(() => {
    if (!role) return;
    loadPhase();
    const t = setInterval(loadPhase, 10000);
    return () => clearInterval(t);
  }, [role]);

  const switchPhase = async () => {
    const next = phase === 'entry' ? 'food' : 'entry';
    if (!confirm(`Switch every attendee's QR to the ${next} QR?`)) return;
    const { error } = await sb.rpc('set_phase', { p_phase: next });
    if (error) toast(error.message); else { setPhase(next); toast(`Everyone is on the ${next} QR`); }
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
  const tabs = [['scan', 'Scan', I.scan], ['list', 'Guests', I.list], ...(admin ? [['add', 'Add people', I.add]] : [])];

  return (
    <>
      <div className="oc-head">
        <span className="pill"><i className={'dot' + (phase === 'food' ? ' food' : '')} />Scanning for {phase === 'entry' ? 'entry' : 'food'}</span>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {admin && <span className="chip">Admin</span>}
          <button className="btn alt sm" onClick={() => sb.auth.signOut()}>Sign out</button>
        </span>
      </div>
      {admin && (
        <button className="btn warn" style={{ margin: '0 0 14px' }} onClick={switchPhase}>
          Switch everyone to the {phase === 'entry' ? 'food' : 'entry'} QR
        </button>
      )}

      {tab === 'scan' && <Scanner phase={phase} />}
      {tab === 'list' && <Attendees admin={admin} toast={toast} />}
      {tab === 'add' && admin && <AddPeople toast={toast} />}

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
