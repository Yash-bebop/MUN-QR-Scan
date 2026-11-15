'use client';
import { useState } from 'react';
import { sb, login, setRemember } from '../lib/supabase';

const GoogleG = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const friendly = (e) =>
  e.code === 'email_not_confirmed' || e.message === 'Email not confirmed' ? 'Confirm your email first. Check your inbox for the link.'
  : e.code === 'invalid_credentials' || e.message === 'Invalid login credentials' ? 'Wrong email or password.'
  : e.message;

export default function AuthBox({ next, title, note }) {
  const [mode, setMode] = useState('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [keep, setKeep] = useState(true);
  const [msg, setMsg] = useState(null); // { text, kind: 'ok' | 'bad' }
  const [busy, setBusy] = useState(false);
  const up = mode === 'up';

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    setRemember(keep);
    const creds = { email: email.trim().toLowerCase(), password: pw };
    if (up) {
      const { error } = await sb.auth.signUp({ ...creds, options: { emailRedirectTo: location.origin + next } });
      setMsg(error ? { text: friendly(error), kind: 'bad' } : { text: 'Check your inbox and tap the confirmation link. It brings you straight back here.', kind: 'ok' });
    } else {
      const { error } = await sb.auth.signInWithPassword(creds);
      if (error) setMsg({ text: friendly(error), kind: 'bad' });
    }
    setBusy(false);
  };

  const forgot = async () => {
    if (!email) return setMsg({ text: 'Type your email above first.', kind: 'bad' });
    const { error } = await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: location.origin + '/reset' });
    setMsg(error ? { text: friendly(error), kind: 'bad' } : { text: 'Reset link sent. Check your inbox.', kind: 'ok' });
  };

  const pick = (m) => { setMode(m); setMsg(null); };

  return (
    <div className="panel">
      <h2>{title}</h2>
      <p className="muted">{note}</p>

      <button type="button" className="btn white google" onClick={() => { setRemember(true); login(next); }}><GoogleG />Continue with Google</button>
      <div className="divider">or use email and password</div>

      <div className="seg" role="tablist" aria-label="Sign in or create an account">
        <button type="button" role="tab" aria-selected={!up} onClick={() => pick('in')}>Sign in</button>
        <button type="button" role="tab" aria-selected={up} onClick={() => pick('up')}>Create account</button>
      </div>

      <form onSubmit={submit}>
        <label className="field">Email
          <input type="email" required inputMode="email" autoCapitalize="none" autoCorrect="off" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">{up ? 'Choose a password (8+ characters)' : 'Password'}
          <span className="pw">
            <input type={show ? 'text' : 'password'} required minLength={up ? 8 : undefined} autoComplete={up ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} />
            <button type="button" className="btn link" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep me signed in on this device
        </label>
        <button type="submit" className="btn" disabled={busy}>{busy ? 'Please wait…' : up ? 'Create account' : 'Sign in'}</button>
      </form>

      {msg && <p className={'note ' + msg.kind} role="status">{msg.text}</p>}
      {!up && <div className="btns" style={{ justifyContent: 'center', marginBottom: 0 }}><button type="button" className="btn link" onClick={forgot}>Forgot password</button></div>}
      <p className="muted" style={{ margin: '12px 0 0' }}>Use the email you were registered with and your pass will already be there.</p>
    </div>
  );
}
