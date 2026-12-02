# Scholar Arena: R04, R09, R10, R11, R12 implementation

These changes update the actual uploaded ASP.NET Core 9 + MongoDB application. They do **not** use fake recommendations or a second calendar database.

## Requirement-to-code map

| Requirement | What the user can do | Backend and frontend |
| --- | --- | --- |
| R04 Reset password | Save the one-time recovery code shown at sign-up; on Forgot password enter email + code (or type the code as the password on login), choose a new password, save the new code, and sign back in | `UserStore.cs`, `Program.cs` (`/api/auth/recover`, `/api/auth/reset-password`), `forgot-password.html`, `reset-password.html`, `password.js`, `recovery-modal.js`, `login.js` |
| R09 Enter available study times | Add, remove, and save weekly availability windows | `Models/StudyPlan.cs`, `StudyAvailabilityStore.cs`, `planner.js` |
| R10 Recommend study times | Preview up to 14 30–45 minute study blocks over the next seven days, with class and calendar conflicts excluded | `StudyPlanner.cs`, `POST /api/study/recommendations` |
| R11 Account for course workload | Set estimated minutes per assignment; earlier due dates take precedence and existing scheduled study minutes are counted | `Assignment.cs`, `AssignmentStore.cs`, `assignments.js`, `StudyPlanner.cs` |
| R12 Modify recommended sessions | Change dates or times before saving, then edit/delete saved sessions; results also appear in Calendar | `planner.js`, `EventStore.cs`, `POST/PUT/DELETE /api/study/planned` |

## Start the project

Prerequisites: **.NET 9 SDK**, **MongoDB** (local server or Atlas), **Node.js** for the included frontend checks. From the folder with `ScholarArena.csproj`:

```bash
dotnet restore
dotnet run --urls http://localhost:5199
```

Open `http://localhost:5199` and sign up/log in. Without MongoDB, account and study-planner operations cannot work. AI keys are not needed for any of these five requirements.

## Optional: password-reset emails (not used)

