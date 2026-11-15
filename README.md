# DUMUN Vidhan Sabha: event pass

Next.js 14 + Supabase (Postgres, Google and email sign-in), deployed on Vercel.
Attendees sign in and get an entry QR, then a food QR. The organising committee scans at the doors.
The QR is only shown after sign-in and a saved name. The home page has no QR.

## Run locally
```bash
cp .env.example .env.local     # then fill in the two values
npm install
npm run dev                    # http://localhost:3000
```

## Environment variables
| Name | Where it comes from |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the anon / publishable key (`supabase projects api-keys --project-ref <ref>`) |

`NEXT_PUBLIC_` values are baked in at build time. After changing them on Vercel, redeploy.

## Database (Supabase CLI)
The schema lives in `supabase/migrations/`. It is safe to re-run.
```bash
supabase login
supabase init                  # answer n to the editor prompts
supabase link --project-ref <ref>
supabase db push
```
Admins are the three emails at the bottom of the migration. Change them there before the first push, or later with SQL.
Everything else (attendees, OC members) is added from the app's **Add people** tab.

## Ship changes
```bash
git add -A && git commit -m "message" && git push    # Vercel deploys main automatically
vercel --prod                                        # or deploy by hand
supabase db push                                     # only if you added a new migration
```

## Auth checklist (dashboard, one time)
- Supabase > Authentication > Sign In / Providers > Google: paste the Client ID and Secret.
- Supabase > Authentication > URL Configuration: Site URL = your Vercel URL; add redirect URLs `https://<app>.vercel.app/**` and `http://localhost:3000/**`.
- Google Cloud > Google Auth Platform: publish the app to **In production**, or only listed test users can sign in.
- Email and password sign-up needs custom SMTP (Supabase > Authentication > Emails > SMTP Settings). Supabase's built-in email only reaches your own team members.

## Event day
Organisers scan at entry. When entry is over, an admin taps **Switch everyone to the food QR**. Every attendee's screen flips within 5 seconds.
