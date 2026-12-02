# Architecture and data model

## Architecture decision

Use Next.js as the React/TypeScript presentation layer, Express as the application/API layer, and MongoDB as the data layer. This retains the supplied starter's frontend framework while implementing the design's Express backend. The browser calls `/api`; Next.js forwards those calls to Express. MongoDB is accessed by Express only. Next.js route handlers should not duplicate business logic.

Tailwind is configured. Authentication is planned as JWT plus bcrypt, matching the design, but is not implemented or installed yet. Store sessions on the server and check revocation so logout actually invalidates access. Prefer an HttpOnly cookie with appropriate SameSite/Secure settings, and add CSRF defenses for state-changing requests. Define expiry, rate limiting, password length rules, and token validation as part of authentication implementation.

## Proposed collections (not implemented models)

| Collection | Required relationships and fields |
| --- | --- |
| users | normalized unique email, passwordHash, timestamps |
| sessions | userId, unique token/session identifier, expiresAt, revokedAt |
| semesters | userId, name, startDate, endDate, IANA timezone |
| courses | userId, semesterId, name, credits, workload, weekly meeting intervals |
| availability | userId, semesterId, weekly day/start/end intervals |
| assignments | userId, courseId, title, dueAt, importance |
| studySessions | userId, semesterId, courseId, startsAt, endsAt, generationId |

Index ownership and parent-reference fields used by queries. Use a unique index for normalized email and an expiry index for expired sessions, while checking expiry in code as well. Validate ownership of every referenced parent; a userId supplied by the browser must never establish ownership.

Store absolute events as UTC instants and retain the semester timezone to interpret recurring weekly meetings. Define daylight-saving and overnight interval behavior before writing the scheduler. Credit hours and workload ranges need runtime validation.

## Scheduling service contract

Input: owned semester, course workloads, class meetings, availability, assignment due dates, planning date range and the agreed session duration policy.

Output: ordered proposed/saved sessions plus unmet study minutes by course. Merge overlapping availability before allocation; subtract classes and already allocated sessions. Weight targets by workload and documented assignment urgency, then fit sessions into remaining intervals. Report insufficient capacity instead of inventing free time. Use a stable ordering for reproducible tests.

Decide whether regeneration replaces only automatically generated sessions. Keep generation metadata so old results can be replaced safely. The initial algorithm does not need an AI service.

## Schedule import

Start with one documented file format/layout. Enforce size/type limits on the server, extract text, show a correction preview, and save only after confirmation. Retain files only if necessary and define their cleanup policy. Use fictional fixtures.
