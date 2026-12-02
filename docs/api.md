# API contract

Only GET /api/health is implemented. All feature endpoints below are planned, not fake success routes. Document full request/response schemas with examples in each feature PR.

## Implemented health response

GET `/api/health` returns HTTP 200 when connected to MongoDB, otherwise HTTP 503:

```json
{"service":"scholar-api","status":"ok","database":"connected"}
```

Unknown routes return HTTP 404 with an error envelope. Tests check health behavior and unknown routes.

## Planned endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /api/auth/register | Register account |
| POST | /api/auth/login | Create session |
| POST | /api/auth/logout | Revoke session |
| GET | /api/auth/me | Current user |
| POST, GET | /api/semesters | Create/list owned semesters |
| POST, GET | /api/semesters/:id/courses | Create/list owned courses |
| POST | /api/semesters/:id/courses/upload | Parse supported schedule into preview |
| PUT | /api/courses/:id | Edit owned course |
| POST, GET | /api/availability | Create/list owned availability |
| PUT, DELETE | /api/availability/:id | Edit/remove availability |
| POST | /api/courses/:id/assignments | Create assignment |
| GET | /api/assignments?upcoming=true | List upcoming owned assignments |
| PUT | /api/assignments/:id | Edit assignment |
| POST | /api/recommendations/generate | Generate and persist study sessions |
| GET | /api/study-sessions?semesterId=... | Retrieve owned generated sessions |

Confirm imported courses through the normal course-creation contract or a documented atomic batch route. Do not persist extraction results before the preview is approved.

Feature APIs should validate input, enforce ownership, use an error envelope such as `{ "error": { "code": "INVALID_INPUT", "message": "..." } }`, and return consistent HTTP status codes. Never return password hashes or tokens in logs.

Course deletion and other optional endpoints in the original design can be added after the selected ten requirements, unless needed for an agreed workflow.

## Implemented: schedule upload (R05)

Supported files: `.csv` (header row required) and `.ics` (calendar export), up to 200 KB / 50 classes. Fictional samples: `docs/samples/sample-schedule.csv` and `docs/samples/sample-schedule.ics`.

CSV headers are matched case-insensitively. Accepted names: `Name`/`Course`/`Course Name`/`Title`, `Code`/`Course Code`, `Days`/`Meeting Days`, `Start`/`Start Time`, `End`/`End Time`, `Time` (a range such as `9:00-10:15 AM`), `Instructor`/`Professor`, `Location`/`Room`, `Workload` (1–5). Days accept `MWF`, `TTh`, `TR`, `Mon/Wed`, `Monday Wednesday`, `TBA`. Times accept `9:30 AM`, `13:30`, `9am`.

The browser reads the file as text. The server never stores a preview.

POST `/api/classes/import/preview`, body `{ "fileName": "fall.csv", "content": "<file text>" }` → 200:

```json
{"rows":[{"line":2,"name":"Software Engineering I","code":"CSCI 4250","days":["Tue","Thu"],"start":"09:30","end":"10:45","instructor":"Dr. Example","location":"Gilbert 109","workload":3,"duplicate":false}],
 "errors":["Line 5: couldn't read days \"XYZ\"."]}
```

`duplicate: true` means the student already has that class (same code, or same name + days + start). Unsupported, empty, oversized or unreadable files return 400 `{ "error": "...", "errors": [...] }`.

POST `/api/classes/import`, body `{ "classes": [ /* rows from the preview, possibly edited */ ] }` → 200 `{ "created": [ClassItem...], "skipped": [{ "name": "...", "reason": "Already in your classes." }] }`. Rows are re-validated on the server; duplicates are skipped rather than created twice.

## Implemented: dashboard

GET `/api/dashboard?localNow=2026-11-25T10:30&days=7` (`days` 1–31, default 7) returns a `DashboardViewModel` aggregated from the class, assignment and event stores:

- `classes`: class meetings from now to the end of the range (archived classes and meetings already over today are left out; `inProgress` marks a class happening now).
- `assignments`: unfinished assignments that are overdue or due in the range (`overdue`, `daysUntilDue`, `subtasksDone`/`subtasksTotal`, class `color`).
- `studySessions`: calendar events with type `study` or source `planner`, including daily/weekly repeats, that haven't finished.
- `timeline`: the three lists merged, overdue first then by date/time (max 15).
- `summary`: `classesToday`, `assignmentsDueToday`, `assignmentsDueThisRange`, `overdueAssignments`, `studySessionsPlanned`, `studyMinutesPlanned`.

`localNow` is required (400 without it) because the server does not know the student's time zone.

## Schedule and syllabus import (drop box on My Classes)

All of these need a signed-in student and the usual `X-SA-Request: 1` header. Nothing is saved by a preview.

| Method and path | Body | Result |
| --- | --- | --- |
| `POST /api/classes/import/preview` | `{ fileName, content }` for `.txt .csv .ics`, or `{ fileName, base64 }` for `.docx` | `{ rows, errors }`; `rows[].duplicate` marks classes already added |
| `POST /api/classes/import` | `{ classes: [rows from the preview] }` | `{ created, skipped }` |
| `POST /api/syllabus/preview` | same file fields, plus `localNow` (`yyyy-MM-dd`, the browser's date) | `{ code, name, term, instructor, classRow, items, errors, ignoredLines }` |
| `POST /api/syllabus/import` | `{ className, items, newClass? }` | `{ assignments, events, classCreated, skipped }` |

A syllabus item is `{ title, kind, date, time?, importance, estimatedMinutes }` with `kind` one of
`assignment | project | quiz | exam`. Assignments and projects are created as assignments (they show on
the calendar by due date); quizzes and exams are created as `exam` calendar events. In a preview,
`past` marks dates before `localNow` and `duplicate` marks items already on the calendar. PDFs are
refused with a 400 that asks for `.docx` or `.txt`.

## Demo account

`ALLOW_DEMO_SEED=1 dotnet run -- --seed-demo` creates the live-demo student (level 50, 6,000 coins). See
`docs/demo-data/README.md`.
