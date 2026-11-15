import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Server only. Uses the service role key, which must never be a NEXT_PUBLIC_ variable.
const service = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const like = (s) => s.replace(/[\\%_]/g, '\\$&');
const fail = (error, status) => Response.json({ error }, { status });

export async function POST(req) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return fail('The server is missing SUPABASE_SERVICE_ROLE_KEY.', 500);
  const sb = service();

  // 1. Who is calling? Must be a signed-in admin.
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data, error } = await sb.auth.getUser(token);
  const caller = data?.user;
  if (error || !caller?.email || !caller.email_confirmed_at) return fail('Please sign in again.', 401);
  const { data: me } = await sb.from('staff').select('role').ilike('email', like(caller.email)).maybeSingle();
  if (me?.role !== 'admin') return fail('Only admins can set passwords for other people.', 403);

  // 2. What do they want? Only people already on the guest list or the OC list.
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('That email looks wrong.', 400);
  if (password.length < 8) return fail('A password needs at least 8 characters.', 400);
  const [{ data: g }, { data: s }] = await Promise.all([
    sb.from('attendees').select('id').ilike('email', like(email)).maybeSingle(),
    sb.from('staff').select('email').ilike('email', like(email)).maybeSingle(),
  ]);
  if (!g && !s) return fail('Add this person to the guest or OC list first.', 400);

  // 3. One account per email: update it if it exists (for example after a Google sign-in), otherwise create it.
  const { data: id } = await sb.rpc('auth_user_id', { p_email: email });
  const res = id
    ? await sb.auth.admin.updateUserById(id, { password, email_confirm: true })
    : await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: body.name ? { full_name: String(body.name) } : undefined });
  if (res.error) return fail(res.error.message, 400);
  return Response.json({ ok: true, created: !id });
}
