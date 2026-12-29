# etoile-gym

Website and committee portal for **Etoile Gym**, an artistic gymnastics club in Calais, France.
The first portal app manages the **gala article inventory and reservations**. The public showroom
site comes later. One Next.js 16 app (App Router, TypeScript). Package manager: **pnpm** (never
npm or yarn).

What the project is, its status, the stack, setup and the command table are in `README.md`. This
file holds the rules for working on it.

## This repository is public

It is public so that GitHub Actions is free. Treat every commit, log, test report and issue as
readable by anyone.

- Never commit real secrets, tokens or connection strings, or any `.env*` file. Only
  `.env.example`, with placeholders. The obviously fake values of `.env.example`, the tests and CI
  are fine.
- Never commit database dumps, inventory PDFs, imported photos or import data files.
- Never commit real names or emails of coaches, members or children, NAS addresses or paths, or
  local paths that contain a username.
- Seed data, tests, docs and screenshots use invented names and `@example.com` addresses.
- Never log passwords, session or activation tokens, or real connection strings. An error can
  carry them: log its kind with `src/lib/core/log.ts`, never the error itself. CI shows its own fake
  settings in its logs.
- If a secret is committed, say so at once: it must be rotated, because removing it from the files
  is not enough.

## Read first

- `docs/GLOSSARY.md`: French ↔ English mapping. Read it before naming anything. Never introduce a
  synonym.
- `docs/DECISIONS.md`: why things are the way they are. Read it before changing an architectural
  choice. To change one, add a new numbered entry; never rewrite an old one.
- `docs/TECHNICAL_PLAN.md`: scope and target architecture (data model, stock rules, permissions,
  testing, security, hosting). Build towards it.
- `docs/lessons-learned.md`: mistakes already made here. Add an entry when a mistake teaches a
  reusable rule.
- `docs/design/costumes/`: the UX mock. **Reference only**: never import from `docs/`, and never
  copy its stock logic. `docs/` is excluded from Biome and `tsc`.

## Setup and commands

