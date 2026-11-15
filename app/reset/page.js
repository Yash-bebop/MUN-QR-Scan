'use client';
import { useState } from 'react';
import Link from 'next/link';
import { sb, useUser } from '../../lib/supabase';

export default function Reset() {
  const user = useUser();
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) setMsg(error.message); else setDone(true);
  };

  if (user === undefined) return <div className="skeleton" style={{ height: 260 }} aria-label="Loading" />;
  if (!user) return (
    <div className="panel">
      <h2>This reset link has expired</h2>
      <p className="muted">Request a new one with “Forgot password” on the sign-in page.</p>
      <Link className="btn" href="/attendee">Back to sign in</Link>
    </div>
  );
  if (done) return (
    <div className="panel stack">
      <h2>Password updated</h2>
      <Link className="btn" href="/attendee">Go to my pass</Link>
      <Link className="btn alt" href="/organiser">Go to the organiser console</Link>
    </div>
  );
  return (
    <form className="panel" onSubmit={save}>
      <h2>Choose a new password</h2>
      <label className="field">New password (8+ characters)
        <input type="password" required minLength={8} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <button type="submit" className="btn">Save password</button>
      {msg && <p className="note bad" role="status">{msg}</p>}
    </form>
  );
}
