# Release requirements

The ten features selected in the supplied project design define the semester release. Acceptance criteria below make those features testable; confirm implementation details with the team. None is implemented by this scaffold.

| ID | Feature | Acceptance criteria |
| --- | --- | --- |
| R01 | Create an account | Valid registration creates a user; duplicate or invalid input is rejected; passwords are salted and hashed. |
| R02 | Log in | Valid credentials create an authenticated session; invalid credentials return an error. |
| R03 | Log out | Logout invalidates the server-side session; replaying the old token cannot access protected data. |
| R04 | Enter semester schedule | A signed-in user can create a semester and courses with names, meeting days and times; saved data persists. |
| R05 | Upload class schedule | A supported file is parsed into a preview; the user corrects and confirms courses; unsupported or malformed files are rejected. |
| R06 | Edit courses | The owner can change course details; related schedules use the updated information. |
| R07 | Enter available study times | The user saves valid availability blocks; invalid time ranges are rejected. |
| R08 | Recommend study times | Generated sessions remain inside availability and avoid class/session conflicts; insufficient capacity is reported. |
| R09 | Account for course workload | For comparable courses and sufficient free time, higher workloads receive more study time; test the documented weighting policy. |
| R10 | Enter assignment due dates | An assignment title and valid due date are saved under an owned course and shown after reload. |

## Deferred scope

AI summaries, notes, flashcards, quizzes, password reset, exports, gamification and manual study-session editing are outside the selected ten-feature release unless the team revises its scope. The larger requirements document lists them, but they are not silently included here.

## Nonfunctional checks

- Security: password hashing, session invalidation, HTTPS before network deployment.
- Privacy: ownership enforced on every user-data lookup and mutation.
- Usability: keyboard-accessible forms and usable phone/desktop layouts.
- Performance: agree on a sample semester size and measure scheduling time against the design's couple-second target.
- Reliability: database persistence plus a backup and restore test; never claim data loss is impossible.
- Availability: document that local hosting depends on the host staying on.
- Maintainability: small components, services, tests and documented API contracts.
- Portability: browser-based UI with no student-side application installation.
