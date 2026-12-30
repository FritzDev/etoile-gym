# Etoile Gym

[![CI](https://github.com/FritzDev/etoile-gym/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FritzDev/etoile-gym/actions/workflows/ci.yml)

Website and committee portal for **Etoile Gym**, an artistic gymnastics club in Calais, France.

The committee portal comes first. Its first app manages the **gala article inventory and
reservations**: coaches browse the catalogue and reserve articles for their teams, admins manage the
catalogue, accounts and loans. The public showroom comes later, in the same app. The UI is in
**French**; code, database and documentation are in English.

## Status

Under active development. Work is merged into `dev`; releases into `main` deploy to production on Vercel and Neon (`docs/DEPLOYMENT.md`). Sign-in, account management, the article catalogue
(admin and coach views, with photos), the booking window, the reservation engine, teams and their coaches, the
colour list admins keep, the basket and confirmation screens, the coach's own reservations with
cancellation and line removal, the admin handout with checkout, cancellation and return recording,
the user guide and the development seed are in place. The public showroom is still to come. GitHub issues track the work.

## Stack

| Layer           | Version                                                      |
| --------------- | ------------------------------------------------------------ |
| Runtime         | Node.js 26 (the version in `.nvmrc`)                         |
| Package manager | pnpm (the `packageManager` field of `package.json`)          |
| Framework       | Next.js 16 (App Router), React 19                            |
| Language        | TypeScript 7, strict mode                                    |
| Database        | PostgreSQL 18 (Docker Compose locally, Neon in production)   |
| ORM             | Prisma 7                                                     |
| Authentication  | Better Auth, email and password                              |
| UI              | Tailwind CSS 4, shadcn/ui                                    |
| Validation      | Zod 4                                                        |
| Tests           | Vitest, Playwright                                           |
| Lint and format | Biome 2                                                      |
| Photo storage   | S3 API: Neon Object Storage in production, SeaweedFS locally |
| Hosting         | Vercel, for a trial year                                     |

Exact versions are in `package.json` and its lockfile.

## Documentation

- [`docs/TECHNICAL_PLAN.md`](docs/TECHNICAL_PLAN.md): scope, target architecture, data model,
  stock rules, testing, security and hosting.
- [`docs/DECISIONS.md`](docs/DECISIONS.md): numbered records of the architectural choices.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): production on Vercel and Neon: setup, variable
  names, migrations, the first admin, rollback and photo storage.
- [`docs/GLOSSARY.md`](docs/GLOSSARY.md): the French ↔ English mapping. Read it before naming
  anything.
- [`docs/lessons-learned.md`](docs/lessons-learned.md): mistakes already made here and the rule each
  one gave.
- [`CLAUDE.md`](CLAUDE.md): the conventions contributors and agents follow.
- [`docs/design/costumes/`](docs/design/costumes/): the costume UX mock. Reference only.

## This repository is public

It is public so that GitHub Actions is free. Treat every commit, log, test report and issue as
readable by anyone.

- Never commit secrets, connection strings or any `.env*` file except `.env.example`, which holds
  placeholders only.
- Never commit database dumps, inventory PDFs, imported photos or import data.
- Never commit real names or emails of coaches, members or children, NAS addresses, or local paths
  that contain a username.
- Seed data, tests, docs and screenshots use invented names and `@example.com` addresses.

The full rules, including how to report a committed secret, are in
[`CLAUDE.md`](CLAUDE.md#this-repository-is-public).

## Quick start

### Requirements

- **Node.js 26**, the version in `.nvmrc` (`nvm use`, `fnm use`, or equivalent).
- **pnpm**, the version pinned in `package.json`. `corepack enable` installs it.
- **Docker** with Compose, for the local PostgreSQL and the local S3-compatible storage.
- **gitleaks 8.30.1** for the commit hook (`brew install gitleaks` on macOS).
- Playwright browsers, only for the end-to-end tests.

### From a fresh clone

```bash
git clone https://github.com/FritzDev/etoile-gym.git
cd etoile-gym

pnpm install             # also generates the Prisma client and installs the Git hooks
git hook run pre-commit  # must find the hook for real commits and run gitleaks + Biome
git -c core.hooksPath=.husky/_ hook run pre-commit  # must run this checkout's own hook
cp .env.example .env     # then choose your own local values
openssl rand -base64 32  # put the result in BETTER_AUTH_SECRET in .env

pnpm db:up               # PostgreSQL 18 on 127.0.0.1:5433
pnpm storage:up          # local S3 on 127.0.0.1:8333, then creates both buckets
pnpm db:deploy           # apply the migrations
pnpm db:seed             # optional: invented articles and coaches

pnpm exec playwright install chromium webkit  # optional: end-to-end browsers
pnpm dev                 # http://localhost:3000
```

`pnpm install` before the first commit matters: until then Git finds no hook in that checkout, and
commits skip the secret scan without any warning.

### First admin

With the dev server running, in another terminal:

```bash
pnpm admin:create
```

Answer the questions, then open the activation link it prints to set the first admin's password.
Only an admin can create other accounts: there is no public sign-up and no self-service password
reset.

## Commands

| Command                           | What it does                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm dev`                        | Development server on port 3000                                                                    |
| `pnpm build` / `pnpm start`       | Production build, and serving it                                                                   |
| `pnpm check` / `pnpm format`      | Biome: check (warnings fail) / apply safe fixes and formatting                                     |
| `pnpm typecheck`                  | Route types, then `tsc`                                                                            |
| `pnpm test`                       | Unit tests; no database needed                                                                     |
| `pnpm test:integration`           | Integration tests on a real PostgreSQL and the local storage (`TEST_DATABASE_URL`)                 |
| `pnpm test:coverage`              | Both, with the coverage thresholds; needs PostgreSQL and the local storage (CI runs this)          |
| `pnpm test:e2e`                   | Playwright: production build, `E2E_PORT`, `E2E_DATABASE_URL`; drops its schema, 3 browsers, serial |
| `pnpm measure:visit`              | Measure the cost of a catalogue visit (`docs/DEPLOYMENT.md`); same database setup as e2e           |
| `pnpm guide:screenshots`          | Retake the user guide's phone screenshots on invented data (same setup as e2e)                     |
| `pnpm guide:pdf`                  | Print the user guide to `guide-output/guide-etoile-gym.pdf` (not committed)                        |
| `pnpm db:up` / `pnpm db:down`     | Start PostgreSQL and the local S3 server / stop them; data is kept                                 |
| `pnpm storage:up`                 | Start the local S3 server on 127.0.0.1:8333 and create the development and test buckets            |
| `pnpm storage:buckets`            | Create the local buckets again without starting the server                                         |
| `pnpm db:migrate`                 | Create and apply a migration in development (`--name <name>`)                                      |
| `pnpm db:check`                   | Fail when `schema.prisma` and the committed migrations differ (CI runs it)                         |
| `pnpm db:generate`                | Regenerate the Prisma client; **run it after `db:migrate`** (Prisma 7 does not)                    |
| `pnpm db:deploy`                  | Apply committed migrations                                                                         |
| `pnpm db:seed`                    | Add invented articles and coaches to the marked local database                                     |
| `pnpm inventory:extract <pdf>...` | Turn the inventory PDFs into a data file and photos in `import/` (Mac only)                        |
| `pnpm inventory:load`             | Dry run of loading that file; `--apply` writes (`docs/DEPLOYMENT.md`)                              |
| `pnpm admin:create`               | Create the first admin and print its activation link; interactive terminal only                    |

`dev`, `build`, `start`, `typecheck` and `test:e2e` need a valid environment, so they need `.env` (or
the variables themselves).

The user guide is the page `/portal/guide`, « Guide d’utilisation » in the account menu; admins also
see its admin part. After a change to a screen it shows, run `pnpm guide:screenshots` and commit the
new images in `src/app/portal/guide/images/`, then `pnpm guide:pdf`. Before each booking window, the
club sends the PDF to the coaches: a new coach needs it to activate their account before they can
reach the portal.

The pre-commit hook scans staged changes with gitleaks, then runs Biome on exactly what will be
committed. CI (`.github/workflows/ci.yml`) scans the whole history, then runs the same checks, the
migration check, the tests with coverage, a production build and the end-to-end tests in four
Playwright shards, behind the required check `Build and end-to-end tests`.

Dependabot (`.github/dependabot.yml`) updates npm, GitHub Actions and the images in `compose.yaml`
(PostgreSQL and SeaweedFS). Images named directly in a workflow — the gitleaks digest in the secret
scan, the PostgreSQL service images and the SeaweedFS container — are not visible to Dependabot and
are bumped by hand: change the gitleaks digest together with the version noted above and in the
comment in `ci.yml`; keep the PostgreSQL and SeaweedFS pins in
`ci.yml` equal to `compose.yaml`. A unit test (`src/lib/core/container-images.test.ts`) fails when
either pin drifts.

## Working in a Git worktree

Every worktree shares one local PostgreSQL database, so the first checkout sets it up for all:

- Use the same `POSTGRES_*` values in every worktree: the shared database keeps the ones it was
  created with. When the main checkout has a `.env`, copy it instead of the example, and never print
  its values:

  ```bash
  cp "$(git rev-parse --path-format=absolute --git-common-dir)/../.env" .env
  ```

- The test databases and the migration check's shadow database are shared too, so run database tests
  and `pnpm db:check` in one worktree at a time. `pnpm test:e2e` drops and recreates the `public`
  schema of the e2e database at every run, so anything kept there is lost and two e2e runs must not
  overlap. To run two suites at once, give each worktree its own port and database: set `E2E_PORT`
  (3100 by default, never `pnpm dev`'s 3000) and point `E2E_DATABASE_URL` at a database whose name
  ends in `_e2e`, such as `etoile_gym_144_e2e`. The first run creates that database.
- The local S3 server and its development and test buckets are shared as well. Uploaded objects
  use a new random key per photo, and tests remove what they store, but keep the one-run-at-a-time
  rule.
- A worktree can arrive with `node_modules` already copied in, and `pnpm install` then skips its
  install scripts. If `.husky/_` or `src/generated/prisma` is missing, run `pnpm run prepare` and
  `pnpm run postinstall`.
- Installing the hooks does not prove that Git finds them. Before the first commit, run the plain
  `git hook run pre-commit`: it proves Git finds a hook for real commits, so if it cannot find one,
  remove the worktree's own `core.hooksPath` with `git config --worktree --unset core.hooksPath`.
  Then run `git -c core.hooksPath=.husky/_ hook run pre-commit`: it proves this checkout's own hook
  runs, not another checkout's.
