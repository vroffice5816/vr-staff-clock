# VRMA Staff Clock

Clock-in / clock-out for Vedic Roots Montessori Academy staff. Next.js 15 (App Router) +
Supabase (Auth + Postgres), deployed on Vercel. It replaces the Google Form.

- Staff sign in (email code or Google), scan the QR code at the entrance, and confirm.
  The first scan of the day is **In**, the next is **Out**.
- A punch only counts from the **school's internet connection**, from the person's
  **registered device**, with the time taken from the **database clock**. A saved link used at
  home is rejected.
- Office staff with **Remote allowed** can clock in from home; those punches are labelled Remote.
- **My punches** shows each school day with every punch and its location, flags missing days, and
  links to "Fix a punch" and "Request leave".
- Came back after forgetting to clock out? The confirm screen has **"I forgot to clock out"**: it clocks
  you back in now and sends the manager a request for the time you left.
- Forgotten punches go through **correction requests** that a manager approves. Punches are
  never edited or deleted, only voided, and every change is in the audit log.
- **Leave**: staff ask for sick, vacation, personal or other leave (full days or part of a day, ahead of
  time or for a recent past day). Vacation and personal leave need 14 days notice (Admin → Settings);
  sick and other leave can be reported any time. An admin approves or rejects it, or records it directly, and the
  staff member sees the answer on their Home page. Leave is recorded, not paid: the export lists it
  and the director decides.
- The admin downloads a **payroll .xlsx** in the same layout as the monthly timesheet tabs.

## 1. Create the database (test project first)

1. Create a Supabase project (region `ca-central-1`). Make a separate **test** project for trying it out.
2. **SQL Editor**: run the files in `supabase/migrations/` in order (`…_init.sql`, `…_forgot_clock_out.sql`,
   `…_merge_manager_admin.sql`, `…_leave_requests.sql`, then `…_leave_notice.sql`).
3. Test project only: open `supabase/seed.sql`, change `office@vedicroots.ca` to the email you'll
   sign in with, and run it. It adds two locations, 8 sample staff and a month of punches with
   the awkward cases (Missing Out, remote day, step-out, after-6 PM, manager entry, pending device).

## 2. Supabase Auth settings

Authentication → **Sign In / Providers**:
- **Allow new users to sign up: OFF.** Only people the admin adds can sign in (the app creates
  their login when you add them on the Staff page).
- Email: **Email OTP Expiration** = `600` seconds (10 min).

Authentication → **Emails → Templates → Magic Link**: replace the body so it sends a code,
not a link (links get "clicked" by email scanners and open in the wrong browser on iPhone):

```html
<h2>Your VRMA Staff Clock code</h2>
<p>Enter this code to sign in: <strong style="font-size:24px;letter-spacing:4px">{{ .Token }}</strong></p>
<p>It expires in 10 minutes. If you didn't ask for it, ignore this email.</p>
```

Authentication → **Emails → SMTP Settings**: connect a real sender (e.g. office@vedicroots.ca
through Google Workspace SMTP, or Resend). Supabase's built-in sender only allows a few emails
an hour, which isn't enough for launch day.

Authentication → **URL Configuration**: Site URL = your app address; add
`http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback` to Redirect URLs.

## 3. Run it locally

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

`.env.local` needs the project URL, the anon/publishable key and the **service-role / secret key**
(Project Settings → API). The service-role key is used only on the server; never give it a
`NEXT_PUBLIC_` prefix.

