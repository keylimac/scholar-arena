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