R04 works without any email provider: it uses the one-time recovery code shown when the account is created (and after every reset). The older email endpoint `/api/auth/forgot-password` is still in the code but no page calls it. If the team ever wants emailed links as well, this implementation uses the [Resend Email API](https://resend.com/docs/send-with-curl) directly over HTTPS and does not need another NuGet package.

Create a Resend API key, verify the sending domain, then provide **server-side** environment variables (never check the key into Git):

```bash
# bash / Linux / macOS
export RESEND_API_KEY='re_...'
export RESET_FROM_EMAIL='Scholar Arena <reset@your-verified-domain.com>'
export PUBLIC_BASE_URL='http://localhost:5199'  # local development ONLY

# Public deployment: use your real HTTPS URL for PUBLIC_BASE_URL.
```

On Windows PowerShell:

```powershell
$env:RESEND_API_KEY = 're_...'
$env:RESET_FROM_EMAIL = 'Scholar Arena <reset@your-verified-domain.com>'
$env:PUBLIC_BASE_URL = 'http://localhost:5199'
```

Restart the application, then click **Forgot password?** on login. The server generates a 256-bit random token, stores only its SHA-256 digest, limits each account to one reset request every two minutes, and expires it in 30 minutes. Token consumption and password replacement happen in one MongoDB update. Resetting the password invalidates previously issued login cookies. The response does not reveal whether an account exists. The email provider must be reachable over the network. A non-configured email provider returns an actionable 503 instead of a fake success.

New password hashes use PBKDF2-HMAC-SHA256 with 600,000 iterations, per-user random salts. Existing 100,000-iteration hashes still verify for backward compatibility. A real production deployment must use HTTPS and persist ASP.NET Core Data Protection keys across restarts/instances.

## Try the Study Planner

1. In **Assignments**, make two unfinished assignments with due dates (one tomorrow, another next week). Set estimated work for each to 60–180 minutes.
2. In **My Classes**, specify meeting days and times. In **Calendar**, create any personal appointment that should be blocked.
3. Open **Study Planner**, add e.g. Monday and Wednesday 18:00–20:00 availability; click **Save availability**.
4. Click **Recommend next 7 days**. The preview considers workload, due dates, recurring class meetings, existing study blocks, and calendar events. It won't automatically modify Calendar.
5. Adjust a suggested date/start/end if wanted, then click **Save to calendar**. Open **Calendar** to see the green study event.
6. Return to **Study Planner** and edit the saved session's date/time, click **Save changes**, or delete the session. Conflict errors are displayed instead of saving a conflicting time.
7. Regenerate suggestions: previously saved, future planner sessions count toward estimated work, so the same work isn't planned twice.

**Design choices:** no AI API call is required. Recommendation logic is deterministic and unit-testable. Availability uses local weekday/time; windows must stay inside one day and cannot overlap. Each session lasts 30–120 minutes on manual edit; recommended sessions are up to 45 minutes. Existing class meetings and custom events get a 10-minute buffer. A normal calendar event with no start or end is treated as all-day busy. This is a good initial MVP, not a time-zone/DST-aware multi-campus optimizer; avoid scheduling across overnight windows until you explicitly implement that.

## Tests

Run the backend smoke checks on a computer with the .NET 9 SDK:

```bash
dotnet run --project tests/PlannerSmoke/PlannerSmoke.csproj
```

The test code exercises weekday windows, invalid ranges, deadline priority, overlaps, recurring events, completed assignments, workload subtraction, and time validation **without MongoDB**. It throws on failure. These tests have been authored but **could not be executed in the preparation environment**, which has no `dotnet` command.

Run the JavaScript checks with Node 22+:

```bash
node tests/password-smoke.cjs
node --check wwwroot/js/planner.js
node --check wwwroot/js/login.js
node --check wwwroot/js/password.js
```

The password test covers HTTP request bodies, reset token handling, success/failure messaging, invalid links, and password confirmation. `tests/planner-browser-smoke.html` is an optional interactive test harness with mocked endpoints; open it in a real browser on a development machine. Headless Chromium did not complete in the preparation environment, so its assertions are **not** claimed as passing.

## Required manual backend checks before merging

1. Sign up for account A, log in, log out, and verify `/api/auth/me` returns 401 without a cookie. Setting `X-Student: A` without a cookie must **not** grant access.
2. Log in as A; save availability and an assignment, log out; log in as B; verify B cannot read/edit A's data (R30 ownership).
3. Sign up account A and note the recovery code from the popup. On Forgot password enter A's email + code, set a new password, save the NEW code from the popup, confirm the old password and old code fail and the new password succeeds. Confirm the reset page can't be reused and an old session cookie is rejected. Also try typing the code as the password on the login page: it must open the reset page, not log in.
4. Try overlapping weekly availability windows and invalid study session lengths: expect HTTP 400. Test collisions with class meetings and events: expect HTTP 409 when saving.
5. Save a suggested session, confirm it appears in Calendar, edit it, and delete it. Regenerate and verify remaining effort changes.
6. In your actual deployed environment, check HTTPS, email deliverability, production Data Protection key persistence and system/application logs.

## Verification completed in the preparation environment

- All `wwwroot/js/*.js` files passed `node --check`.
- `node tests/password-smoke.cjs` passed **12 frontend behavior checks**.
- Sample configuration JSON parsed correctly.
- Neither a .NET build, a MongoDB integration run, nor a Resend email delivery was possible here. Do **not** represent those as tested until run locally/CI.

## Version support and future improvements

The uploaded project targets **.NET 9**, so this update deliberately keeps `net9.0` to avoid unexpectedly changing the team's SDK and deployment requirements. Microsoft ends .NET 9 support on **November 10, 2026**. Plan an upgrade to **.NET 10 LTS** and validate it in CI as soon as possible; see [Microsoft .NET support policy](https://dotnet.microsoft.com/en-us/platform/support/policy).

Further improvements for a production launch: add automated ASP.NET integration tests with a disposable MongoDB instance, use an email-provider sandbox to verify real password-reset delivery, send account-change notifications, add a central time-zone setting for DST/overnight study windows, and introduce atomic conflict-safe session booking for simultaneous browser tabs.