Sign in with the email you put in the seed. Your first device is approved automatically.
To test an on-site punch on your computer: **Admin → Locations → Print QR code** for BVR and click
the test link under the code (the seed lets `127.0.0.1`/`::1` count as BVR's network).

## 4. Google sign-in (optional, free, ~15 minutes)

1. [Google Cloud Console](https://console.cloud.google.com) → create a project (no billing needed).
2. **Google Auth Platform → Branding**: app name "VRMA Staff Clock", support email. Audience: **External**.
   Then **Publish app** (basic sign-in needs no Google review).
3. **Data Access**: keep only `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`.
4. **Clients → Create client → Web application**. Authorized redirect URI:
   `https://<your-project-ref>.supabase.co/auth/v1/callback`.
5. Supabase → Authentication → Providers → **Google**: enable, paste the Client ID and secret.
6. Set `NEXT_PUBLIC_GOOGLE_SIGN_IN=true` and redeploy.

Staff must use a Google account with the **same email** the admin entered for them.
Until Google verifies your brand (optional, a few days), the Google screen shows the Supabase
address instead of the app name.

## 5. Deploy (GitHub → Vercel)

1. Push this repo to GitHub, import it in Vercel.
2. Environment variables: the four in `.env.example` (`SUPABASE_SERVICE_ROLE_KEY` marked Sensitive),
   `NEXT_PUBLIC_SITE_URL=https://<your-domain>`.
3. **Deploy on Vercel**: the school-network check reads the `x-real-ip` header that Vercel sets.
   Behind a different host or proxy, make sure that header can't be set by the browser.

## 6. Going live checklist

- [ ] Run the migration on the **real** project (not the seed).
- [ ] **Admin → Locations**: add both schools. On a phone connected to each school's Wi-Fi, open
      the Locations page; it shows the current IP. Add the IPv4 address and the IPv6 prefix if shown.
- [ ] Print each location's QR code and post it at the entrance.
- [ ] **Admin → Staff**: add everyone (import from the Staff DB sheet), set roles, home location,
      on-payroll, remote-allowed, and which locations each manager manages.
- [ ] **Admin → Periods & holidays**: add the payroll periods and this year's holidays.
- [ ] Tell staff in writing what's recorded: IP address, device, and location at punch time.
- [ ] Run alongside the Google Form for 2 weeks; compare the exports; then switch at the start of a
      payroll period and take the form offline.

## How it works

| Piece | Where |
| --- | --- |
| Tables, punch rules, hours calculation, permissions | `supabase/migrations/…_init.sql` |
| Punch checks (device, IP, QR, cooldown, In/Out decision, flags) | `record_punch()` in the migration |
| Hours per day (Gross, Break, Net, status) | `daily_hours` view |
| Sign-in (email code, Google) | `app/login`, `app/auth/callback`, `lib/sign-in.ts` |
| Device cookie and registration | `lib/device.ts` |
| Scan → confirm → save (incl. "I forgot to clock out") | `app/(app)/scan`, `app/(app)/punch` |
| My punches (day by day) | `app/(app)/hours` |
| Manager screens | `app/(app)/manage` |
| Admin screens | `app/(app)/admin` |
| Leave requests and notifications | `supabase/migrations/…_leave_requests.sql`, `app/(app)/leave`, `lib/leave.ts` |
| Payroll workbook (timesheet, Exceptions and Leave sheets) | `lib/export.ts`, `app/api/export/route.ts` |

**Security model.** The browser never talks to Supabase directly. The anon/authenticated roles have
no access to any table or function, so a leaked public key can't read hours or create punches.
The Next.js server checks the session, then calls the database with the service-role key; the
database functions re-check permissions (`can_manage`) and write the audit log.

**Hours rules** (Admin → Settings): Gross = time clocked in (gaps between pairs are unpaid).
A 30-minute break is taken off days with Gross of 5.5 h or more (this matches the current timesheet
formulas). Days with a Missing Out, an unmatched punch or a pending request pay 0 until fixed.

**Not built yet:** email alerts at the 6 PM cutoff, the "no punches by 10 AM" alert, a rotating QR
code tablet, and a feed into the payroll manager's system.

## Commands

```bash
npm run dev        # local server
npm run lint
npm run typecheck
npm test           # time helpers, redirect safety, export layout
npm run build
```
