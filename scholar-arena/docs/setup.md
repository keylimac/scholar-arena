# Local development setup

## Prerequisites

- Git and Node.js 22 with npm, installed in the same environment where you run the project.
- MongoDB Community running locally on port 27017. Docker is optional and is not required by this scaffold.
- VS Code or another editor.

Run `node --version`, `npm --version`, and `git --version` to check your tools. In Kali WSL, use Linux Node/npm inside WSL and place the project under your Linux home directory. In Windows PowerShell, use the Windows installations. Avoid sharing node_modules between the two environments.

## Install and configure

From the folder containing the root package.json:

```bash
npm ci
npm run setup
npm run dev
```

The setup command creates `apps/api/.env` and `apps/web/.env.local` without overwriting existing files. This command works in both PowerShell and Bash. Start MongoDB before development. If it is already installed as a Windows service, start that service; in WSL, use the service/start procedure for your installed MongoDB distribution. This repository does not install MongoDB or change OS services.

Default API configuration:

```dotenv
HOST=127.0.0.1
PORT=4000
MONGODB_URI=mongodb://127.0.0.1:27017/scholar_arena
```

The frontend uses `API_URL=http://127.0.0.1:4000` in its own environment file. It is server-side configuration; frontend requests use relative `/api` paths. No CORS setup is needed for this same-origin proxy.

## Verify

1. Open http://localhost:3000.
2. Click **Check API and database**. Both should be connected.
3. Open http://localhost:4000/api/health. A connected database returns HTTP 200. A disconnected database returns HTTP 503.
4. Run `npm run check` in another terminal.

The automated health tests inject database state and do not require MongoDB. They are not live MongoDB integration tests.

## Troubleshooting

- API unreachable: check terminal output, port conflicts, and API_URL.
- Database disconnected: check the service and URI, then restart `npm run dev`.
- Missing modules: run `npm ci` from the repository root.
- Changed dependencies: use npm install to update the root lockfile and commit package.json and package-lock.json together.
- API_URL changes for a production build: rebuild Next.js so the proxy target is updated.

## Local hosting and later deployment

Both services bind to loopback by default. This is a local development setup. A running PC is still hosting web servers; it must remain awake for the app to be accessible. For later network access, implement authentication and ownership checks first, then add HTTPS, restricted database access, backups with a tested restore procedure, and a service supervisor. Do not open the development database or API directly to the internet.
