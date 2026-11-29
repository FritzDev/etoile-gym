# Decisions

Short records of the choices that shape this project. Each one says what was decided and why, so
that nobody "fixes" a deliberate choice. To change a decision, add a new entry that supersedes the
old one instead of editing it.

Format: **Decision**, **Why**, **Consequences**. Status is Accepted unless stated otherwise.

---

## 001 — Committee portal first, costume app first

- **Decision**: build the committee portal before the public showroom. Its first app is gala costume inventory and reservation.
- **Why**: the costume problem is concrete and tied to the gala; the showroom can wait.
- **Consequences**: no public pages for now. Other portal apps are not designed yet.

## 002 — One Next.js 16 app

- **Decision**: one Next.js 16 (App Router, TypeScript) app, with Prisma, shadcn/ui, Tailwind CSS, Biome and pnpm. The showroom will join the same app later.
- **Why**: one developer maintains it.
- **Consequences**: `proxy.ts` may redirect visitors who are not signed in, but every page and Server Action still checks the session and role itself.

## 003 — Better Auth instead of NextAuth.js

- **Decision**: authentication uses Better Auth with its Prisma adapter.
- **Why**: NextAuth.js was the first choice, but Auth.js joined Better Auth and recommends it for new projects.
- **Consequences**: check Better Auth's current documentation before relying on a feature, including how to set a password from our own activation link.

## 004 — Admin whitelist, activation links, no email service

- **Decision**: sign-in is email and password. Only an admin creates accounts. A single-use, expiring link, sent by the admin through any channel, lets the coach set the password; resets work the same way.
- **Why**: an email list alone would let anyone who knows an address claim the account. Sending email would need another service and usually a domain.
- **Consequences**: no public sign-up and no self-service "forgot password": a coach asks an admin. Whoever holds an unused link can use it, so links expire and can be replaced.

## 005 — Reservations are baskets

- **Decision**: a coach collects several models in a basket and confirms them together, for one team or show. Nothing is held before confirmation.
- **Why**: a team usually needs several items.
- **Consequences**: stock can run out while a basket is being filled. The mock, which books one model at a time, is not followed here.

## 006 — Confirmation books what is available

- **Decision**: at confirmation, lines with enough stock are booked. A short line is not booked at all and stays in the basket, showing what is left. This replaces the original brief, where the whole reservation failed.
- **Why**: in a first come, first served rush, losing every line because of one is worse than a set to complete.
- **Consequences**: a team may get an incomplete set, so the result must show clearly what was and was not booked.

## 007 — Stored stock counter, conditional updates

- **Decision**: each variant stores `totalQty` and `availableQty`. Stock changes are conditional, relative updates in transactions, backed by a database check.
- **Why**: double booking is the main problem to solve; the database must make it impossible.
- **Consequences**: the rules in "Stock rules" of the technical plan apply to every operation, and concurrency tests run on a real PostgreSQL.

## 008 — No optimistic UI for stock

- **Decision**: screens that change stock wait for the server's answer.
- **Why**: showing a booking that then fails would mislead coaches during the rush.
- **Consequences**: these actions need clear loading states and protection against double taps.

## 009 — Roles, window and team kept simple

- **Decision**: two roles, `ADMIN` and `COACH` (admins can book). The team or show is free text. There is one booking window and no season entity.
- **Why**: about 30 coaches, 1 or 2 admins, one gala a year.
- **Consequences**: team names may be written in several ways. Per-season history or finer roles would need a new decision.

## 010 — Loans

- **Decision**: until checkout, a coach can cancel a reservation or remove a line, even after booking closes. Checkout and return apply to a whole reservation, and one return closes it. What does not come back, missing or damaged, leaves the stock.
- **Why**: matches the handover of costumes and keeps the admin's screens short.
- **Consequences**: a late or repaired item is added back by adjusting stock.

## 011 — Paris time

- **Decision**: dates stored in UTC; displayed and typed in `Europe/Paris` through one helper module.
- **Why**: booking opens at a precise local time, and daylight saving changes must not move it.
- **Consequences**: tests cover the March and October changes.

## 012 — Archive instead of delete

- **Decision**: models and variants with history are archived; accounts are deactivated.
- **Why**: past loans must stay readable.
- **Consequences**: archived items are hidden from the catalogue and cannot be booked.

## 013 — Vercel and Neon, at no cost

