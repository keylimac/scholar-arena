# Tests

Three suites. CI (`.github/workflows/ci.yml`) runs all three on every push and pull request; the `checks` job fails if any of them fail.

| Suite | Where | What it covers | Needs |
| --- | --- | --- | --- |
| Backend unit tests (xUnit) | `tests/ScholarArena.Tests` | Password hashing, email normalisation, one-time recovery codes (format, normalisation, matching), reset-email safety (unused endpoint), XP/level math vs `levels.json`, shop catalog vs server prices and art, study-planner validation, conflicts, repeats, workload and recommendations | .NET 9 SDK |
| Schedule + dashboard smoke test | `tests/ScheduleDashboardSmoke` | CSV/ICS schedule import and the dashboard view model | .NET 9 SDK |
| UI tests (jsdom) | `tests/ui/specs` | Every tab in the real `wwwroot` pages: login/sign-up (incl. the recovery-code popup), forgot/reset password via recovery code, app shell, dashboard, assignments, classes (grades, notes, import), calendar, planner, tutor, shop | Node 22 |
| API integration tests | `tests/ui/api` | The real server + MongoDB over HTTP: auth, recovery-code reset flow (single-use code + token, session revocation), cookies, CSRF guard, per-student privacy, rewards paid once, level bonus, shop, import, planner conflicts, dashboard, rate limiting | Node 22, running server, MongoDB |

## Run them

```bash
# backend
dotnet test tests/ScholarArena.Tests
dotnet run --project tests/ScheduleDashboardSmoke

# UI (first time: npm ci)
cd tests/ui && npm ci && npm test

# API integration — start MongoDB and the app first, on a FRESH server process.
# The tests make ~22 auth calls (sign-up, login, recover, reset), more than the
# production limit of 10 per 5 minutes, so raise it for the test server:
AUTH_RATE_LIMIT=30 dotnet run                # serves http://localhost:5199
cd tests/ui && SA_BASE_URL=http://localhost:5199 SA_AUTH_RATE_LIMIT=30 npm run test:api
```

Optional: run the fast suites automatically before every push with `git config core.hooksPath scripts/hooks`.

## How the UI tests work

`tests/ui/lib/harness.js` loads a real page from `wwwroot` into jsdom, runs its real `<script>` files in order, freezes the clock at **Wed 2026-11-25 10:30** and replaces `fetch` with `FakeApi` (`tests/ui/lib/fake-api.js`) — an in-memory copy of the backend routes that records every request. A test clicks and types like a student, then checks the page and exactly what was sent to the server.

```js
const h = await loadPage({ hash: "assignments", api: { assignments: [{ id: "a1", title: "Lab", due: "2026-11-27" }] } });
await h.click("#a-add");
await h.type("#f-title", "Essay");
await h.click("#f-save");
assert.equal(h.api.callsTo("POST", "/api/assignments")[0].body.title, "Essay");
h.close();
```

When you change an API's request or response shape, update `FakeApi` too, or the UI tests will test against the old contract.

`h.navigatedTo` lists the URLs the page tried to open (e.g. `reset-password.html?token=…`), and `h.navigations` counts them.

## How "forgot password" works (and is tested)

There are no reset emails. Sign-up returns a one-time `recoveryCode`, which `login.js` shows in the popup from `recovery-modal.js`. Forgot password posts email + code to `/api/auth/recover` → `{ resetToken }` → `reset-password.html?token=…` → `/api/auth/reset-password` → `{ ok, recoveryCode }` (a new code; the old one stops working). Typing the code as the password on the login page also returns `{ resetToken }`. Tests: `specs/login.test.js` (popup), `specs/password-reset.test.js` (pages), `api/api.test.js` (real server), `Auth/RecoveryCodeTests.cs` (code logic).

## Known gaps (tracked, not hidden)

- `StudyPlannerSchedulingTests.Higher_importance_wins_when_due_dates_tie` is **skipped** because the planner ignores importance (checklist item for Elijah). Remove the `Skip` when it's fixed.
- `api.test.js` has a `todo` for server-side session revocation on logout (backlog R03).
- `tests/PlannerSmoke/Program.cs` is an old copy of `Program.cs`, not a test. CI does not build it; delete it once real planner tests are agreed.
- `tests/password-smoke.cjs` is an old stand-alone check of the unused email mode of `password.js`; CI does not run it. The recovery-code flow is covered by `specs/password-reset.test.js`. Delete it when convenient.
