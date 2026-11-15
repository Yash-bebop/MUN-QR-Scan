import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

// "Keep me signed in": session lives in localStorage (survives closing the browser).
// Unticked: it lives in sessionStorage (gone when the tab closes).
const store = typeof window === 'undefined' ? undefined : {
  getItem: (k) => localStorage.getItem(k) ?? sessionStorage.getItem(k),
  setItem: (k, v) => {
    const keep = localStorage.getItem('remember') === '0' ? sessionStorage : localStorage;
    (keep === localStorage ? sessionStorage : localStorage).removeItem(k);
    keep.setItem(k, v);
  },
  removeItem: (k) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};

export const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { storage: store } }
);

export const setRemember = (v) => localStorage.setItem('remember', v ? '1' : '0');

export const login = (next) =>
  sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + next } });

// undefined = still loading, null = signed out
export function useUser() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);
  return user;
}