Requirements, first setup, the command table, the first admin and the Git worktree notes are in
`README.md`. Read it before running anything. In every new clone or worktree, run `pnpm install`,
then `git hook run pre-commit` (Git must find a hook for real commits) and
`git -c core.hooksPath=.husky/_ hook run pre-commit` (this checkout's own hook must run) before the
first commit, and check that `.husky/_` and `src/generated/prisma` exist; the details are in
`README.md`.

## Conventions

- **Language**: code, identifiers, database, routes, comments and docs in English. All UI text in
  French. French strings never appear in identifiers, enum values or database values (content typed
  by users, such as costume names, is data).
- **Working language**: the app is in French, but we work together in English. Questions, plans,
  summaries, reviews, commit messages, pull requests and issues are written in English, even when
  the user writes in French.
- **Types**: strict TypeScript, no `any`.
- **Writes**: Server Actions rather than Route Handlers (except where a library needs one, such as
  authentication). Every Server Action validates input with Zod (the same schema as the client
  form) and checks the session and role on the server before anything else. `proxy.ts` and hidden
  buttons are not access control. The one exception is activation, where the single-use token is
  the permission.
- **Access**: use `src/lib/auth/session.ts` (`docs/DECISIONS.md` → 024). Every protected page calls
  `await requireAccess(role)` itself, because layouts protect nothing; actions call `checkAccess`
  or `requireAccess`. Never cache a session or a role. `src/lib/core/access-guard.test.ts` fails when
  a page or action skips this. A new portal app adds its menu entry in
  `src/lib/core/navigation.ts`.
- **Authentication**: only the endpoints listed in `src/lib/auth/auth-route.ts` reach Better Auth.
  Read `docs/DECISIONS.md` → 023 before changing its configuration or upgrading it.
- **Stock**: follow "Stock rules" in `docs/TECHNICAL_PLAN.md`. Never read a quantity and then write
  it back. No optimistic UI for anything that changes stock.
- **Data**: Prisma for all database access, with indexes for the queries made.
- **Article data**: read `docs/DECISIONS.md` → 028 before changing an article model or the seed. It
  says which rules the database enforces and which the code must. The code and the database say
  `article` (tables `ArticleModel`, `ArticleCategory`, `ArticleModelColour`, `ArticleVariant`, column
  `articleModelId`). The legacy `category` column is still in the database until the next release drops
  it: every Prisma write that returns an article (`create`, `update`, `upsert`, `delete`) has a
  `select` (`docs/DECISIONS.md` → 083). Checks and the variant label
  index are written by hand in migrations, and `prisma migrate diff` does not see them: keep their
  tests.
- **Dates**: stored in UTC (`timestamptz`), displayed and typed in `Europe/Paris` through one helper
  module, `src/lib/core/dates.ts`.
- **Accounts**: what an admin changes goes through `src/lib/accounts/accounts.ts`
  (`docs/DECISIONS.md` → 027). Any code that ends sessions, or changes how an account signs in,
  locks the user row first.
- **UI**: shadcn/ui and Tailwind CSS, mobile first (most coaches use a phone). Skeletons while
  loading, error boundaries, a toast for the result of every user action. The theme is the club's
  white and blue: use the tokens in `src/app/globals.css`, never hard-coded colours, and never the
  bright `brand` blue for small text (`docs/DECISIONS.md` → 022).
- **Tests**: a feature is done when its tests are merged with it. See "Testing" in the plan. Tests
  sit next to the code: `*.test.ts`, or `*.integration.test.ts` when they need PostgreSQL.
  End-to-end tests are in `e2e/`. There, never give an activation link to an assertion, a locator
  or `page.goto()`, whose failures are printed: use `e2e/support/links.ts`. A page that opened a
  link keeps the token in its address, so check it with `expectAddress()`, never `toHaveURL()`.
- **Layout**: business logic goes in a domain folder of `src/lib/`: `core/` (database, environment,
  log, dates, navigation, the access guard), `auth/`, `accounts/`, `catalogue/`, `seed/`.
  French UI messages live in `<domain>/messages.ts` when the server and the screens share them;
  text only one screen uses stays in its app folder. Client-only helpers stay next to their screens
  in `src/app/`. No barrel files. Server Actions live in files named `actions.ts` or
  `*.actions.ts`. Coverage measures `src/lib/` and those actions, so code placed elsewhere escapes
  the threshold (`docs/DECISIONS.md` → 031).
- **Environment variables**: a new variable goes into `.env.example`, the env validation schema and
  the hosting settings.

## Dependency updates

Dependabot (`.github/dependabot.yml`) updates npm, GitHub Actions and the images in `compose.yaml`.
It cannot read images named directly in `.github/workflows/ci.yml`: bump the gitleaks digest by hand
together with the version in `README.md` and its comment in `ci.yml`, and keep the workflow's
PostgreSQL service images and SeaweedFS digest in step with `compose.yaml`
(`src/lib/core/container-images.test.ts` fails when either drifts).

## Work tracking

Work is tracked in GitHub issues and run with fritz-factory (`docs/DECISIONS.md` → 029). The
issues were created from `docs/backlog/BACKLOG.md`, which stays as a frozen record: GitHub is the
source of truth, and the tooling that read the backlog is retired (`docs/DECISIONS.md` → 030).

- `dev` is the default branch: task pull requests target it. `main` is production and receives only
  releases, pull requests from `dev` merged with a merge commit, never squashed
  (`docs/DECISIONS.md` → 054, `docs/DEPLOYMENT.md` → Releasing). A hotfix to `main` is merged back
  into `dev` at once.
- One task = one pull request, with its acceptance criteria. Check that the tasks it depends on are
  done in the code, not only closed.
- In the pull request, say which criteria are verified and which could not be. Merging into `dev`
  closes the issue, so those are verified before the merge or moved to an open issue. A criterion
  that needs the deployment is checked after the next release: write `Part of #N` instead of
  `Closes #N`, and close the issue once it is checked.
- `profile:` picks the factory's models. `agent:skip` marks a task done outside the factory, by a
  human or in an interactive session.
- Dependabot updates run weekly against `dev` and keep exact versions and action SHAs; routine
  minor and patch bumps are grouped, the Prisma packages move together, and Better Auth updates
  carry a group that says to read `docs/DECISIONS.md` → 023 before merging
  (`docs/DECISIONS.md` → 066). Review them like any pull request: exact pins and action SHAs stay
  pinned, the Prisma packages stay together, Better Auth has read 023, and CI is green.
- The factory gives its agents every comment of an issue, and this repository is public. A task's
  issue stays locked; an issue opened later is locked before it is launched, and carries its task
  key in its title and its dependencies as GitHub "blocked by" links (`docs/DECISIONS.md` → 029).
- Launch with `--parallel 1`, one batch at a time: worktrees share the test databases and the e2e
  port unless each sets `E2E_DATABASE_URL` and `E2E_PORT` (`README.md` → Working in a Git worktree).
- The factory does not wait for an open blocker that it neither runs in the batch nor started
  before: it only warns. An open `agent:skip` blocker means the task is not launched yet.

## Current state

See the status in `README.md`. Keep it short there; do not grow a second one in this file.

@AGENTS.md
