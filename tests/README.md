# Tests

Three suites. CI (`.github/workflows/ci.yml`) runs all three on every push and pull request; the `checks` job fails if any of them fail.

| Suite | Where | What it covers | Needs |
| --- | --- | --- | --- |
| Backend unit tests (xUnit) | `tests/ScholarArena.Tests` | Password hashing, email normalisation, reset-email safety, XP/level math vs `levels.json`, shop catalog vs server prices and art, study-planner validation, conflicts, repeats, workload and recommendations | .NET 9 SDK |
| Schedule + dashboard smoke test | `tests/ScheduleDashboardSmoke` | CSV/ICS schedule import and the dashboard view model | .NET 9 SDK |
| UI tests (jsdom) | `tests/ui/specs` | Every tab in the real `wwwroot` pages: login/sign-up, password reset, app shell, dashboard, assignments, classes (grades, notes, import), calendar, planner, tutor, shop | Node 22 |
| API integration tests | `tests/ui/api` | The real server + MongoDB over HTTP: auth, cookies, CSRF guard, per-student privacy, rewards paid once, level bonus, shop, import, planner conflicts, dashboard, rate limiting | Node 22, running server, MongoDB |

## Run them

```bash
# backend
dotnet test tests/ScholarArena.Tests
dotnet run --project tests/ScheduleDashboardSmoke

# UI (first time: npm ci)
cd tests/ui && npm ci && npm test

# API integration — start MongoDB and the app first, on a FRESH server process
# (the auth rate limit allows 10 login/sign-up calls per 5 minutes)
dotnet run                                   # serves http://localhost:5199
cd tests/ui && SA_BASE_URL=http://localhost:5199 npm run test:api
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

## Known gaps (tracked, not hidden)

- `StudyPlannerSchedulingTests.Higher_importance_wins_when_due_dates_tie` is **skipped** because the planner ignores importance (checklist item for Elijah). Remove the `Skip` when it's fixed.
- `api.test.js` has a `todo` for server-side session revocation on logout (backlog R03).
- `tests/PlannerSmoke/Program.cs` is an old copy of `Program.cs`, not a test. CI does not build it; delete it once real planner tests are agreed.
