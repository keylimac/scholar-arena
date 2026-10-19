# Build backlog

Create these milestones and issues in GitHub. This file does not create remote issues automatically. Assign a teammate and reviewer to each issue.

## Milestone 1 — Foundation

- [ ] Upload starter and get all six development environments running.
- [ ] Agree on data model, timezone conventions, API responses and ownership rules.
- [ ] Confirm CI passes and configure repository review settings.
- [ ] Obtain a fictional sample of the supported schedule format and prove it can be parsed.

## Milestone 2 — Accounts

- [ ] R01: user model, registration validation and password hashing.
- [ ] R02: login, session storage, authentication middleware and login form.
- [ ] R03: logout with session revocation and a token-replay test.
- [ ] Test cross-user access rejection before enabling academic-data routes.

## Milestone 3 — Academic data

- [ ] R04: semester/course models, API routes and manual-entry forms.
- [ ] R06: course editing and invalidation/recalculation policy for generated sessions.
- [ ] R10: assignment model, due-date form and upcoming list.
- [ ] Verify persistence after restart and rejection of unowned parent IDs.

## Milestone 4 — Study planning

- [ ] R07: availability model, validation and form.
- [ ] R08: conflict-free scheduling service, saved sessions and calendar display.
- [ ] R09: workload weighting and insufficient-capacity reporting.
- [ ] Test overlapping availability, no free time, class collisions, timezones and deterministic output.

## Milestone 5 — Import

- [ ] R05: limit accepted format and size; parse a representative schedule.
- [ ] Show an editable preview before import, and avoid accidental duplicate courses.
- [ ] Test malformed, oversized and unsupported files and unauthorized access.

## Milestone 6 — Release

- [ ] Complete end-to-end workflow tests and mobile/keyboard checks.
- [ ] Test database backup and restore with fictional data.
- [ ] Measure scheduling performance on the agreed sample semester.
- [ ] Run the demo from a clean clone and document setup.
- [ ] Tag a release after all ten acceptance criteria pass.
