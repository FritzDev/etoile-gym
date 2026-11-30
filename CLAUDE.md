# etoile-gym

Website and committee portal for **Etoile Gym**, an artistic gymnastics club in Calais, France.
The first portal app manages the **gala costume inventory and reservations**. The public showroom
site comes later. One Next.js 16 app (App Router, TypeScript). Package manager: **pnpm** (never
npm or yarn).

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

## Commands

Requirements: Node 26 (`.nvmrc`), pnpm (the version in `package.json`), Docker and gitleaks 8.30.1
(`brew install gitleaks`).

First setup, **in every new clone or worktree**:

```bash
pnpm install             # also generates the Prisma client and installs the Git hooks
git hook run pre-commit  # must run gitleaks and Biome: see below
cp .env.example .env     # then choose your own local values
openssl rand -base64 32  # put the result in BETTER_AUTH_SECRET in .env
pnpm db:up               # PostgreSQL 18 on 127.0.0.1:5433, shared by all worktrees
pnpm db:deploy           # apply the migrations
pnpm db:seed             # optional: invented costumes and coaches
pnpm exec playwright install chromium webkit
```

Run `pnpm install` before the first commit: until then Git finds no hook in that checkout, and
commits skip the secret scan without any warning. Installing is not enough where a worktree sets
its own `core.hooksPath`: if `git hook run pre-commit` says it cannot find the hook, run
`git config --worktree --unset core.hooksPath` (`docs/lessons-learned.md` → L3).

A new worktree can arrive with `node_modules` already copied in, and `pnpm install` then skips its
install scripts. If `.husky/_` or `src/generated/prisma` is missing, run `pnpm run prepare` and
`pnpm run postinstall`. A passing hook check does not show this: it can run another checkout's
hooks (L10).

`dev`, `build`, `start`, `typecheck` and `test:e2e` need a valid environment, so they need `.env`
(or the variables themselves). Use the same `POSTGRES_*` values in every worktree: the shared
database keeps those it was created with. So in a worktree, when the main checkout has a `.env`,
copy it instead of the example, and never print its values:

```bash
cp "$(git rev-parse --path-format=absolute --git-common-dir)/../.env" .env
```

The test databases and the migration check's shadow database are shared too, so run
database tests and `pnpm db:check` in one worktree at a time.

To open the portal locally, run `pnpm admin:create` in a terminal and open the link it prints.

| Command                       | What it does                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm dev`                    | Development server on port 3000                                                                    |
| `pnpm build` / `pnpm start`   | Production build, and serving it                                                                   |
| `pnpm check` / `pnpm format`  | Biome: check (warnings fail) / apply safe fixes and formatting                                     |
| `pnpm typecheck`              | Route types, then `tsc`                                                                            |
| `pnpm test`                   | Unit tests; no database needed                                                                     |
| `pnpm test:integration`       | Integration tests on a real PostgreSQL (`TEST_DATABASE_URL`)                                       |
| `pnpm test:coverage`          | Both, with the coverage thresholds; needs PostgreSQL (CI runs this)                                |
| `pnpm test:e2e`               | Playwright: production build, port 3100, `E2E_DATABASE_URL`; 3 browsers, serial                    |
| `pnpm db:up` / `pnpm db:down` | Start PostgreSQL and mark it as the local one / stop it; data is kept                              |
| `pnpm db:migrate`             | Create and apply a migration in development (`--name <name>`)                                      |
| `pnpm db:check`               | Fail when `schema.prisma` and the committed migrations differ (CI runs it; one worktree at a time) |
| `pnpm db:generate`            | Regenerate the Prisma client; **run it after `db:migrate`** (Prisma 7 does not)                    |
| `pnpm db:deploy`              | Apply committed migrations                                                                         |
| `pnpm db:seed`                | Add invented costumes and coaches to the marked local database                                     |
| `pnpm admin:create`           | Create the first admin and print its activation link; interactive terminal only                    |

The pre-commit hook scans the staged changes with gitleaks, then runs Biome on exactly what will be
committed. CI (`.github/workflows/ci.yml`) scans the whole history, then runs the same checks.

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
- **Costume data**: read `docs/DECISIONS.md` → 028 before changing a costume model or the seed. It
  says which rules the database enforces and which the code must. Checks and the variant label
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
  log, dates, utils, navigation, the access guard), `auth/`, `accounts/`, `catalogue/`, `seed/`.
  French UI messages live in `<domain>/messages.ts` when the server and the screens share them;
  text only one screen uses stays in its app folder. Client-only helpers stay next to their screens
  in `src/app/`. No barrel files. Server Actions live in files named `actions.ts` or
  `*.actions.ts`. Coverage measures `src/lib/` and those actions, so code placed elsewhere escapes
  the threshold (`docs/DECISIONS.md` → 031).
- **Environment variables**: a new variable goes into `.env.example`, the env validation schema and
  the hosting settings.

## Work tracking

Work is tracked in GitHub issues and run with fritz-factory (`docs/DECISIONS.md` → 029). The
issues were created from `docs/backlog/BACKLOG.md`, which stays as a frozen record: GitHub is the
source of truth, and the tooling that read the backlog is retired (`docs/DECISIONS.md` → 030).

- One task = one pull request, with its acceptance criteria. Check that the tasks it depends on are
  done in the code, not only closed.
- In the pull request, say which criteria are verified and which could not be. Merging closes the
  issue, so those are verified before the merge or moved to an open issue.
- `profile:` picks the factory's models. `agent:skip` marks a task done outside the factory, by a
  human or in an interactive session.
- The factory gives its agents every comment of an issue, and this repository is public. A task's
  issue stays locked; an issue opened later is locked before it is launched, and carries its task
  key in its title and its dependencies as GitHub "blocked by" links (`docs/DECISIONS.md` → 029).
- Launch with `--parallel 1`, one batch at a time: worktrees share the test databases and port 3100.
- The factory does not wait for an open blocker that it neither runs in the batch nor started
  before: it only warns. An open `agent:skip` blocker means the task is not launched yet.

## Current state

The scaffolding (T001), sign-in (T002) and account management (T003) are in place: accounts with
the `ADMIN` and `COACH` roles, activation and reset links, `pnpm admin:create`, the sign-in and
activation screens, and the portal shell with its menu. Under `/portal/manage/accounts`, admins add,
edit, deactivate and reactivate accounts and create their links. The costume data model and the
development seed (T005) are in place: costume models, variants, the booking window, reservations and
their lines. Managing the catalogue (T006) is in place too: under `/portal/manage/catalogue`, admins
add and edit costume models and their variants, change stock totals, and archive and restore both.
Coaches browse it (T009) under `/portal/catalogue`: photos (placeholders until T007), filters by
category, size and availability, a search that ignores case and accents, sold-out marks, and a
detail page with each size's available and total quantity. No reservation engine uses the catalogue
yet. The issues show which of their criteria are verified. Nothing is deployed.

@AGENTS.md