- **Decision**: host on Vercel Hobby with a Neon free database.
- **Why**: zero budget, and the least work for one developer on Next.js. Cloudflare was considered: it needs an adapter and has tighter runtime limits.
- **Consequences**: the Hobby plan is for non-commercial personal use, and whether a club qualifies is not settled. Keep hosting-specific code small.

## 014 — Photos in object storage

- **Decision**: photos go to Vercel Blob behind a small storage interface, with local files in development. They are resized before storage.
- **Why**: admins upload photos at run time, and the database's free storage and transfer are small.
- **Consequences**: backups must copy the photos as well as the database. Check the free limits and the privacy of the photos before the upload task.

## 015 — Import the inventory from the PDFs

- **Decision**: a script turns the club's PDFs into a data file and photos, which are reviewed and then loaded.
- **Why**: about 60 models are tedious and error-prone to type in.
- **Consequences**: the script is committed; the PDFs, photos and data file are not.

## 016 — Tests follow the risk

- **Decision**: 80% coverage on business logic and Server Actions, concurrency tests on a real PostgreSQL, end-to-end tests on key journeys, all in CI. This replaces the earlier rule of 80% global coverage and an end-to-end test for every feature.
- **Why**: one developer maintains the app; effort goes to stock and access.
- **Consequences**: a feature is still done only when its tests are merged with it.

## 017 — Public repository

- **Decision**: the repository is public for now.
- **Why**: GitHub Actions is then free.
- **Consequences**: no secrets, sensitive data or real personal data in commits, logs, reports or issues. Making the repository private later does not take back what was published.

## 018 — Backlog in the repository, tracking in GitHub

- **Decision**: `docs/backlog/BACKLOG.md` is the source of the first GitHub issues, which fritz-factory runs. Once they exist, GitHub is the source of truth. This replaces `prd.json` and `progress.md`.
- **Why**: fritz-factory reads GitHub issues.
- **Consequences**: after the issues are created, changes to tasks are made in GitHub.

## 019 — Work from the backlog file for now

- **Decision**: supersedes 018. Tasks are tracked in `docs/backlog/BACKLOG.md` and built in Claude Code, one task per pull request, without GitHub issues or fritz-factory for now.
- **Why**: the project is being built directly in Claude Code at this stage.
- **Consequences**: the backlog is the source of truth, and a criterion is ticked only once verified. The `profile:` labels have no effect. Going back to GitHub issues needs a new decision.

## 020 — Toolchain versions

- **Decision**: exact versions, upgraded on purpose. Node 26, pnpm 12, TypeScript 7, Prisma 7 and PostgreSQL 18.
- **Why**: they were the latest stable releases in November 2026, and Node 26 is the active LTS. Prisma 8 was still a release candidate, although npm installed it by default, and its command line drops `generate` and `migrate dev`. PostgreSQL 18 is Neon's default for new projects, and Neon cannot change a project's major version.
- **Consequences**: never install Prisma without a version: use `prisma@7`. Prisma 7.10.1 accepts Node 26 in its `engines` field and passed our database tests, but its install script warns that it only knows Node 20, 22 and 24. TypeScript 7 has no JavaScript compiler API: Next.js runs `tsc` instead, and a tool that imports `typescript` may not work. The Neon project must use PostgreSQL 18.

## 021 — Keep the Cache Components defaults of Next.js

- **Decision**: keep `cacheComponents` and `partialPrefetching`, which `create-next-app` 16.4 turns on.
- **Why**: they are the framework's defaults for new projects, and nothing is cached unless the code asks for it.
- **Consequences**: data read at request time, such as the session or stock, must be inside a Suspense boundary, which goes with the loading skeletons the UI already requires. Never cache stock.

## 022 — The club's colours: white and blue

- **Decision**: the theme uses the colours of the club's logo instead of the purple of the UX mock: a white background, navy `#032038` for text and primary buttons, the bright blue `#0497dd` for accents, and pale blue tints for secondary surfaces.
- **Why**: the portal should look like the club's. The bright blue has a contrast of only 3.2:1 with white: enough for accents, focus outlines and large text, but below the 4.5:1 that WCAG AA asks for small text.
- **Consequences**: use the theme tokens in `src/app/globals.css`, never hard-coded colours. Never use `brand` (the bright blue) for small text, or behind small white text. The mock's colours are not followed. The pale tints and the grey-blue secondary text are derived colours, not taken from the logo. This decision covers colours only: the logo image is not in the repository.
