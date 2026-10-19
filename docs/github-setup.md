# GitHub setup

## Upload the starter

1. Extract Scholar_Arena_GitHub_Starter.zip.
2. Create a GitHub repository named `scholar-arena`. Choose visibility according to your course rules. Leave the new repository empty (do not add a second README or license).
3. Upload the CONTENTS of the extracted `scholar-arena` folder into the repository root. The root should show `apps`, `packages`, `docs`, `.github`, and `package.json` directly. Do not upload only the ZIP, and do not add an extra enclosing folder.
4. Make sure `.github`, `.gitignore`, `.nvmrc`, `.editorconfig`, and both `.env.example` files are included. GitHub Desktop or Git is the most reliable way to preserve these files.

GitHub Desktop option: create a local repository from the extracted project folder, review the changes, make the initial commit, and publish it. If you already created an empty remote, use Git or clone it first and copy the extracted contents into that clone.

Git option (replace YOUR-OWNER with your actual GitHub username or organization):

```bash
git init -b main
git add .
git commit -m "chore: initialize Scholar Arena team starter"
git remote add origin https://github.com/YOUR-OWNER/scholar-arena.git
git push -u origin main
```

Do not run the initialization steps inside an existing repository. For an existing project, make a branch and reconcile files instead of blindly overwriting it.

## Settings you must configure on GitHub

Files cannot automatically create collaborators, project boards, milestones, or branch rules.

- Add your five teammates as collaborators, or assign organization team access.
- Create a Project board with Backlog, Ready, In Progress, Review, Done.
- Add labels: frontend, backend, database, testing, documentation, bug, blocked.
- Create the six milestones listed in backlog.md.
- Create issues from backlog.md and select one owner for each task.
- After CI first runs, protect main where your account plan supports it: require a pull request, one teammate approval, resolved review conversations, and the `checks` status check from CI. Disallow force pushes and deletion.
- Use squash merge and delete completed feature branches.

If your plan does not support enforcement for the chosen repository visibility, agree to the same review workflow manually; do not change course-required visibility to obtain a setting.

## Verify the upload

- README renders on the repository homepage.
- Actions shows the CI workflow and a successful run.
- New issue offers Feature and Bug report templates.
- A new pull request shows the review checklist.
- No .env, node_modules, dist, .next, uploaded schedules, or actual credentials are present.

No CODEOWNERS handles are invented here. Add that file after the actual team usernames and ownership areas are agreed upon.
