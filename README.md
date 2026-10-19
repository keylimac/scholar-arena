# Scholar Arena

Team starter for CSCI-4250-002 Software Engineering I.

A student planning application built with a Next.js/React frontend, Express API, and MongoDB database. This repository implements the project foundation, not the ten student-facing release features.

## Quick start

Use Node.js 22, npm, and a local MongoDB Community installation.

```bash
npm ci
npm run setup
# Start your local MongoDB service before the next command.
npm run dev
```

Open http://localhost:3000 and click **Check API and database**. The API runs at http://127.0.0.1:4000. The database check reports disconnected until MongoDB is running; restart the API after starting it.

Read [setup instructions](docs/setup.md) for Windows PowerShell and Kali WSL details.

## Implemented

- npm workspaces for web, API, and shared types.
- Next.js starter page and Tailwind styling.
- Express health endpoint and MongoDB connection.
- Browser-to-API proxy through Next.js.
- API health/404 tests, lint, TypeScript checks, build commands, and GitHub CI.
- Issue templates, PR checklist, development documentation, and release backlog.

## Not implemented yet

Registration, login/logout, student data models and CRUD, uploads, scheduling, and authorization. See the ten requirements in [requirements](docs/requirements.md). Do not enter real student data or expose this development starter publicly. Authentication dependencies will be selected and added with that feature; there are no pretend login endpoints.

The earlier Scholar Arena README described an arcade interface and AI features, but its source files were not part of the supplied attachments. This starter does not include or claim to preserve that missing application. AI, quizzes, and gamification are future scope.

## Repository map

| Path | Purpose |
| --- | --- |
| `apps/web` | Frontend pages, components, styles and API proxy |
| `apps/api` | Express app, database connection, tests and future feature modules |
| `packages/shared` | Types shared between frontend and API |
| `tests/e2e` | Location for future full workflow tests |
| `docs` | Requirements, design, backlog, setup and demonstration plan |
| `.github` | Automated checks and collaboration templates |
| `scripts` | Safe local configuration setup |

## Commands

| Command | Result |
| --- | --- |
| `npm run setup` | Copies example environment files without replacing existing configuration |
| `npm run dev` | Starts frontend and API together |
| `npm run check` | Runs lint, typechecking, API tests and both builds |
| `npm run build` | Checks shared declarations and builds API and frontend |
| `npm run start -w @scholar/api` | Starts the compiled API |
| `npm run start -w @scholar/web` | Starts the built frontend in another terminal |

For GitHub upload and settings, read [GitHub setup](docs/github-setup.md). For team workflow, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

The supplied MIT license is retained in LICENSE.
