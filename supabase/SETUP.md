# Supabase setup (dashboard settings)

These settings live in the Supabase dashboard, not in code. Redo them for any new Supabase project.

## Database
- Run every file in `supabase/migrations/` in order: Dashboard > SQL Editor > New query > paste > Run.

## Email login (6-digit code)
1. **Custom SMTP** (required before templates can be edited): Authentication > Emails > Set up SMTP.
   - Testing: Gmail (`smtp.gmail.com`, port 465, username = Gmail address, password = Google App Password).
   - Before launch: switch to a transactional email service with your own domain.
2. **Templates**: Authentication > Emails. In both **Magic link or OTP** and **Confirm signup**:
   - Subject: `Your SpeakMate code`
   - Body: `<h2>Your SpeakMate code</h2><p>Enter this code in the app: <strong>{{ .Token }}</strong></p>`
3. **Confirm email: OFF**: Authentication > Sign In / Providers > Email. With it on, new users get the
   "Confirm signup" link email instead of a code. Typing the emailed code still proves the address.

## Safety (reports, blocks, suspensions)
- Review reports: Table Editor > `reports`. Set `reviewed_at` when you have handled one.
- Automatic suspensions (3+ reporters in 7 days) appear in `suspensions`. To lift one early, delete its row.
- To suspend someone manually, insert a row in `suspensions` with `suspended_until` in the future.
