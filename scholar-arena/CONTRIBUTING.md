# Team workflow

Pick an issue, assign yourself, move it to In Progress, and create a branch such as `feat/12-course-editor` or `fix/34-overlap-check` from current main. Prefer a small working feature across frontend and backend over weeks of disconnected code.

Discuss endpoint shapes in docs/api.md before two people implement opposite sides. Use shared types for contracts and validate incoming JSON at runtime; TypeScript alone does not validate requests.

Before a pull request, run `npm run check`, update the docs, and record the outcome. Link the issue with `Closes #NUMBER`, include UI screenshots when relevant, and request one teammate review. Merge only after checks pass and review is resolved. Pull updated main before starting the next task.

## Definition of done

- Acceptance criteria demonstrated, including relevant error paths.
- Data survives an application restart when persistence is required.
- User A cannot read or modify User B's data.
- Tests cover relevant business logic and integration behavior.
- Documentation and API examples match the implementation.
- No secrets or real student data in code, screenshots or test fixtures.

## Suggested ownership

1. Authentication and access control.
2. Course/semester forms and calendar.
3. Schedule upload and preview.
4. Availability and scheduling algorithm.
5. Assignments and dashboard integration.
6. CI, integration coordination and release documentation.

Agree on names as a team. Every developer tests their own changes; integration ownership does not transfer all testing work to one person.
