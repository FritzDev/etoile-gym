# etoile-gym

Website and committee portal for **Etoile Gym**, an artistic gymnastics club in Calais, France.
The first portal app manages the **gala costume inventory and reservations**. The public showroom
site comes later. One Next.js 16 app (App Router, TypeScript). Package manager: **pnpm** (never
npm or yarn).

## This repository is public

It is public so that GitHub Actions is free. Treat every commit, log, test report and issue as
readable by anyone.

- Never commit secrets, tokens, connection strings or `.env*` files. Only `.env.example`, with
  placeholders.
- Never commit database dumps, inventory PDFs, imported photos or import data files.
- Never commit real names or emails of coaches, members or children, NAS addresses or paths, or
  local paths that contain a username.
- Seed data, tests, docs and screenshots use invented names and `@example.com` addresses.
- Never log passwords, session or activation tokens, or connection strings.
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

None yet. The scaffolding task (T001) adds them and lists them here.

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
  buttons are not access control.
- **Stock**: follow "Stock rules" in `docs/TECHNICAL_PLAN.md`. Never read a quantity and then write
  it back. No optimistic UI for anything that changes stock.
- **Data**: Prisma for all database access, with indexes for the queries made.
- **Dates**: stored in UTC (`timestamptz`), displayed and typed in `Europe/Paris` through one helper
  module.
- **UI**: shadcn/ui and Tailwind CSS, mobile first (most coaches use a phone). Skeletons while
  loading, error boundaries, a toast for the result of every user action.
- **Tests**: a feature is done when its tests are merged with it. See "Testing" in the plan.
- **Environment variables**: a new variable goes into `.env.example`, the env validation schema and
  the hosting settings.

## Work tracking

Work is tracked in GitHub issues (one issue = one pull request, with acceptance criteria), grouped
by milestone. The initial backlog is `docs/backlog/BACKLOG.md`; once the issues exist, GitHub is the
source of truth.

Issues are run through fritz-factory. Each issue an agent can do carries one `profile:` label:
`profile:light` (small, mechanical work), `profile:standard` (normal work) or `profile:critical`
(complex or security-sensitive work). A task a human does has no profile and carries `agent:skip`.

## Current state

Documentation only: no application code yet. Nothing is installed. The GitHub issues are not
created yet.
