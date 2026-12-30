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

---

## 023 — How Better Auth is set up

- **Decision**: with email and password (decision 003):
  - Only `POST /api/auth/sign-in/email` and `POST /api/auth/sign-out` reach the library. Every other endpoint answers 404, and sign-up is also disabled in the library. Its admin plugin is not used: the role and the deactivation date are two fields that no request can set.
  - The browser calls the sign-in endpoint itself, not a Server Action.
  - Passwords have 10 to 128 characters, with no other rule. The activation action hashes them with Better Auth's hasher and writes the `credential` account.
  - A session lasts 60 days from sign-in, without renewal. There is no cookie cache. A session is never opened for a deactivated account.
  - Sign-in is limited to 10 attempts per client address, counted in the database. The count restarts 60 seconds after the last accepted attempt. Successful sign-ins count too. There is no limit per account.
  - Sessions do not keep the IP address or the browser name.
  - `BETTER_AUTH_URL` must use `https://` except on localhost, which makes the cookie `Secure`.
  - Origin checks are forced on, unexpected errors are thrown to our own code, and our logger drops everything but a cleaned first line of each message.
- **Why**: the library defines many endpoints that the app does not need, and an upgrade can add more. Its rate limit counts HTTP requests only, so calls made from server code escape it. Rendering a page can renew a session in the database but not its cookie, so renewal would make them disagree. Coaches may share the gym's Wi-Fi, so the default of 3 attempts in 10 seconds is too low, and a limit per account would let anyone lock a coach out. By default, the library skips origin checks when `NODE_ENV` is `test` or any `TEST` variable is set, and its router prints whole error objects, which can hold query values.
- **Consequences**: even people who use the app daily sign in again every 60 days. Someone who changes address between attempts can keep guessing one password. The limit trusts the `x-forwarded-for` header, so the host must overwrite what a client sends: confirm it for Vercel before going live (T004). The rate-limit counters hold IP addresses; old ones are removed during later sign-in activity, not on a schedule. The version is 1.7.28, the newest that was older than pnpm's minimum release age of one day.

## 024 — One access check, never cached

- **Decision**: `src/lib/session.ts` is the only place that checks the session, that the account is active, and the role. Every protected page calls `requireAccess()` itself, and every Server Action will call `checkAccess()` or `requireAccess()`. The one exception is activation, where the single-use token is the permission. What the check returns is never cached across requests: no `use cache`, no `use cache: private`, no `staleTimes`, no cookie cache. There is no `proxy.ts`. A coach who opens an admin page gets « Page introuvable ». Signing in, signing out and activating reload the whole page.
- **Why**: a deactivated or demoted account must lose access on its next request, and one person's page must never be served to another. The Next.js guide for Cache Components suggests `use cache: private`, which keeps the user in the browser for minutes. Layouts are not rendered again on each navigation, so they cannot protect pages. A proxy that only sees that a cookie exists would loop when the session is stale. With Cache Components, Next.js keeps earlier pages and their form fields in the browser, which matters on a shared phone.
- **Consequences**: a visitor to a protected page receives a 200 response with a loading screen, then a redirect, with no protected content in it. After a role change, an open screen can show the old menu until it is reloaded. A test fails when a page or a Server Action skips the check; a new public page must be listed in that test.

## 025 — Activation links and the first admin

- **Decision**: a token is 32 random bytes in the URL fragment of `/activate`, stored as a SHA-256 hash. It is consumed by one conditional update when the form is sent, which also ends the user's sessions. A new link deletes the user's unused ones. Every link that cannot be used gets the same message, shown only after the form is sent. After activation, the coach signs in. `pnpm admin:create` creates the first admin; once an admin exists, it only gives a new link to an existing active admin. It refuses to run in CI or when its input or output is not an interactive terminal, shows the app and database it will change, and asks for a typed confirmation.
- **Why**: the link is the only copy of the token, so it goes to the person at the keyboard and not into a log. Chat apps open links to build previews. Reissuing recovers a lost link, or the password of the only admin.
- **Consequences**: a coach types a password before learning that a link no longer works. Whoever can run the command with a database's connection string can take over an admin account of that database. A terminal that records its own output would record the link.

## 026 — The club's logo is in the repository

- **Decision**: supersedes the sentence of 022 saying that the logo image is not in the repository. The club agreed to publish it. `src/assets/club-logo.svg` is the file as supplied, with only a `<title>` added, and it is shown in the portal header next to the club's name.
- **Why**: the portal should look like the club's.
- **Consequences**: the repository is public, so the logo is too. Its lettering cannot be read at header size, so the name stays written beside it. The file has its own white background and weighs about 265 KB, 100 KB compressed.

## 027 — Managing accounts, and checking a sign-in twice

- **Decision**:
  - Every change an admin makes to an account in the app goes through `src/lib/accounts.ts` (activation and `pnpm admin:create` keep their own code): one transaction that takes one advisory lock for all account changes, so they run one at a time, checks again that the acting admin still is an active admin, and locks the account it changes.
  - An **active admin** has the admin role, is not deactivated and has a password. The last one cannot be demoted or deactivated. Admins may demote or deactivate themselves while another stays.
  - A new email or role ends the account's sessions and unused links, and keeps the password. A new name ends nothing. A new link cancels the earlier ones; the password and sessions stay until it is used.
  - Deactivating removes the sessions, the unused links and the password. A reactivated account therefore waits for a new activation link.
  - When someone stops being an active admin, deactivated or demoted, even by themselves, every unused link of every account is cancelled. The screens say so before, and again afterwards to an admin who stays signed in.
  - An edit form sends the time the account was last changed, and is refused when it is out of date.
  - After Better Auth saves the session of a sign-in, a hook reads the account again under a shared row lock: it must be active, with the same email, and the typed password must match the current hash. Otherwise the session is deleted and the answer is the one for a wrong password.
  - A new link is only held in the page's memory. It is dropped when the screen is left, when it arrives after that, and when the browser keeps the page for its Back button. It is not dropped when the admin switches to another app.
- **Why**: without one lock, two admins can demote each other at the same moment and leave none. An invited admin cannot sign in, so cannot count as the admin who remains. A link made for a coach would otherwise open an admin account after a promotion. An admin sees the links they create, including reset links for other admins, and could keep one to take such an account over after being removed. Who made a link is not recorded, and a link can be passed on, so all of them are cancelled. Better Auth 1.7.28 checks the password and then saves the session without reading the account again: a reset or a deactivation landing in between left a session that kept access, or that worked again after a reactivation. With Cache Components, Next.js keeps earlier pages and their state in the browser.
- **Consequences**: a successful sign-in checks the password hash twice. Code that ends sessions, or changes how an account signs in, must lock the user row first (`lockUser`), so the sign-in check waits for it. Cancelling a link needs no such lock: using one is a conditional update. Account changes do not scale to many admins at once, which 1 or 2 do not need. After removing an admin, create again the links that are still needed. This does not undo what that person did before: the accounts they created, and the passwords set through links they used, remain. After a hostile removal, check the list for accounts that should not exist, and reset the passwords in doubt. End-to-end tests run one at a time, because they share a database and removing an admin cancels the links of all of it. A copied link stays in the phone's clipboard. Failure messages reach public CI logs, so end-to-end tests give a new link to no assertion, locator or `page.goto()`: they use `e2e/support/links.ts`. Playwright's local reports still hold such links, and CI must not upload them.

## 028 — What the database enforces for costumes, and the development seed

- **Decision**:
  - The database enforces the following rules, each within one row or one unique index. Available stock stays between 0 and total. A line quantity is above 0, and a returned quantity is empty or from 0 to the line quantity. A removed line has no returned quantity. Each reservation status has its own dates and admins. There is at most one booking window row, which closes after it opens. A variant label is unique per model ignoring case (accents count), and has one spelling: NFC, single spaces, none at the ends, no-break spaces counted as spaces. Costume and team names are not blank. A submission id is unique per coach. A confirmation result is a JSON object. The database does not check the order of the dates, or limit the sort order.
  - Prisma cannot declare check constraints or expression indexes: the migration adds them by hand. `prisma migrate diff` reports no difference when one is missing, so `src/lib/costume-schema.integration.test.ts` tries to break each rule. There are no triggers.
  - Code enforces what compares two tables, or an old and a new value. That stock matches the open reservation lines: T006, T011, T013 and T015. That a status changes only along the life cycle, by an update that names the expected status: T013 to T015. That returned quantities are set only at a return, on every line not removed: T015. That lines are removed only while `RESERVED`, and removing the last one cancels: T013. That a reservation has a line, and that nothing archived can be booked: T011.
  - Every foreign key of the costume tables restricts deletes. Models and variants are archived. A variant is unavailable when it or its model is archived, and archiving a model leaves its variants as they are. An archived variant keeps its label: restore it rather than add a twin.
  - A reservation records the admin who checked it out and the admin who recorded the return, not who cancelled it. Costume names are not unique: T008 chooses how an import recognises a costume it already added.
  - `pnpm db:seed` only inserts, with fixed ids, so a second run changes nothing. It adds the mock's 15 costumes and three coaches: no admin, password, link, reservation or booking window. It refuses when `NODE_ENV` is `production` or a Vercel or CI variable is set; when the address is not exactly this computer, or has a query string or fragment; and when the database does not carry the comment that `pnpm db:up` sets through `docker compose exec`. It connects using only the parts it checked, and refuses whenever it cannot tell.
- **Why**: no mistake in the app can then take a variant's available stock below zero. Triggers would be invisible to Prisma, would add locking, and would fix the order in which later tasks write. A host name proves little: the driver connects to the host in `?host=`, not the one `URL` reads, and a tunnel to a real database also looks like localhost. A seeded admin would stop `pnpm admin:create` from creating the first real one.
- **Consequences**: the database cannot tell that a line was added without taking stock, so each task that changes stock needs concurrency tests. A new reservation status is refused until a migration adds it to the status check. A migration that recreates a checked column must restore its checks. Zero-width characters and look-alike letters pass the name and label checks, so two sizes can look the same and a name can look empty: T006 and T008 remove invisible characters before they write. For T011: the unique submission id is only the last barrier. Two identical calls must wait for each other before they touch stock, for example on an advisory lock on the coach and the submission id; otherwise the second can find the stock taken by the first and answer that everything is short. Its filter on the model's archive date does not lock the model row: on PostgreSQL 18, an update that waited for another still booked a model archived during the wait, and locking the model row first (`FOR SHARE`) made the archive wait. The booking window row needs the same care. A line and its reservation can still be deleted directly, which removing test data needs. The seed brings back a seed row that was deleted. It cannot stop someone who puts the comment on a real database by hand.

## 029 — GitHub issues, run with fritz-factory

- **Decision**: supersedes 019. The remaining tasks become GitHub issues, run with fritz-factory.
  - `pnpm issues:create` creates them from `docs/backlog/BACKLOG.md`. A task whose criteria are all ticked gets no issue. Each issue has its task's key in its title, its dependencies as GitHub "blocked by" links, and a locked conversation.
  - Once the issues exist, GitHub is the source of truth, and the backlog is no longer edited.
  - `agent:skip` marks a task done outside fritz-factory: by a human, or in an interactive session. T004 and T008 are now two of them.
  - The only unverified criterion of T003, sharing a link from a real phone, moves to H5.
  - The repository has no `.fritz-factory.yml`: the factory's defaults suit it, and the project's other settings are kept in the factory.
- **Why**: the foundation is in place and the remaining tasks are written down. fritz-factory reads dependencies from GitHub's links only, not from text. It gives its agents every comment of an issue as part of the task, and anyone with a GitHub account can comment on an unlocked issue of a public repository. T004 can only be verified on production. T008 needs the PDFs, which a worktree does not contain and whose photos may show people, and a human review.
- **Consequences**:
  - Never unlock a task's issue. An issue opened later, by hand or by the factory as a follow-up, is not locked: lock it, and read its comments, before it is launched.
  - fritz-factory makes a task wait only for a blocker that runs in the same batch, or that it started before. For any other open blocker it only warns, then runs the task. Launch a task only when each of its blockers is closed or is one of those. An `agent:skip` blocker must be closed.
  - Run one issue at a time (`--parallel 1`), and no two batches at once: worktrees share the test databases and the end-to-end port.
  - Merging a pull request closes its issue. Its description says which criteria could not be verified: verify them before merging, or move them to an open issue.

## 030 — The backlog tooling is retired

- **Decision**: supersedes the `pnpm issues:create` part of 029. The command, `scripts/create-issues.ts`, `src/lib/backlog.ts`, `src/lib/backlog-issues.ts` and their tests are removed. `docs/backlog/BACKLOG.md` stays as a frozen record that no code reads: GitHub issues are the source of truth.
- **Why**: every issue the tool creates now exists, so it has no further use. It is repository tooling, not app code, but it sat in `src/lib/` and counted towards the app's coverage; moving it would keep a tool nobody runs and give it its own test setup.
- **Consequences**: a new milestone's tasks are written as GitHub issues, not in the backlog file. The backlog file is history: do not edit it. If creating issues from a file is wanted again, it comes back as a new decision and lives outside `src/lib/`. The tool that locked a task's conversation and added its "blocked by" links is gone with it, so an issue created by hand follows 029: it carries its task key in its title, its dependencies are GitHub "blocked by" links, and it is locked before it is launched.

## 031 — `src/lib/` is grouped by domain

- **Decision**: `src/lib/` has no file at its root. Its folders are the app's domains:
  - `core/`: database, environment, log, dates, utils, the portal menu (`navigation.ts`) and the guard that checks pages and actions (`access-guard.test.ts`).
  - `auth/`: Better Auth, its client, routes, schemas and messages, sign-in checks, activation links, and `session.ts`, the one access check.
  - `accounts/`: account changes, their schemas and messages, `admin-cli.ts` and `first-admin.ts`.
  - `catalogue/`: costume models and variants, browsing, schemas, labels, text, messages and the guards of their database rules.
  - `seed/`: the development seed and its data.
- Tests sit next to the file they test, inside the same domain.
- French UI messages live in `src/lib/<domain>/messages.ts` when the server and the screens share them, as accounts, auth and the catalogue do. Text that only one screen shows stays in that screen's app folder. Client-only helpers, such as `src/app/portal/manage/catalogue/run-action.ts` and `src/app/portal/manage/accounts/use-new-link.ts`, stay next to the screens they serve.
- A new domain is a new folder, never a new file at the root of `src/lib/`. No barrel file (`index.ts`) re-exports a folder: it defeats tree shaking and blurs the server/client boundary.
- **Why**: about 90 flat files mixed authentication, accounts, the catalogue, the seed and core helpers. Messages and client helpers already sat in different places per feature, and every new portal app (reservations, returns, backup) would add more files to the same folder. Domain folders make the measured business logic obvious, and give each concern one place.
- **Consequences**: `vitest.config.ts` still measures `src/lib/**` and the Server Action files, so every moved file is still measured at the same per-file thresholds. Entries 024, 027 and 028 keep the paths they used when written: read `src/lib/session.ts` as `src/lib/auth/session.ts`, `src/lib/accounts.ts` as `src/lib/accounts/accounts.ts`, `src/lib/auth-route.ts` as `src/lib/auth/auth-route.ts`, `src/lib/log.ts` as `src/lib/core/log.ts`, and `src/lib/costume-schema.integration.test.ts` as `src/lib/catalogue/costume-schema.integration.test.ts`. Files loaded by `node` (`seed/seed.ts`, `accounts/admin-cli.ts` and their imports) keep relative imports with their extension, because the scripts do not read the `@/` alias.

## 032 — Photos in Neon Object Storage, for a trial year

- **Decision**: supersedes the choices of Vercel Blob and of local files in development in 014, and adds to 013.
  - Vercel and Neon host a one-year trial. A later production setup gets its own decision.
  - In production, photos go to a private Neon Object Storage bucket through the S3 API, behind the storage interface of 014. The code only uploads, reads and deletes.
  - Development and CI run an S3-compatible server in a container, so the same storage code runs everywhere, with different settings. There is no local-file storage. Development and tests use separate buckets.
  - The server makes and stores two sizes of each photo: a thumbnail (about 30 KB) and a full photo (at most 200 KB).
  - The app serves them from its own route, after checking access. No signed storage link reaches the browser: each one is unique, so a browser cannot reuse its cached copy.
  - Each upload gets a new key, so a photo is sent with `Cache-Control: private, max-age=31536000, immutable`. Errors are not cached.
  - Lists show thumbnails, loaded lazily. Photos do not go through the Next.js image optimizer, which does not forward the sign-in cookie (`image.md` in the installed Next.js docs).
  - No stored photo shows a person. One that does is cropped, retaken or left out.
  - The storage settings are not named after Neon, so another S3 provider needs only new values.
- **Why**:
  - If the club approves the app after the trial, production will most likely be a VPS with the app and the database, and S3 storage for the files. Code written for the S3 API during the trial carries over. This does not choose that later provider.
  - With local files, the S3 code would first run once deployed. A local S3 server needs no external account, and development already needs Docker.
  - Photos and the database share Neon's transfer, so thumbnails and caching are required. Estimate for a busy month, from assumed figures, not measurements: 30 coaches make 600 visits; there are 60 photos; a visit loads every list photo, opens 10 full ones and views 20 pages of 100 KB of database data; backups take up to 0.5 GB. With full photos in the lists and no caching, that is about 8.9 GB; with thumbnails and no caching, 4.0 GB; with both, when each coach downloads each photo once, 2.1 GB.
  - Neon describes a deletion as a "soft delete", and the documentation read states no delay for erasing the file. Its legal terms were not read.
- **Consequences**:
  - Neon's free limits, checked on 2026-12-01: 5 GB of object storage, and 5 GB of transfer a month shared by the database and the storage. Using up the transfer suspends the database. What happens above 5 GB of stored files is not documented.
  - Compare Neon's transfer figure with the estimate after the first busy week. Redo the estimate before a public showroom serves photos.
  - In Europe, Neon offers object storage in Frankfurt only, and a project's region cannot change. The app's functions run in Frankfurt too.
  - A storage credential cannot be limited to one bucket, and also works on the child branches of its branch. Previews never get production credentials. The NAS gets a read-only one.
  - Restoring the database to an earlier time does not restore photos, so backups copy both.
  - A browser keeps cached photos after sign-out. This is acceptable because they show no one.
  - Neon may still hold a deleted file. Neon Object Storage has been generally available only since September 2026.
  - The local server can behave differently from Neon, for example with credentials, headers or deletion. Adding, replacing and removing a photo are also checked on the deployment.
  - The larger Server Action body limit is app-wide: every action, including public sign-in and activation, now buffers up to 4 MiB before its own checks, up from 1 MiB. The photo upload itself is refused above 3.75 MiB, so its French message is reachable instead of the framework's generic failure.

## 033 — Colours are a fixed list on the variant

- **Decision**:
  - A variant has zero, one or several colours from a fixed list of 17: `BLACK`, `WHITE`, `GREY`, `SILVER`, `GOLD`, `BEIGE`, `BROWN`, `RED`, `PINK`, `ORANGE`, `YELLOW`, `GREEN`, `KHAKI`, `BLUE`, `NAVY`, `PURPLE`, `MULTICOLOUR`. The code and the database keep the English value; the screens show the French label, and the list's order is the filter's order.
  - Colours are rows of `VariantColor`, keyed by (`variantId`, `color`), not values in the label and not a column of `CostumeModel`.
  - A variant of type `COLOR` needs at least one colour. For every other type, colours are optional.
  - The catalogue has a « Couleur » filter. It offers only the colours of the active variants, in the list's order; a value in the address that is unknown or that no active variant has is ignored. With a size and a colour selected, one variant must match both, and the availability and the quantity text are those of the matching variants. The « Taille » filter leaves out variants of type `COLOR`: their labels do not change anywhere else.
- **Why**: the « Taille » filter mixed sizes and colours, and a colour that only appeared in a costume's name (« Tutus rouges ») could not be found. The fixed list makes colours comparable and reviewable before the import (T008), and several colours per variant are needed because a costume can combine two. A colour belongs to the thing stock is counted on: a model may exist in several colours, and each variant is what a coach books. Storing the colours beside the variant rather than in its label keeps the label's one-spelling, unique-per-model rule and allows a size and a colour to be combined without splitting the label.
- **What the database enforces**: the `Color` type refuses a value outside the list, and the primary key (`variantId`, `color`) refuses a duplicate colour on one variant. An unknown variant is refused too. `VariantColor` is the one costume foreign key that cascades: a colour describes its variant, not a record of the past, so removing a variant that has no history removes its colours with it, while every other costume foreign key still restricts deletes. The database cannot make a `COLOR` variant have a colour, because that compares a row with another table: the shared Zod schema, used by the form and the Server Action, refuses it, and the Server Action validates before it writes. The seed adds colour rows only to a seeded variant that has none, and leaves any existing colour row alone.
- **Consequences**: adding a colour is an enum migration (`ALTER TYPE ... ADD VALUE`), and its French label is added to `src/lib/catalogue/colors.ts`. Shades are not grouped: « Bleu » does not match « Bleu marine ». The colour filter chooses one colour, not several. A label that combines a size and a colour stays one variant with one label, and stays in the « Taille » filter. Running `pnpm db:seed` again on a local database seeded before this change adds the colour rows of the seeded variants that have none, because the seed changes no row that is there; a variant that already has colours, even changed ones, is left as it is, and the seed cannot attach colours to a variant that was re-created with another id. Unit, integration and end-to-end tests keep the list, the uniqueness, the requirement on `COLOR` variants and the filter's combination.

## 034 — Teams are a list, many-to-many with coaches, and a snapshot on the reservation

- **Decision**: supersedes the free-text team or show of 009. Nothing is deployed yet, so existing data is not migrated: the seed and local databases are reset.
  - A team (« Équipe ») is a row of `Team`: a name, a deactivation date, and coaches. A coach has zero, one or several teams; a team has zero, one or several coaches. The many-to-many is Prisma's implicit relation (`_CoachTeams`).
  - Admins keep the list from `/portal/manage/teams`: create, rename, deactivate and reactivate. A team is never deleted while a reservation points to it. A new name is normalized like a costume name (NFC, one space, none at the ends), is never blank, holds at most 100 characters, and is unique ignoring case and accents.
  - The database enforces the name rules: a check constraint for the spelling, the length and the blank case, and a unique index on the unaccented lowercase name. `unaccent` is only STABLE, so the migration adds an IMMUTABLE SQL wrapper, `team_name_key`, for the index.
  - The account forms carry the teams of a coach only. The server validates the chosen ids against existing active teams, refuses duplicates and a team on an admin, and saves them in the same transaction as the account, with decision 027's lock and `version` check. Promoting a coach to admin clears their teams. The account list and detail show them.
  - The basket stores a team id, never a name. It offers only the coach's own active teams; with one team that team is preselected, and a coach with no team cannot confirm and is told to ask an admin. If the stored team is no longer offered, the lines stay and the coach must pick another one.
  - `confirmBasket` takes a team id. Inside the booking transaction, after the submission id's replay check, it reads the team with `FOR SHARE`, requiring that it is active and belongs to the coach. An unknown, inactive or foreign team answers `team-unavailable`, with nothing booked and no stock changed. A concurrent deactivation waits for a confirmation in flight.
  - A reservation stores `teamId` and the team's name at booking time in `teamName`. The admin and coach reservation screens and the losses list read that snapshot.
  - The seed creates three teams for the example coaches: one coach has two, and one team is shared by two coaches.
- **Why**: free text produced several spellings of one team and let a coach book for a team that was not theirs. A list owned by admins makes the choice exact and reviewable. Many-to-many is what the club does: a team has several coaches, and a coach follows several teams. A snapshot keeps history readable after a rename, which a foreign key alone cannot do. Deactivation rather than deletion keeps reservations and their lines valid.
- **Consequences**: an admin account has no team, so an admin cannot confirm a basket: the "admins can book" sentence of 009 no longer holds. Booking on behalf of a team would need a new decision. Removing a team from a coach or deactivating it changes no reservation. A local database created before this change must be reset: `docker compose down -v`, `pnpm db:up`, `pnpm db:migrate`, `pnpm db:seed`, then create the first admin again with `pnpm admin:create`; the migration also gives existing reservations a team built from their stored name, as a courtesy on a developer's database. Accent-insensitive comparison relies on the `unaccent` extension, which Neon provides. Unit, integration and end-to-end tests keep the name rules, the assignment, the basket's restriction and the refused cases.


## 035 — A variant's size is a value of a fixed list per size type

- **Decision**: supersedes the free-text variant label of 028; 028 is kept as written and its other rules still hold.
  - Each size type has a fixed list, kept in one module, `src/lib/catalogue/sizes.ts`, with English stored values and French labels:
    - `AGE`: whole years, 2 to 16. The value is `7`, the label « 7 ans ».
    - `LETTER`: `XS`, `S`, `M`, `L`, `XL`, `2XL`, `3XL`.
    - `NUMBER`: the even numbers from 32 to 50.
    - `ONE_SIZE`: exactly `ADULT` and `CHILD` (« TU adulte », « TU enfant »); no other one-size spelling.
    - `CUSTOM`: exactly `CUSTOM` (« Sur mesure »).
    - `COLOR`: no value; the variant is its colours (033).
  - `Variant.sizeValue` stores the chosen value, and `Variant.sizeType` says which list it belongs to. The label every screen shows is derived by `variantLabel()` from the value, or from the colours for a `COLOR` variant; it is never stored. A variant's size is unique per model.
  - The add and edit forms offer the type, then only the values of that type's list. Changing the type resets the value. A new variant's default order is the value's position in its list; an admin can still change it.
  - The « Taille » filter works on the stored values, in the order of each list. It still leaves out `COLOR` variants and still combines with the colour filter (033).
  - Nothing is deployed yet, so existing free-text data is not migrated: the migration deletes the old variants, their colours, the reservation lines that point to them and the reservations those lines belonged to, and a local database is reset and seeded again. A reservation without lines would still hold stock and keep a history it can no longer explain, so it cannot stay. The seed uses only values of the lists.
- **What the database enforces**: a `Variant_size_check` constraint refuses a `COLOR` variant with a value, a non-`COLOR` variant without one, a value outside its type's list, and a value that belongs to another type. A partial unique index `Variant_costumeModelId_sizeValue_key` makes a value unique per model; `NULL` values are not indexed, so several `COLOR` variants may coexist. A changed list needs a migration that changes the check.
- **What the code enforces**: the shared Zod schema (`src/lib/catalogue/catalogue-schemas.ts`), used by both the forms and the Server Actions, refuses the same cases with French messages before anything is written, because a form can send anything. Two `COLOR` variants of one model may not have the same colours: this compares rows of `VariantColor`, which the database cannot do, so `addVariant` and `updateVariant` compare them inside a transaction that locks the model row, and answer `colors-taken` with a French message.
- **Why**: free text produced several spellings of one size (« 7 ans », « 7ans », « TU 4-5 ans »), so the filter and the T008 import could not rely on it. A fixed list makes a size reviewable and comparable, and a single derived label keeps every screen in agreement. The number range is the one the mock uses (34, 36); T008 must confirm it against the PDFs.
- **Consequences**: T008 (#15) must map the PDFs' sizes onto these lists (for example « TU (environ 4-5 ans) » onto `ONE_SIZE` / `CHILD`) and list, for review, every size that does not fit. Adding a value is a migration plus an entry in `sizes.ts`; the two must agree. A local database created before this change is reset: `docker compose down -v`, `pnpm db:up`, `pnpm db:migrate`, `pnpm db:seed`, then create the first admin again with `pnpm admin:create`. The seed's two tutus, whose mock size is « TU 4-5 ans », use `ONE_SIZE` / `CHILD` (« TU enfant »). `access-guard.test.ts` is unaffected. Unit, integration and end-to-end tests keep every list, the refused cases, the database checks, the colours rule and the filter.

## 036 — Colours are a list admins keep

- **Decision**: supersedes the fixed list of 033; 033 is kept as written and its other rules still hold.
  - A colour (« Couleur ») is a row of `Colour`: a French name, a `#rrggbb` swatch, a sort order, a deactivation date and a stable id. Admins keep the list from `/portal/manage/colours`: create, rename, change the swatch and the order, deactivate and reactivate. A colour is never deleted while a variant has it.
  - `VariantColor` points at a `Colour` by foreign key. The join row cascades with its variant, as 033 decided; the colour side restricts deletes.
  - The database enforces the name rules, one spelling (NFC, single spaces, none at the ends), not blank, at most 50 characters, unique ignoring case and accents through an expression index and `unaccent`, and a lowercase `#rrggbb` swatch. `prisma migrate diff` does not see these checks, so integration tests try to break each.
  - The variant forms and the catalogue filter read the active colours from the database, in their sort order, with the swatch and the name. A deactivated colour is not offered, but it stays on the variants that already have it, is still shown there, and can be unticked; it cannot be newly added. The Server Action checks the submitted ids against the active colours, plus the deactivated ones the variant already has, and drops duplicates.
  - A colour variant is named by its colours' current names. Nothing stores the label, so a rename shows at once on the variants, the filter, the basket, the reservations and the losses.
  - The migration creates the table and inserts the 17 colours of 033 with fixed ids, the same French names, swatches and order, then points every existing `VariantColor` row at its colour. The seed creates no colour: it links its variants to those rows.
- **Why**: the enum needed a migration to add, rename or reorder a colour, which an admin cannot do. The club's colours are data, reviewed during the T008 import, not code. Keeping the row on a variant preserves what was booked and what the club owns, while deactivation stops new uses. Deriving the label from the current row keeps every screen in agreement without a snapshot to update.
- **Consequences**: a new colour is a row, not a migration; a changed starting colour is an admin's edit. The 17 starting colours have fixed ids in `src/lib/catalogue/colors.ts` and in the migration, and a test keeps the two in step. An existing local database is reset: `docker compose down -v`, `pnpm db:up`, `pnpm db:migrate`, `pnpm db:seed`, then create the first admin again with `pnpm admin:create`. Query links that carried the old enum values (`?color=RED`) are ignored; a shared filter link now uses the colour's id. Unit, integration and end-to-end tests keep the database rules, the admin operations, the forms, the filter and the deactivated cases.

## 037 — One hint component for explanatory notices

- **Decision**: every explanatory notice of the app is the shared `Hint` component (`src/components/hint.tsx`), with one style: an icon, a tinted background and a border from the theme tokens, and `role="note"` so the text is always visible and announced. It has at most two tones, `info` and `warning`. A closed or unset booking window, and anything that stops an action, uses `warning`.
- **Why**: the same kind of sentence used to look like ordinary text or a card, so a reader could not tell a hint from content or from a result. Decision 022 forbids the bright blue for small text: the hint uses `foreground` text on `secondary` for information, or on `destructive/5` with a `destructive` icon for a warning, never `brand`.
- **Consequences**: field-level help linked by `aria-describedby`, such as a password rule, stays next to its field and is not a notice. A new tone would change this record, not add a colour. No hint is a tooltip: nothing hides on touch, and the text is never only in a `title` attribute.

## 038 — A notice that appears after load is a live region

- **Decision**: `Hint` renders `role="note"` by default and `role="status"` when given `live`. A notice that appears or changes after the page has loaded — the basket's “team changed” and “no team” warnings — sets `live`; a notice already in the page when it renders does not.
- **Why**: `role="note"` is not a live region, so a screen reader says nothing when the notice appears. Those two notices used to carry `role="status"`, and moving them to `Hint` had made them silent.
- **Consequences**: a live hint is announced politely when it appears, and its text stays visible. A hint present at first render stays `role="note"`, so reading the page does not repeat it.

## 039 — A warning hint is not an error

- **Decision**: a `warning` hint uses the amber `--warning` token for its border and icon on `warning/5`, with `foreground` text; `FormError` and `FieldError` keep `destructive`. The warning tone means “this stops or limits an action”, never “something failed”.
- **Why**: the warning tone used the error red, so routine notes such as the unavailable basket line or the edit-account warning looked like failures, against the goal of telling a hint from a result.
- **Consequences**: `--warning` (`#92400e`, about 7:1 on white) lives in `src/app/globals.css` and the theme map, and follows decision 022: theme tokens only, never `brand` for small text. A failure keeps using `FormError`, not a warning hint.

## 040 — Notices, field help, empty states and counters

- **Decision**: an explanatory notice is a `Hint`. Field-level help that belongs to a control — the basket's team rule, a password rule — is plain muted text linked with `aria-describedby`, not a boxed notice. Empty states and counters are plain text too. The one-time link warning in `link-panel.tsx` is a notice and uses `Hint tone="warning"`.
- **Why**: a box next to every field makes a form heavy on a phone and gives help the same weight as a warning; an empty state or a count is a result, not an explanation.
- **Consequences**: the basket team help is a `<p>` whose id is in the select's `aria-describedby`, with the error id added when there is one. Decision 037's “every explanatory notice” covers notices, not these texts.

## 041 — Status labels use five pastel tones

- **Decision**: every status label takes one of five pastel tones, and its text always names the status, so colour is never the only sign:
  - `success`, `danger`, `warning`, `information` and `neutral`. Each has a background, a text colour and a border token in `src/app/globals.css`; `src/lib/core/status-tones.ts` maps every status value to its tone and its token classes. The mapping is written next to the tokens.
  - Reservation statuses: `RESERVED` information, `CHECKED_OUT` warning, `RETURNED` success, `CANCELLED` neutral. Account states: active success, waiting for activation warning, deactivated neutral. A sold out or missing/damaged label uses danger.
  - The text of each tone keeps at least 4.5:1 against its background (022). `src/lib/core/status-tones.test.ts` checks every tone, the full mapping of both status sets, and that no tone carries a hard-coded colour.
- **Why**: every status was a shade of blue, so a coach had to read each label to find the one that moved. Distinct pastel hues are spotted at a glance while staying in the club's soft white-and-blue look, and each label still says its status in words.
- **Consequences**: a new reservation status or account state needs an entry in its map, or TypeScript and the unit tests fail. Add no sixth tone without a decision: reuse one of the five. The tones are pastel on purpose; do not darken them into alert colours. 022 still governs the rest of the palette: use these tokens, never a colour written in a component. The « Archivé » and « Tailles archivées » notes of a costume, and the deactivated teams and colours, stay plain muted text: their lists already group them under their own heading and nothing waits on them, so they are annotations, not status labels.

## 042 — A person is shown as their name, role and active teams

- **Decision**: one shared component, `src/components/person-summary.tsx`, shows a person as their name, then their role, then their active teams as small labels, for example « Noa Exemple · Coach · Poussines · Étoiles ». It is used wherever an admin screen lists a person with their role: the accounts list and detail, the admin reservations list grouped by coach, and the handout screen. The labels wrap on a phone. A person with no active team gets no label and no blank space. A deactivated team stays on the account form, where it is kept, but is never shown with the person. The list and detail queries read the person's role and teams in the same Prisma query, so no screen reads teams row by row. Team labels are text on the pale secondary surface, never the bright `brand` blue (022).
- **Why**: a coach's teams explain who they are, and the reservation screens showed only a name. One component keeps the order, the wrapping and the deactivated rule the same everywhere, and one read keeps an admin list from a query per coach.
- **Consequences**: a new screen that lists a person with their role uses the component. A new field of the person summary is added to those queries, not to a second read. Unit tests keep the display and the deactivated exclusion; integration tests keep the query read; end-to-end tests keep the phone layout and the screens that use it.

## 043 — The club's logo and star on the public screens

- **Decision**: `src/app/(auth)/layout.tsx` shows `src/assets/club-logo.svg` beside the written name at the top of the sign-in and activation screens, at 56 px so it fits a phone. The image is decorative (`alt=""`), because the name is written next to it (026). The tab icon is `src/app/icon.svg`, a star filled with the blue of the logo's own star, `#0d99ca`, the star path (`id="star"`) of the logo file. No `favicon.ico` and no apple icon are added; a PNG `apple-icon` stays optional.
- **Why**: the screens a visitor meets first should look like the club. A favicon is a standalone file that the browser loads without the page's CSS, so it cannot read a theme token: its one colour is written in the SVG. `#0d99ca` matches no token, since 022's `--brand` is `#0497dd`.
- **Consequences**: `src/app/icon.test.ts` keeps the icon's single colour equal to the star's own fill in the logo file, and `src/app/icon-colour.ts` holds that one value for the icon and the end-to-end test, so a new colour needs a new decision rather than a copied token. The star sits centred in the icon's 32×32 box. The logo stays the ~265 KB SVG of 026, served once from the static assets and cached; the auth screens do not inline or re-encode it. The logo is 56 px wide from 360 px up, and its `width` and `height` keep its space before it loads.

## 044 — Every list loads by pages, with a cursor

- **Decision**:
  - Every list is read one page at a time. This task builds the mechanism and applies it to the coaches' catalogue; T032 brings the other lists. A list orders by columns that do not change under a row (a name, a date), then by its `id` as the unique tie breaker, and reads `pageSize + 1` rows so the extra row says whether another page exists. Nothing counts the whole list.
  - The shared mechanism is `src/lib/core/pagination.ts`: an opaque cursor (base64url, typed values), `parsePageNumber`, `takePage` and `readLimit`; each list builds its own order and cursor comparison in its own query. T032 reuses it without a change to the unit.
  - A page holds 20 rows (`defaultPageSize`). The address may claim at most 20 loaded pages (`largestPageNumber`); a larger or invalid value opens the first page.
  - The address counts the loaded pages (`p`), and every filter and the search stay in the address too. A filter change starts again at `p=1`. The first page is rendered by the server; the next ones are appended by the client, which keeps `p` in step with `window.history.replaceState`, so a reload or a return from a detail page rebuilds the same list. The list is keyed on the render it came from, so a new server render mounts a new list: applying the same filters again reads the first page and today's stock, and a page still on its way belongs to the list that is gone. The loaded pages come in one query, so a return to a long list costs one round trip. The exact scroll position is kept in `sessionStorage` as a fallback, used once; a stored value that cannot be read leaves the list at the top.
  - The client list (`src/app/portal/catalogue/catalogue-list.tsx`) loads the next page when a sentinel nears the screen, shows skeleton cards meanwhile, and shows an inline error with « Réessayer » and an error toast when a page fails. « Voir plus » is a real link to the same list with one more page: it works without JavaScript and when the observer cannot fire.
  - The catalogue's filter options (sizes, active colours) are read from the whole catalogue, in their own small queries, never from the page on screen: a filter must stay usable for a model it would bring from another page.
  - The catalogue's search and order are done in the database by `catalogue_name_key(name)` (lowercase, unaccented, single spaces); the search term goes through that same function, so a typed name and the stored name can never be normalized differently. The expression index `CostumeModel_catalogue_idx` serves the order and the cursor. A page with a size, colour or availability filter is decided after the variants are joined, so that read aggregates every matching model before it takes its rows: the index helps the unfiltered order, not those filters, which the catalogue's size makes acceptable. The list's filters, the search and the availability are part of the same read, so a page with no result is a real empty result.
  - Pagination caches nothing. Lists still read stock at request time (021), and changing stock is never cached or optimistic. Lists show thumbnails only, loaded lazily, as 032 requires.
- **Why**: every list used to load all its rows. Photos and database rows share Neon's transfer limit (032), so opening the catalogue transferred the whole inventory; a phone on the gym's Wi-Fi then waited for rows it would never see. An offset page would repeat or hide a row when another coach adds a costume, so the boundary is a cursor on an order that cannot change under a row.
- **Consequences**: a screen that shows a total now shows what is loaded; a true total would need its own count query. The catalogue's page order is the unaccented lowercase name, not PostgreSQL's collation, so « Étoile » stays with « Etoile ». A new list adds an index that matches its order and cursor, uses one page size, and keeps its filters in the address. `pnpm db:check` does not see the expression index, so its integration tests keep it. A local database created before this change runs `pnpm db:migrate`; no row is rewritten.

## 045 — Colours belong to the costume model

- **Decision**: supersedes 033 and the `COLOR` part of 035; both are kept as written and their other rules still hold.
  - A **colour** is a property of the costume model, whatever its sizes. `CostumeModelColour` links a model and a colour, with a primary key on (`costumeModelId`, `colourId`); a model has zero, one or several colours.
  - The join row belongs to its model: it cascades when a model without history is deleted. The colour side still restricts deletes, so a colour that a model has is never deleted.
  - No variant has colours. `SizeType` loses `COLOR`, `Variant.sizeValue` is required, and the hand-written check accepts only a value of the variant's type's list. A size is unique per model through a plain unique index.
  - The model forms choose colours: active ones with their swatch and name, plus a deactivated colour the model already has, which can be kept or removed but never newly added (036). The variant forms have no colour field.
  - The catalogue colour filter offers the active colours of the active models, in the list's order. A selected colour lists the models that have it, and counts their active variants; with a size too, the model must have the colour and the size, and the count follows the variants of that size.
  - Every screen reads colours from the model. Variant labels are only size labels again.
  - The migration converts a model's variants' colours into the model's colours, then removes the `COLOR` variants, their lines, and the reservations left without a line, as 035 did. Nothing is deployed, so the seed and local databases are reset.
- **Why**: the club thinks of a colour as a property of the costume: one costume has one or several colours, whatever its sizes. The `COLOR` size type made a colour look like a size, and splitting a costume into one variant per colour meant stock was counted per colour, which the club does not do (out of scope: stock per colour). Keeping colours on the model makes one stock count per size and one list of colours per costume.
- **Consequences**: a costume in several colours has one stock count per size, so the stock of one colour inside it cannot be followed or booked separately. A model with no variant stays listed but is not bookable. The seed's « Paréos indiens » keeps its five colours on the model and one child size holding their total. Adding a colour to a model costs no migration. An existing local database is reset: `docker compose down -v`, `pnpm db:up`, `pnpm db:migrate`, `pnpm db:seed`, then create the first admin again with `pnpm admin:create`. The seed gives colours only to the models it creates: a model left with no colour keeps none, because zero is a choice an admin can make, and a database seeded before colours existed is reset rather than repaired. Query links that carried a colour variant's size are ignored. Unit, integration and end-to-end tests keep the model colours, the deactivated cases, the removed type, the migration conversion and the filter.

## 046 — The menu lists apps, and Gestion groups the admin tools

- **Decision**: the portal menu lists only the apps a role can open: Accueil, Catalogue, Panier and Réservations, plus Gestion for admins. « Équipes » and « Couleurs » are no longer menu entries. Gestion groups its admin pages into three titled sections, each a native details/summary disclosure that is open by default: « Comptes et équipes » (Comptes, Équipes), « Catalogue et couleurs » (Catalogue, Couleurs) and « Réservations » (Période de réservation, Réservations, Manquants ou abîmés). The routes and each page's own access check stay unchanged.
- **Why**: the two rarely used tools sat next to the daily screens, and Gestion was a flat list of seven links. A small, stable menu and grouped admin tools help an admin find things quickly on a phone. Native details/summary is operable by keyboard and announces its state without client JavaScript, so it also works before hydration.
- **Consequences**: a new admin tool joins a section of `/portal/manage`; it does not add a menu entry in `src/lib/core/navigation.ts`. `currentNavItem` already marks Gestion as the current section on every page under it. The sections are open by default: opening a page does not keep a section closed. End-to-end tests keep the menu, the three sections, the keyboard toggle and every link; each page keeps its own `requireAccess("ADMIN")`.

## 047 — Coaches are linked to teams from the team side

- **Decision**: supersedes the part of 034 where the account forms carry a coach's teams, and the sentence of 042 that keeps a deactivated team on the account form. The account creation and edit forms no longer choose teams; the account screens show a person's teams read only (042). An admin links and unlinks coaches from the team's own screen, `/portal/manage/teams/[id]`: the linked coaches are listed, and a searchable combobox offers the active coach accounts that are not linked yet, including an account still waiting for activation. Each linked coach has an icon button that removes them after a confirmation. Linking and unlinking are Server Actions with a role check and one shared Zod schema.
  - The server requires an existing active team, an existing active account with the coach role, and no existing link. A deactivated account, an admin and an already linked coach are refused with a French message, and nothing is written. Unlinking works on a deactivated team too, so its links can be cleaned up.
  - Each change runs in one transaction under decision 027's account lock, which also serializes it with an account's deactivation, promotion or edit. The team row is locked and its `updatedAt` moves with each membership change, including the clear that a promotion to admin performs. The screen sends that version, and a change made from an older screen is refused as stale.
  - Promoting a coach to an admin still clears their teams. Deactivating or removing a team link changes no reservation (034).
- **Why**: the club has many teams, so choosing them one by one on each account was long and hid the question an admin actually asks: who coaches this team? Filtering a team's options by name or e-mail also scales past the ~30 coaches without loading a second list.
- **Consequences**: a new coach has no team until an admin links one from the team screen; the link may be made before the coach opens their activation link. A team's row still lists a linked account that was deactivated later, marked as such, so its stale link can be removed; the teams list counts only active coaches. The team screen's options are read once with the page: T032 may replace that with a search-backed list when there are too many accounts. The team's `updatedAt` is now a version for its membership as well as its name, so every membership change must move it. Unit, integration (real PostgreSQL, including concurrent link and unlink) and end-to-end tests keep the rules and the phone layout.

## 048 — The other lists load by pages, with a search and filters

- **Decision**: the pagination of 044 now covers every remaining list, with the same unit (`src/lib/core/pagination.ts`), the same `p` page count and the same « Voir plus » link. Each list orders by a stable key then its `id`, reads one more row than the page shows, and puts its search and filters in the address:
  - Accounts (`/portal/manage/accounts`): 20 rows, ordered by the unaccented lowercase name then id; search on name and e-mail, filter on role.
  - Teams (`/portal/manage/teams`): 20 rows, the same name order; search on the name, filter on state (all, active, deactivated).
  - A team's coaches (`/portal/manage/teams/[id]`): 20 rows, the same name order; search on name and e-mail. A deactivated account stays in the list until an admin removes it (047).
  - Colours (`/portal/manage/colours`): 20 rows, ordered by sort order, name key, then id; search on the name, filter on state. Active and deactivated colours share one list, marked « Désactivée », instead of two sections.
  - Admin catalogue (`/portal/manage/catalogue`): 20 active models ordered like the coaches' catalogue (044), and 20 archived models with their own `pa` count, ordered by the same name key; search on the name, filter on category in both sections. The archived section stays a separate section: T033 owns a general archived filter.
  - Admin reservations (`/portal/manage/reservations`): 20 rows, most recent first (`createdAt`, then id); search on coach, team and costume names, filter on status and team. The page groups its rows by coach as the screen always did; a coach split across a page boundary starts a new group on the next page.
  - Coach reservations (`/portal/reservations`): 20 rows, most recent first; search on the team and the costume names, filter on status.
  - Losses (`/portal/manage/losses`): 20 rows, most recent return first (`returnedAt`), then the order the screen shows within that return (model name key, variant sort order, line id); search on costume, team and coach names. The cursor follows the screen, so a return longer than a page stays in order across the boundary.
  - The basket is not paginated: it is one coach's few lines, held on the phone, not a list read from the database (005).
- **The address and coming back**: a filter change starts again at `p=1` (and `pa=1`). The filter form strips `p` and `pa` before comparing, and asks the router to refresh when the filters did not change, because the page count was added with `window.history.replaceState` and is invisible to the router (lessons learned, L36). A row links to its detail with `?from=` holding the list's address; the detail's back link keeps only an address of its own list (`safeListHref`), so a shared or edited detail address cannot send the reader elsewhere.
- **The indexes**: the migration `20261204000000_list_pagination` adds an expression index per order: `User` and `Team` on the name key then id, `Colour` on sort order, name key then id, the archived `CostumeModel` on the name key then id, and `Reservation` on the reservation orders (all, status, team, coach, and returned date). The catalogue keeps its partial index of 044.
- **Why**: every list used to load all its rows, and photos and rows share Neon's transfer limit (032). A phone on the gym's Wi-Fi waited for rows it would never see, and the admin lists would grow with the season. The search and the filters are what make a page small enough to be useful: an admin finds one account, one team or one reservation without loading the rest.
- **Consequences**: a screen that shows a total now shows what is loaded; a true total needs its own count query. The team screen's linkable-coach combobox still reads every active coach, because it is a search over choices rather than a list of rows (047); paginating it would hide a coach whose name shares a prefix with many others. Uniqueness and the French order of names come from the existing name keys (`catalogue_name_key`, `team_name_key`, `colour_name_key`), so all the new lists agree with the catalogue and with each other. A new list adds its order to this entry, its index to a migration, and its own integration tests for page size, order, search and the absence of duplicates.

## 049 — Admins may belong to teams and book like a coach

- **Decision**: supersedes the sentences of 034 and 047 saying that an admin has no team, that a promotion clears a coach's teams, and that the team screens accept and count only coaches, and the sentence of 048 saying the team screen's linkable-coach combobox reads every active coach. 034, 047 and 048 are kept as written and their other rules still hold.
  - An admin can be linked to teams from the team's own screen, exactly like a coach. The combobox offers every active account, whatever its role, that is not linked yet; a deactivated account or one already linked is still refused. It stays unpaginated for the reason 048 gives: it is a search over choices, not a list of rows. Linking and unlinking take the same account lock, keep the team's `updatedAt` as the screen's version, and are refused as stale in the same way.
  - Promoting a coach to admin, or demoting an admin, no longer clears the account's teams. The teams it belongs to move their `updatedAt`, because their screen shows each linked account's role, so an older team screen is refused as stale; the membership itself did not change. Deactivation still keeps the links, and the deactivation rules of 027 are unchanged.
  - An admin books from the catalogue, fills the basket and reads « Mes réservations » as a coach does. A confirmation uses the team rules of 034 unchanged: the team must be active and linked to the signed-in account, is read with `FOR SHARE`, and is snapshotted on the reservation. An unknown, inactive or foreign team answers `team-unavailable` with nothing booked and no stock changed.
  - An admin with no team cannot confirm and sees the same notice as a coach, asking a manager to link them to a team.
  - The team screens call the linked accounts « comptes » rather than « coaches », and the teams list counts the active linked accounts, admins included. The reservation's booking account keeps its name `coachId`, as 042 and the glossary already say a reservation's coach may be an admin.
- **Why**: admins also coach or hand out costumes at the club, so they need teams and a basket like anyone who books. Clearing a coach's teams on promotion made the new admin lose the teams they still coached, and refusing an admin on the team screen left no way to give them one back.
- **Consequences**: the team's membership rules are unchanged for coaches, and a team's count now includes an active admin. The `not-coach` refusal disappears; `coach-unavailable` becomes `account-unavailable` in the team messages. Booking on behalf of another person's team is still out of scope. Unit, integration (real PostgreSQL, including an admin's confirmation and the refused teams) and end-to-end tests keep the rules.

## 050 — Admin lists show archived rows only on request

- **Decision**: the admin lists of accounts, teams, colours and costume models, and a model's sizes, carry a « Statut » filter whose value is in the address (`state`) and is applied by the database query. The default is the active state; « Archivés » (or « Désactivés ») and « Tous » are explicit choices, so an unrequested archived row is never fetched. The admin catalogue and a model's sizes keep one list and one `p` page count; the separate active and archived sections and their `pa` count of 048 are retired.
  - An archived row keeps the same row in the same list, marked with a status label and offering « Réactiver » or « Restaurer » in its menu. Reactivating refreshes the screen without changing the address, so the filter and the loaded pages stay.
  - Status labels use the pastel tones of 041: archived or deactivated is `neutral`; active rows need no extra label where their own state already says it. This supersedes the sentence of 041 that kept the archived costume notes and deactivated teams and colours as plain muted text.
  - Coach screens keep reading only active rows: the coach catalogue, the basket and the reservation screens ignore a `state` value in the address.
- **Why**: deactivated and archived rows were hidden on separate screens or mixed into the lists without a way to choose. Admins had to leave the list to find a row to restore, and a list that always read them paid for rows nobody asked for.
- **Consequences**: an admin who opens a list without a filter sees the active rows only; the archived row left the list after a deactivation or an archive, and is found again by choosing the archived or all state. A shared link keeps the chosen state. A new admin list follows this entry: a `state` filter in the address, defaulting to active, applied in its query. The catalogue's « Tous » state has no predicate to match the partial indexes of 044 and 048, so `20261205000000_catalogue_all_state_index` adds a full index on the name key then id; the partial ones still serve a requested active or archived state.

## 051 — Shared name normalization lives in core

- **Decision**: the spelling rule for user-typed names is `normalizeNameText`, in `src/lib/core/name-text.ts`. The catalogue's costume and colour schemas, the teams' schema and later domains that store a checked name use it; its test sits beside it. This supersedes the word "text" in 031's list of the `catalogue/` folder.
- **Why**: costume, colour and team names all keep one spelling, and the rule belongs to no single domain. A costume-specific name and path made the teams schema import from the catalogue and hid the sharing.
- **Consequences**: a new domain normalizes names with `normalizeNameText` rather than writing its own rule, so both sides of every write keep agreeing with the database checks of 028 and 034.

## 052 — The header logo is a smaller copy

- **Decision**: supersedes the sentence of 043 saying the logo stays the ~265 KB SVG of 026. `src/assets/club-logo-small.svg` is a copy of the supplied file whose paths are rounded to a 480-unit grid and optimized with SVGO; the auth and portal headers use it at 56 and 64 px. `src/assets/club-logo.svg` stays as supplied, for any larger use and for the star's blue in `src/app/icon.svg`.
- **Why**: the first screen of the app downloaded 271 KB (about 100 KB compressed) for a logo shown at 56 px, which a coach on a phone waited for on a slow connection.
- **Consequences**: the small copy weighs about 24 KB, under 10 KB compressed, and looks the same at header size; it is not meant for a larger display. The icon test keeps reading the supplied file. `src/assets/club-logo.test.ts` keeps the small copy below 30 KB and, for every path in order, its fill, its id and its number of subpaths equal to the supplied logo's, so an optimization that drops or truncates artwork fails. The logo is decorative (`alt=""`), so no text changes.

## 053 — Production deploys from main only, and migrates after building

- **Decision**: adds to 013 and 032. The setup steps are in `docs/DEPLOYMENT.md`.
  - Only `main` deploys, to production (`git.deploymentEnabled` in `vercel.json`). A push to another branch makes a Preview deployment that Vercel cancels before it builds, and the Preview environment has no variables, so a preview started by hand fails its build at the env check.
  - Vercel's build command is `scripts/vercel-build.ts`. It checks the settings, generates the Prisma client, builds, then, when `VERCEL_ENV` is `production`, runs `prisma migrate deploy` over `MIGRATION_DATABASE_URL`, Neon's direct connection. The app keeps `DATABASE_URL`, the pooled one, and the two must not reach the same server, port, database and user. Any failure fails the deployment.
  - Functions run in `fra1`, Frankfurt, next to the database.
  - The production address is the project's `.vercel.app` domain.
- **Why**:
  - A Neon branch per preview copies the coaches' names and emails, and a storage credential also works on child branches (032). A separate empty preview database would spend the free compute hours and need its own bucket. CI already checks every pull request.
  - Migrations need the direct connection. Running them in Vercel's build keeps production secrets out of GitHub (`docs/TECHNICAL_PLAN.md` → Security). Building first means a failed build leaves the database untouched.
  - The pooled and direct strings differ only by `-pooler` in the host. Comparing those parts catches one string pasted twice, even with different options, without tying the code to Neon. Swapped strings are not caught: only the `-pooler` suffix tells them apart.
- **Consequences**: a change cannot be tried on a deployed preview before it merges. The live deployment runs briefly on the newly migrated schema, so a migration must keep working with the code before it, which an Instant Rollback also needs. `VERCEL_ENV` must stay exposed to builds, or every build stops. Canceled branch deployments still count towards the Hobby deployment quota. Checked on the first deployment, on 2026-12-05: Vercel overwrites a client-sent `x-forwarded-for`, so the sign-in limit of 023 can trust it (11 attempts claiming 11 addresses: the 11th was refused). The connection that wakes a sleeping Neon database can fail, so the migration step retries.

## 054 — `dev` collects the work, `main` receives releases

- **Decision**: adds to 029 and 053.
  - `dev` is the GitHub default branch. Task pull requests, fritz-factory's included, target it, and merging one closes its issue as before.
  - `main` stays the production branch: Vercel deploys only `main` (053), so `dev` never deploys. `main` changes only through a release: a pull request from `dev`, merged with a merge commit, never squashed or rebased.
  - A hotfix is a pull request to `main`, then `main` is merged back into `dev` at once.
  - CI runs on pushes to both branches. Only `dev` saves the Next.js build cache, because the caches of the default branch are the ones every pull request can read.
  - A criterion that needs the deployment is checked after the next release: its pull request says `Part of #N`, and the issue is closed by hand once checked.
  - Rulesets enforce the merge methods: only merge commits into `main`, only squash into `dev`.
  - A migration that removes something ships in a later release than the change that stops using it, not only a later task.
- **Why**: since 053, every merged task deployed and migrated the live database at once, with fritz-factory merging one task after another. A release groups tasks, so their migrations are read together and the club gets changes when the admin chooses, not during a gala weekend. GitHub closes an issue from `Closes #N` only on a merge into the default branch, so `dev`, not `main`, is the default. A squashed release would give `main` commits that `dev` lacks, and every later release would conflict.
- **Consequences**: what is merged is not live until the next release, so the deployment checks of a task wait for it. `main`'s history holds one merge commit per release, and `dev` holds the tasks. fritz-factory starts issues from its project setting `base`, or the default branch when unset: the project's `base` must be `dev`. The README's CI badge keeps showing `main`, what is live. Dependabot's pull requests, security updates included, now land in `dev`, so a security update is released the same day, or it is not live. A hotfix merged into `main` closes no issue, because `main` is not the default branch.

## 055 — The portal redesign: four tabs, Gestion in the account menu, Inter

- **Decision**: the portal is restyled after `docs/design/redesign/`, a reference like `docs/design/costumes/`. It changes how the portal is navigated and its type, not what it does:
  - On a phone, a bottom tab bar holds the same four entries for every role: Accueil, Catalogue, Panier and Réservations. Gestion is not a tab: an admin reaches it from the account menu, which the avatar opens.
  - The tab bar shows on the tab screens, the Gestion hub and the Gestion lists. Focused screens (a detail, a form, a filter sheet, a dialog, sign-in, activation) hide it and have a back or close button that goes up the hierarchy, not back in the browser history.
  - On a computer, coaches get a top bar and Gestion gets a side menu with a breadcrumb. « Gestion du club » sits in the account menu there too.
  - Inter becomes the font, loaded with `next/font` so the app serves it itself.
  - `src/lib/core/navigation.ts` still decides which roles see which entry. It moves Gestion from the menu entries to the account menu.
- **Why**: most coaches use a phone. A tab bar reachable by the thumb, with the same entries for everyone, is easier to learn than a menu that changes with the role, and admins open Gestion far less often than they book. Hiding the tab bar on focused screens keeps their one action in reach and makes the way back clear. The plan used system fonts until typography was defined; the redesign defines it.
- **Consequences**: the bright `brand` blue still never carries small text (022), and status labels keep their five tones (041). The redesign's mock writes token values inline and uses invented data and some words that differ from the glossary: the glossary, the decisions and the plan win, as `docs/design/redesign/README.md` lists. Lists stay paginated (044) although the mock shows one page. The end-to-end tests that find the menu by its links change with the shell. Each screen is rebuilt in its own task of the « Portal redesign » milestone.

## 056 — The end-to-end tests run in four CI shards, not four workers

- **Decision**: `.github/workflows/ci.yml` runs the end-to-end suite in a matrix of four shards, each with `pnpm test:e2e --shard=<n>/4`, its own runner, PostgreSQL service and server on port 3100. The matrix uses `fail-fast: false`. A gate job named exactly `Build and end-to-end tests` needs every shard and runs `if: always()`; it fails unless every shard succeeded, so the required status checks and `.github/rulesets/dev.json` and `main.json` keep their names. `workers: 1` in `playwright.config.ts` stays, for the reason of 027.
- **Why**: the one job took about 20 minutes, 18m23s of it in `pnpm test:e2e`. More workers on the one database would be flaky: the tests share it, and removing an admin cancels every account's pending links; the booking window and the lists pagination and catalogue counts assert are global too. Playwright's `--shard` moves whole test groups (one file in one browser project) to separate jobs instead, so each shard has a database and a server of its own and the tests stay isolated. Jobs on this public repository are free and run at the same time.
- **Consequences**: every shard repeats the setup the single job did (checkout, pnpm install, object storage, migrations, build, Playwright's system dependencies), so the run does more total work and uses four runners. Each shard is one more chance of hitting a slow apt mirror. Setup and the once-only `pnpm db:deploy` are duplicated on purpose until #43 and #44; this entry keeps that work small. Only shard 1 saves `.next/cache` and the Playwright browser cache, and only on `dev`, so shards never race for a key; both caches still restore in every shard. No report, trace or blob report is uploaded, because CI artifacts of a public repository are public (017). A file that only passes after another file has left data is a bug in that file: shards run on an empty database, and each spec must pass in whichever shard Playwright puts it.

## 057 — The filter sheet counts the costumes before applying

- **Decision**: `countCatalogueModels` reads how many models the draft filters match, each time the phone's filter sheet opens or its draft changes, and the sheet names that number on its apply button. The count is read-only and uses the same conditions as the list. The list itself still counts nothing (044), and nothing here caches stock.
- **Why**: the redesign asks the sheet to say what a filter would show before it is applied, so a coach does not open an empty list.
- **Consequences**: a large catalogue pays one aggregate query per draft change; page loads and pagination never run it. A filter added to the list must be added to the shared `listingConditions`, or the count and the list disagree.

## 058 — The admin reservations list is flat, with a coach column

- **Decision**: `/portal/manage/reservations` shows one flat list, most recent first, as
  `docs/design/redesign/mock/ReservationsList*.dc.html` draws it: status chips with their counts, a
  search, a coach column in the computer's table and the coach on each phone card. This supersedes
  the sentence of 048 that grouped the rows by coach; the list stays paginated the same way.
- **Why**: the list's job is to find the reservation in front of the admin at the handout, not to
  read one coach's reservations together. The coach column keeps that information without breaking
  the table into sections, and the chips give counts the grouped list never showed.
- **Consequences**: `groupReservationsByCoach` and `groupReservationsByPage` are gone, with the
  non-paginated `listAdminReservations` that only their tests used. `countAdminReservations` reads
  the same search and team filters as the page and ignores the status filter, so each chip says
  what choosing it would show.

## 059 — A colour is added on its own page

- **Decision**: `/portal/manage/colours` follows the accounts screens: its header carries an
  « Ajouter une couleur » button, floating above the tab bar on a phone, which opens
  `/portal/manage/colours/new`. That focused page requires the admin role, has a back button to the
  list and holds the form (name, swatch, order), defaulting the order to the next one in the whole
  list. It returns to the list after creating and shows the « Couleur créée. » toast. This departs
  from `docs/design/redesign/mock/ColoursMobile.dc.html`, which still draws the add form inline
  above the list.
- **Why**: one main action per screen (055) and the same place to add a colour as to add an account.
  The list then keeps its search and filters without an add form between them and the rows.
- **Consequences**: the new route hides the phone tab bar and shows the Gestion breadcrumb
  « Gestion › Couleurs ». The list no longer reads the next sort order; the new page does, before
  its form. The Server Actions are unchanged. Navigation, access and end-to-end tests keep the
  route, its admin check, the back button and the return to the list.

## 060 — The coach's reservations have no search

- **Decision**: `/portal/reservations` drops the « Rechercher » block and the `q` parameter of its
  address, with `ListFilterForm`, the server-side search and its empty state. This supersedes the
  coach reservation line of 048, which gave that list a search on the team and costume names; the
  list stays paginated as 048 says, with its two tabs and their counts.
- **Why**: a coach has few reservations, so the search had nothing to narrow: on a phone it took a
  row of the screen above the list for a field a coach would never fill.
- **Consequences**: `myReservationSearchCondition` and the search argument of
  `countMyReservations` are gone. The tabs, their counts and the pages keep working as before. An
  address that still carries `q`, from a bookmark or a back link, opens the full list of its tab:
  nothing reads the parameter. `MyReservationFilters` holds only the tab.

## 061 — A Gestion detail page names itself in the breadcrumb

- **Decision**: a Gestion detail page renders `<ManageCrumb label=… />`. The shell's trail appends
  that name as the last, current crumb and keeps the section crumb a link, but only while the
  registered address is the address shown. The name crosses from the page to the chrome through a
  small client context (`ManageCrumbProvider`, `src/components/shell/manage-crumb.tsx`), registered
  in a layout effect so the section is not painted as the current page on a client navigation.
- **Why**: the trail is chrome, drawn outside the page, but the page is the only thing that knows
  the name it shows. Without the address guard, a crumb the page just left would name the next
  screen.
- **Consequences**: a detail page has two links up, the section crumb and its own back link. Back
  links name their return (« Retour aux équipes », « Retour aux réservations ») instead of repeating
  the list's name, so the two never share an accessible name.

## 062 — A reserved line is changed, not only removed

- **Decision**: until checkout, each open line of a reserved reservation gets a « Modifier » action:
  a dialog with a quantity stepper, « Enregistrer » and « Retirer la ligne ». Lowering the quantity
  is allowed whatever the booking window says, like cancelling and removing. Raising it re-books the
  difference under the same checks a confirmation makes, inside one transaction: booking open, the
  team still the coach's own and active, the costume not archived, and within the stock. The
  minimum is 1; removing the line, with its question and the cancellation of a last line, is
  unchanged. This supersedes the removal-only part of 010, which offered a coach only removing a
  line or cancelling the whole reservation.
- **Why**: a team's needs change after the rush. Keeping fewer pieces meant removing the line and
  booking a new one for the rest; keeping more meant a second reservation for the same team. Both
  put stock back only to take it again, and a coach without the window left could not extend a set
  at all.
- **Consequences**: a new Server Action (`changeMyReservationLine`) validates the quantity with the
  same schema as the form, locks the reservation row first (stock rule 6) and moves stock with
  relative conditional updates, never a read written back (stock rule 2). A raise refused by any of
  the confirmation's checks tells the coach which one failed and changes nothing, not even the
  reservation's date. The history keeps the quantity's final value only: a change leaves no trace of
  the earlier one.

## 063 — Teams are listed like Accounts, and added on their own page

- **Decision**: `/portal/manage/teams` follows the Accounts list instead of
  `docs/design/redesign/mock/Teams*.dc.html`: the same header, add button, search and state filter
  toolbar, one row per team with its name and active-account count, the same count line, empty
  state and skeleton. A row opens the team; the only row menu is « Réactiver » on a deactivated team.
  Renaming and deactivating stay on the team screen, where they already are. Adding a team moves to
  `/portal/manage/teams/new`, which requires the admin role and opens the created team. This
  supersedes the board's inline add form, expandable cards and per-card account attach; those stay
  on the team screen. The list keeps its search, its `state` filter (active teams by default) and its
  pagination (044, 048 and 050).
- **Why**: the Teams list's job is to find a team. The card repeated the attached accounts and the
  add form on every visit, while the team screen already owns renaming, deactivating and linking
  accounts. Matching Accounts makes the two Club lists read the same way on a phone and a computer,
  and the separate add page gives a name error room to be read.
- **Consequences**: the list no longer reads or shows the names of attached accounts, only their
  count; `TeamSummary.accounts` and the unused non-paginated `listTeams` are gone. The boards remain
  the reference for the team screen itself. Tests that drove the inline form or the active row's
  menu now create from the new page and act from the team screen.

## 064 — A team's attached people are its coaches, and the list has no search

- **Decision**: the team screens and their messages call the people attached to a team its
  « coachs »: « Coachs rattachés », « Rattacher un coach », « Retirer un coach », the counts, the
  empty states and the confirmations. An admin is still attached from the same picker and counts as
  one of the team's coaches in this wording. The attached list no longer has a search field or a `q`
  parameter: its server-side conditions, the filters of `loadTeamAccountsPage` and their tests are
  gone, while its pagination stays. The combobox that attaches a coach keeps its search on name and
  e-mail. This supersedes the sentence of 049 that called the linked accounts « comptes », and the
  team's line of 048 that gave the list a search on name and e-mail.
- **Why**: a team has few coaches, so the search had almost nothing to narrow, and the field took the
  first row of the section above the list. The picker already searches when an admin needs to find
  an account that is not attached yet. Calling the attached people « comptes » hid the question the
  screen answers, who coaches this team.
- **Consequences**: an address that still carries `q`, from a bookmark or a back link, opens the
  team with its full first page; nothing reads the parameter. The code keeps `account` where it
  names the account itself (`Team.coaches`, `TeamAccount`, `linkAccount`, `unlinkAccount`), because
  what is attached is an account; only the wording of the screens says coach. Admins keep the same
  link and unlink rules, the same refusals and the same toast for each action.

## 065 — A checkout refuses a handout the database no longer holds

- **Decision**: the handout screen sends the reservation's `updatedAt` — its version — with
  « Marquer sorti », and the checkout's conditional update (stock rule 6) matches that version as
  well as the RESERVED status. A coach's line change that landed meanwhile — a removed line, or
  another quantity (010 and 062) — moves the version while the reservation stays RESERVED, so the
  checkout answers `stale`, with a French message asking to reload, and nothing is handed out. A
  cancellation still names itself `not-reserved`: it moved the status, and the status names the
  refusal. The version is read with the reservation (`readAdminReservation`), not by a new query.
- **Why**: the checkout matched only the status, so an admin acting from a page loaded before a
  coach's change handed out one count while the database recorded another. The return then
  compared against the wrong quantity: pieces were counted missing, or extra pieces left
  unrecorded, and the losses list was wrong.
- **Consequences**: every path that changes a RESERVED reservation's lines must move its
  `updatedAt` (docs/lessons-learned.md, L40); removing and changing a line already do. A request
  without a version is a broken request, answered `invalid` as any other crafted input. The
  handout screen shows the stale refusal as a toast, and integration tests prove it, and the
  status precedence, on a real PostgreSQL.

## 066 — Dependabot updates keep the pins, in reviewed groups

- **Decision**: every dependency in `package.json` stays pinned to an exact version (`pnpm-workspace.yaml` sets `savePrefix` to `""`), and every action in `.github/workflows` stays pinned to a commit SHA with its release in a `# vX.Y.Z` comment. Dependabot keeps those pins weekly (Monday 06:00 Europe/Paris, `versioning-strategy: increase`) against `dev`: routine minor and patch version updates share one pull request per ecosystem, the three Prisma packages (`prisma`, `@prisma/client`, `@prisma/adapter-pg`) move together in their own group, and security updates arrive one by one and without the three-day cooldown, apart from the Better Auth security group, which keeps the 023 warning in its title. Better Auth updates never join a routine group: a dedicated version group and a dedicated security group carry a title that says to read `docs/DECISIONS.md` → 023 before changing its configuration or upgrading it. A Dependabot pull request is reviewed like any other: check the group named in its title, that exact pins are still exact and action SHAs keep their release comment, that the Prisma packages move together, and that a Better Auth update has read 023. CI runs on it without any secret (a Dependabot pull request gets a read-only token). Merge into `dev`; a merged update is live only at the next release, except a security update, released the same day (`docs/DEPLOYMENT.md` → Releasing).
- **Why**: the exact pins, SHA-pinned actions, grouped weekly schedule and the Better Auth warning are deliberate choices that protect builds and auth; they lived only in comments of `.github/dependabot.yml`, where a reviewer or a later maintainer could miss them and widen a pin or merge an auth upgrade without reading 023.
- **Consequences**: `.github/dependabot.yml` remains the configuration and this entry is the policy of record; changing a group, schedule or pinning rule means updating both. A reviewer can refuse a Dependabot pull request that widens a pin, drops an action's release comment, splits the Prisma group or updates Better Auth without 023's checks. A security update merged into `dev` is not live until a release, so it gets one the same day.

## 067 — Categories are a table admins keep, with an emoji symbol and a two-release migration

- **Decision**: supersedes the fixed `Category` enum of the costume model; the enum and its column are kept as written and marked legacy.
  - A category (« Catégorie ») is a row of `CostumeCategory`: a French name, a symbol (one emoji), a sort order, a deactivation date and a stable id. Admins keep the list from `/portal/manage/categories`: create and edit on `/portal/manage/categories/new` and `/portal/manage/categories/[id]`, reorder with move up and down on each row, deactivate and reactivate. A category is never deleted. The table is not called `Category`: PostgreSQL keeps the old enum type of that name until a later release, and a table cannot share a type's name.
  - The database enforces the same name rules as `Colour` (one spelling, never blank, at most 50 characters, unique ignoring case and accents through `category_name_key` and `unaccent`) and a non-blank symbol of at most 32 characters. Only code can tell a single emoji from two, so the shared Zod schema refuses anything that is not one emoji, flag pairs and joined sequences included.
  - Every `CostumeModel` has exactly one category: a required `categoryId` foreign key, delete restricted, indexed for the filters. The costume forms offer the active categories, plus the deactivated one a model already has, which can be kept but never newly chosen; the Server Action checks this, the way it checks colours. No category is hardcoded as the default.
  - The category filters of the coach catalogue (phone chips and filter sheet) and of the admin costume list are built from the active categories, in their order, and carry the category's id. An unknown or old value (`?category=TOP`) is ignored and the list still opens. Every screen that names a category shows its current symbol and name; nothing stores the label. The categories list has no search, like a team's coaches (064): a club has a handful of categories. The seed and the pagination actions use the table.
  - The migration is two releases (docs/DEPLOYMENT.md → Migrations): production keeps running the previous release while this one migrates, so it only adds. It creates the table, inserts the four starting rows with fixed ids in the enum's order — 👖 « Bas » (`BOTTOM`), 👕 « Hauts » (`TOP`), 👗 « Robes & combis » (`DRESS_JUMPSUIT`), 🎀 « Accessoires » (new) — points every existing model at its row, makes the old `category` column nullable, and installs a database trigger that fills the new key when the previous release inserts or updates a costume with the old column only. Removing the column, the enum and the trigger belongs to a later release.
- **Why**: the enum needed a code change and a deployment to add, rename or reorder a category, which an admin cannot do. The club's categories are data, like its colours (036). The emoji symbol tells a category apart at a glance on a phone, where the filters live. The previous release keeps writing the old column during the migration window, so the trigger is what keeps every row holding one key whatever wrote it.
- **Consequences**: a new category is a row, not a migration; it reaches the costume forms and both catalogue filters without a deployment. The four starting categories have fixed ids in `src/lib/catalogue/categories.ts` and in the migration, and a test keeps the two in step. A local database created before this change runs `pnpm db:migrate`; no row is rewritten beyond the backfill. Query links that carried the old enum values (`?category=TOP`) are ignored. The Prisma schema keeps `legacyCategory` (`@map("category")`) and the `Category` enum marked legacy: nothing reads or writes them, and a later release drops them with the trigger. Unit, integration (real PostgreSQL, including a replay of the migration's backfill and trigger) and end-to-end tests keep the database rules, the admin operations, the forms, the filters and the deactivated cases. An app rollback (Vercel Instant Rollback) across this release is unsafe once its code has written costumes: the previous release reads the legacy `category` column, which this release's writes leave empty, and a costume may carry a category the old enum never had, so no trigger could fill the column back — restore the database branch instead (docs/DEPLOYMENT.md → Rolling back).

## 068 — The basket chooses no team by default, and team chips have no radio dot

- **Decision**: supersedes the sentence of 034 saying that one team is preselected. The basket starts with no team chosen, even when the account has only one: a valid stored team is kept, and a stored team no longer offered is cleared as before (034). « Confirmer la réservation » stays enabled while the basket has lines and the booking window is open; tapping it with no team books nothing, shows the French message « Choisissez l’équipe pour laquelle vous réservez. » inline under the chips and as a toast, and moves focus to the team group, marked `aria-invalid` and linked to the error by `aria-describedby`. Choosing a team clears the error. The server action still refuses a missing team unchanged. Both on a phone and on a computer the team chips drop the radio dot and its ring: the chosen chip is shown only by a thicker border (`border-2 border-primary`) and a light tint (`bg-secondary`), while the inputs stay real radios with `aria-checked` so keyboard and screen readers are unchanged and the choice does not rely on colour alone.
- **Why**: a preselected team let a coach confirm for the wrong team without noticing, especially with a single team, and the club found the desktop radio dot ugly. A visible error and a focused group make the missing choice clear instead of disabling the button silently.
- **Consequences**: `reconcileBasketTeam` no longer fills a team by itself, and `src/lib/basket/messages.ts` holds `basketChooseTeamMessage`. The confirmation schema's `teamId` refusal stays for the server action and direct validation. Unit tests keep the default, the message and the chip attributes; end-to-end tests keep the enabled button, the inline error, toast, focus, error clearing, stored team and confirm-without-team refusal.

## 069 — The coach catalogue lists only in-stock costumes, without an availability filter

- **Decision**: supersedes the availability filter and the listing of sold-out models in 044. The « Disponibilité » filter leaves the phone sheet and the computer sidebar, and the catalogue's address no longer carries `availability`: an old address that still has it is ignored without an error. The list joins only active variants with `availableQty > 0`, so it shows only models with at least one size in stock, counts only in-stock sizes, and never reads a sold-out size; the size filter offers only sizes in stock, and the colour filter only the colours of models the list can show. A direct link to a costume screen still reads every active size, sold-out ones included, and shows each with its state. The partial index `Variant_available_idx` (`"costumeModelId"`, `"sizeValue"`, including `"sizeType"` and `"availableQty"`, where `"archivedAt" IS NULL AND "availableQty" > 0`) serves the join, the size filter and the size options from the index alone, without reading archived or sold-out sizes.
- **Why**: coaches cannot reserve a sold-out costume or size, so reading and showing them costs database work and screen space for rows that cannot be booked.
- **Consequences**: the old availability address parameter is ignored, and the catalogue's filter controls, actions, count and size options all agree on the in-stock rows; a model whose sizes are all sold out or archived disappears from the list until an available size comes back. The detail page keeps showing sold-out sizes with their state. The migration only adds an index, so no row is rewritten; a local database created before this change runs `pnpm db:migrate`. Unit, integration, end-to-end and index tests cover the removed filter, the ignored old address, the in-stock list and options, paging, counts and the direct detail link.

## 070 — Activation passwords follow strength rules, without composition rules

- **Decision**: this supersedes the sentence of 023 that gave passwords 10 to 128 characters with no other rule. A new password has 12 to 128 characters and is refused when it is in a bundled list of common passwords (ignoring case and trivial substitutions such as `p@ssw0rd`), when it contains the account's name or the part of its email before the « @ », or when it has a repeated or sequential pattern. There is no forced character class (uppercase, digit, symbol): length and the blocklist are what count. The form and the Server Action use the same Zod schema (`src/lib/auth/auth-schemas.ts`); the server adds the account's name and email after reading the link's token. Sign-in keeps its existing rules, so an older password shorter than 12 characters still works. The activation screen shows a live 4-segment strength meter with a polite text label and turns the « Au moins 12 caractères » line green.
- **Why**: ten characters with no checks allowed passwords such as `motdepasse1` or `p@ssw0rd`, and the mock's meter needed a real score. Modern password guidance favours length and blocking common or reused words over composition rules, which mostly push people to predictable patterns like a capital first letter and a trailing `1!`.
- **Consequences**: only activation and reset links create passwords, so existing accounts are unaffected until their next reset. The common-password list is bundled in `src/lib/auth/password-strength.ts`: no network call and no new dependency. The checker and scoring are pure modules shared by the browser and the server. Unit tests cover every refusal and score, integration tests prove the server refuses a request that skips the form and that an old shorter password still signs in, and the activation end-to-end tests use invented passwords of at least 12 characters.

## 071 — The inventory import: a macOS reader, permanent ids, and a load that only adds

- **Decision**: completes 015.
  - `pnpm inventory:extract <pdf>...` writes `import/inventory.json` and `import/photos/`. A small Swift program (`scripts/inventory-read-pdf.swift`) reads each page's table cells, from their borders, and its photo, with macOS's PDFKit; `src/lib/inventory-import/` turns them into costumes. It runs on a Mac only, and adds no dependency.
  - The extraction gives each costume a permanent id in the data file, and `pnpm inventory:load` uses it as the costume's id. That is how a second load recognises a costume it already added, whatever it was renamed to. The extraction never overwrites an existing data file, and refuses a non-empty `import/photos/`, whose names an older data file may still use.
  - A load only adds: a new costume with its sizes and colours, a photo to a known costume that has none, and a colour of the data file that a new costume needs. It never changes a name, a category, a colour, a size or a quantity. A size the file has and a known costume lacks is reported, not added: it may have been corrected in the app. An archived costume is left as it is, and a new costume is refused a deactivated category or colour (036, 067).
  - It is a dry run unless `--apply` is given, and then asks for confirmation. It refuses a database and a photo storage that are not both local or both remote, and it never runs in CI.
  - A table without a size column gives « Sans taille » (072). A plain « TU » was set to « TU adulte » in the data file review. Rows of one size in several colours become one size with the summed count, and the model carries the colours (045).
- **Why**: names are not unique (028), and a page number moves when a PDF is edited. Stock in the app is the truth once loaded. The import runs a few times on one computer, so a macOS library is enough.
- **Consequences**: keep the data file after loading: without its ids, a new extraction would add every costume again. A photo an admin removed comes back if the same data file is loaded again. A costume an admin deletes comes back the same way. The Swift reader has no automated test; the logic after it has, on invented tables.

## 072 — A size may be « Sans taille » or an age range

- **Decision**: completes 035 and 045.
  - A size type `NONE` has the one value `NONE`, shown as « Sans taille », for what has no size, mostly accessories. It is a size like another: one variant holds the stock.
  - The `AGE` list also holds the ranges « 8-10 », « 10-11 », « 10-12 », « 11-12 », « 12-13 » and « 13-14 ans », each placed after its lower age. A new range is added to the list and to `Variant_size_check`, like any value.
- **Why**: most accessories have no size, and giving them « TU adulte » would invent one. Some costumes are labelled with a range, and picking one of its ages would hide the other.
- **Consequences**: the size filter matches a value exactly: « 10 ans » does not list « 10-12 ans ». « Sans taille » is offered in the filter when such a costume is in stock. The variant column stays required, so no screen handles a missing size. The migration only widens the check. Once a « Sans taille » size is written, the release before it cannot read it: roll back by restoring the database (docs/DEPLOYMENT.md → Rolling back).

## 073 — Errors are reported to hosted Sentry, without personal data

- **Decision**: unhandled server and browser errors are reported to hosted Sentry (sentry.io) with the Sentry Next.js SDK (`@sentry/nextjs`), pinned to the newest version at least a day old, as 023 does. The Sentry organisation is created in the **EU region** (Frankfurt), which the free Developer plan offers at organisation creation; if a later sign-up stops offering the EU region, that is a blocker to resolve before merging or releasing anything that reports.
  - **Errors only.** No session replay, no performance tracing, no logs, no profiling, no user feedback form. Every category of the SDK's `dataCollection` is off — this SDK version replaced the earlier `sendDefaultPii: false` option — and an exhaustive type makes an SDK update that adds a category fail the build instead of collecting silently. In the browser, only the error integrations are kept, by name (`isErrorClientIntegration`): breadcrumbs, console capture, tracing and the session envelope of release health are removed — that envelope would otherwise leave on every page load, with no error, and `beforeSend` never sees it. The server's own request capture never survives `beforeSend`. No request bodies, cookies or headers, no user identity, no query strings: the activation token lives in a URL fragment, which no report ever carries.
  - **`beforeSend` keeps the kind of error and the route, never the message**, in line with `logError` (`src/lib/core/log.ts`): the exception's type, a route with its query string and fragment removed and its row ids replaced by the pattern's `[id]` placeholder — the browser's page path names the row that was open, and no report does — and scrubbed stack frames. The stack is dropped when a frame cannot be cleaned, and the whole event when the kind cannot be. A message without an exception (a log, a transaction) is dropped. `src/lib/core/error-report.ts` holds the scrubbing and its unit tests.
  - **Server errors** go through `onRequestError` in `src/instrumentation.ts` (Next.js's hook for Server Components, Server Actions and Route Handlers). **Browser errors**: the SDK's global handlers catch uncaught exceptions, and every error boundary reports what React catches, through one hook (`src/components/use-error-report.ts`) — the root and global ones, the portal's, the auth group's — because the nearest boundary catches first. A server render error reaches the boundary with a digest and without its message; the boundary stays silent, because `onRequestError` has already reported it: one error, one report.
  - **The DSN** (`NEXT_PUBLIC_SENTRY_DSN`) is optional: absent in development, tests, CI and the e2e build, the SDK is never started and nothing is sent. In Vercel it is set for Production only, marked Sensitive. A DSN is not a secret — the browser needs it to report — so it is the one `NEXT_PUBLIC_` variable the app uses; the repository holds only the fake value of `.env.example`.
  - **Source maps are not uploaded.** Uploading would need an auth token in Vercel's build environment, and the upload over Turbopack has silently dropped client chunks served from `static/immutable/`. Not uploading costs readable browser stack traces, which stay minified; server stack traces are never minified and stay readable. To revisit: add `withSentryConfig` and a `SENTRY_AUTH_TOKEN` (Production only, Sensitive) and verify the maps are not served publicly.
  - **Quota protection.** Sentry's spike protection stays on. The free plan's per-key rate limits are **not** offered (they need a Business or Enterprise plan), so the app caps itself: at most 3 reports per error per loaded browser page, and at most 300 a day per server instance. One bug firing on every page load cannot spend a month of quota in a day.
  - **Alerts**: a Sentry alert rule emails the same two people as the uptime alerts (T074) when a new issue appears. The free plan has one member, so one account reads the reports; the second person receives the emails.
  - **Headers**: no Content Security Policy is set, so nothing blocks the report requests. If one is added, it must allow the ingest host of the DSN (`connect-src`); `e2e/pages.spec.ts` fails if a policy appears without `sentry.io` in it.
- **Why**: server errors reach only the console, kept an hour on Vercel Hobby, and browser errors reach nobody (`CLAUDE.md` → This repository is public, 025): error messages, addresses and request bodies can carry session tokens, activation tokens, emails and connection strings, so the scrubbing is a whitelist, not a redaction list. Hosted Sentry is the quickest to set up; the free Developer plan (5,000 errors a month, one user, 30 days of history) is enough for about 35 users.
- **Consequences**: Sentry, a third party, receives the kind of error, the route, and stack frames — never a message, a name or an address. The forced server and browser errors are verified on the production deployment after the release that ships this (`Part of #237`). If the free plan is outgrown, the Team plan adds per-key rate limits and members; if hosting errors with a third party becomes a privacy problem, GlitchTip (self-hosted, Sentry-API compatible, EU) can replace the host without changing the SDK wiring, and the DSN is the only value to move. The repository never holds a real DSN, organisation name or token.

## 074 — UptimeRobot's free plan watches the two health routes

- **Decision**: UptimeRobot, free plan, one account. It calls `GET /api/health` every 5 minutes and `GET /api/health/database` every 12 hours, and alerts by email.
- **Terms** (read on 17 December 2026: the Terms of Service, the Fair Use Policy and the help page on who the free plan is for): the service is available for any use, including commercial and business use (Terms, section 3), so an association may use the free plan; the help page names non-profits among its users. The free plan covers 50 monitors with 5-minute checks. It allows a single account (section 2) and UptimeRobot may end access at any time (section 9). No rule about inactive accounts and no number of alert recipients was found.
- **Why**: free, and its 12-hour interval lets the database check run rarely enough for Neon to sleep. Better Stack was also considered; its free plan is described as for personal use in third-party comparisons, and its terms were not read.
- **Consequences**: nothing replaces the monitors if UptimeRobot withdraws the plan. The monitors live in its dashboard, not in the repository; `docs/DEPLOYMENT.md` → Uptime alerts says how they are set.

## 075 — A release pull request does not run CI a second time

- **Decision**: in the `pull_request` run of a release (head `dev`, base `main`, from this repository), every job of `.github/workflows/ci.yml` is skipped. The `push` run on `dev` for the same commit is the release's CI, and its check runs satisfy the `main` ruleset. A skipped job takes another name, so it cannot report a required check as passed while the `push` run is still going. `src/lib/core/ci-release-run.test.ts` fails if a required job loses either part.
- **Why**: the workflow runs on `pull_request` and on `push` to `dev` and `main`, so a release ran everything twice on one commit, four end-to-end shards included. The `push` run on `dev` stays because it saves the build and browser caches.
- **Consequences**: a release is tested as `dev`, not as `dev` merged into `main`. The two hold the same files as long as a hotfix on `main` is merged back into `dev` at once (054), which must be done, and its `dev` run green, before the next release. Hotfix and fork pull requests to `main` still run everything.

## 076 — The French UI calls a costume model an « article »

- **Decision**: every French string the app shows or announces calls a costume model an « article » instead of a « costume », with the elision and agreement the word needs (« l’article », « d’articles », « cet article », « un nouvel article »). The Gestion menu entry and its page title become « Articles », and `docs/GLOSSARY.md` records « Article » in its French UI column. Code identifiers, file names, routes, `id` and `data-testid` attributes, user-typed and seeded names, the inventory import file format and the database keep `costume` until the next tasks.
- **Why**: the club's inventory no longer holds only costumes: its categories include accessories, makeup and DIY, so « costume » in the UI is inaccurate. « Article » names any piece of the inventory in the words the users understand.
- **Consequences**: no French text shown or announced by the app says « costume »; any new French copy uses « article » and its grammar. The unit and end-to-end tests that assert the French labels and messages use the new word, and the user guide's text follows it (its screenshots are retaken when they show a changed screen). The code and database renames follow in separate tasks.

## 077 — The code says « article », the database keeps its `costume` names for now

- **Decision**: completes 076 for the code. Identifiers, types, components, file names, `id` and `data-testid` attributes, comments, seed helpers, tests and end-to-end specs say `article` where they said `costume`: `ArticleModel`, `ArticleCategory`, `ArticleModelColour`, `articleModelId`, `articleModelName`, `src/lib/catalogue/article-labels.ts`, `tests/support/article-records.ts`. The Prisma schema renames the models and fields and keeps every database name with `@@map` and `@map` (tables `CostumeModel`, `CostumeCategory`, `CostumeModelColour`, column `costumeModelId`), so constraint and index names do not change and the pull request adds no migration (`pnpm db:check` shows no difference). The database is renamed in a later task.
  - **Kept as they are**: raw SQL (`$queryRaw`, `Prisma.sql`) and the tests that run SQL, which name the tables and columns the database has; the old migrations; the names of constraints and indexes in the tests (`CostumeModel_name_check`, `Variant_costumeModelId_fkey`…); the path `docs/design/costumes/` and the `costumes-mock.html` the seed test reads; the migration folder `20261215000000_costume_categories`; invented names in tests and seed data that are real costumes (« Costume velours rouge », « Costume archivé »).
  - **The basket on the phone** (`basket:v1:<user>` in `localStorage`) stored each line's name under `costumeModelName`. A basket filled before this change is still read: `parseBasket` accepts the old key. Every save writes each line's name under both keys (`serialiseBasket`), so the previous build, which may still be served after a rollback or in a tab left open, still finds `costumeModelName` and does not drop the line. A basket that is only read is not rewritten; it keeps the old key alone until its next change. The storage key and the other stored data did not change; no address parameter held the word.
- **Why**: the UI says « article » (076), and a glossary that maps `CostumeModel` to « Article » invites a wrong guess. Keeping the database names makes this a refactor that cannot touch data, and leaves the rename of tables and columns, which needs a migration and a careful release (the previous release keeps running while one migrates), to its own task.
- **Consequences**: until the database is renamed, a name found in SQL is not the one found in Prisma code: `docs/GLOSSARY.md` lists the pairs. New code says `article`; raw SQL says what the database says. In a later release, once the previous build can no longer run, stop writing `costumeModelName`. Reading it can go once an unchanged basket from before this release may be lost: a basket is short-lived, so after a few weeks that costs a coach one refill, nothing else.

## 078 — The database says « article », and views under the old names keep the previous release running

- **Decision**: one hand-written migration, `20261219000000_rename_costume_to_article`, renames in place (no data copy) the tables `CostumeModel` → `ArticleModel`, `CostumeCategory` → `ArticleCategory`, `CostumeModelColour` → `ArticleModelColour` and `Variant` → `ArticleVariant`, and the column `costumeModelId` → `articleModelId` of `ArticleVariant` and `ArticleModelColour`. Every constraint, index (the partial and expression ones included), not-null constraint, the legacy category function (`article_model_category_from_legacy`) and its trigger (`ArticleModel_legacy_category`) are renamed with them and keep working. The `@map` and `@@map` of 077 are gone. The migration then creates an updatable view under each old name, with the old column names (`costumeModelId`), so the previous release keeps reading and writing: selects and joins, inserts, updates (stock updates included), deletes, `ON CONFLICT` upserts on a column list, and `SELECT … FOR UPDATE` and `FOR SHARE [OF alias]`, whose locks land on the table's rows. `src/lib/catalogue/article-compatibility-views.integration.test.ts` runs those kinds of statements against the old names.
  - **`Variant` is the exception**: a view cannot share a table's name, and the previous release names `"Variant"` and its `costumeModelId`, so its table is `ArticleVariant` and the Prisma model keeps its name through `@@map("ArticleVariant")`. Renaming the model would touch every query for a name the glossary already settles.
  - **What a view cannot do**: `ON CONFLICT ON CONSTRAINT <name>` (a view has no constraints) and DDL. The previous release uses neither: its upserts name columns.
  - **The release order**: the views serve any release that names the pre-rename database names, which is every release since 072 (the legacy category trigger), whether or not it carries the code rename (077): 077 changed no database name, so the release in production when this migrates is served exactly the same with or without it. What must never ship is a bare rename without the views, because this migration runs while the previous release still serves. Merging this into `dev` before the code rename has reached `main` is therefore safe; the gate that asked for the code rename to be released first is relaxed on purpose, for this reason (`docs/DEPLOYMENT.md` → Migrations).
- **Why**: a release migrates before it serves, and stays unserved if its deployment fails (`docs/DEPLOYMENT.md`), so the schema must work for two releases at once. A rename with compatibility views is atomic, moves no data and is undone by dropping the views and renaming back.
- **Consequences**: until the views are dropped, a name found in a migration or in the previous release's SQL may be a view. New code, raw SQL included, uses only the `Article…` names. A follow-up task, in a later release, drops the four views once the previous release can no longer run (the production database holds none of its writes then, and `docs/DEPLOYMENT.md` → Rolling back no longer needs them). Dropping them leaves the table `ArticleVariant` as it is. A rollback of the app to the release before 077 works through the views, but not past the legacy category and size changes of 067 and 072.

## 079 — An article can count its stock per colour

- **Decision**: partly supersedes 045, which stays as written for everything it does not change. 045 said that no variant has a colour and that stock is never counted per colour. An article model can now opt in to « stock par couleur »: `ArticleModel.stockByColour`, false by default. A variant (`Variant`) then carries one colour, `Variant.colourId`, an optional foreign key to `Colour` whose deletes are restricted, so stock is counted per size and colour. Colours still describe an article model through `ArticleModelColour` (045); the colour of a variant is one of them.
  - **One size per colour**: a size is unique per model **and colour**. The migration replaces the unique index on (model, size value) with a hand-written one on (model, size value, colour) `NULLS NOT DISTINCT`: two colourless variants of one size are refused as before, and two variants of one size need two colours. Without `NULLS NOT DISTINCT`, null colours would never collide. Prisma cannot declare it and `prisma migrate diff` does not see it, so `src/lib/catalogue/stock-by-colour.integration.test.ts` tries each case. The index is named `ArticleVariant_articleModelId_sizeValue_colourId_key`. The old one is dropped, so an `ON CONFLICT (model, size value)` is no longer possible: no release has one.
  - **What the code enforces** (`src/lib/catalogue/variant-colour.ts`): a variant has a colour when and only when its article has `stockByColour`, and the colour is one of the article's. An archived variant may have none (history): restoring one asks for its colour first. Removing a colour from an article is refused while a variant, archived ones included, counts stock in it. A size change keeps the variant's colour. Changing `stockByColour` itself, and choosing a colour in the forms, come with the admin screens.
  - **The label** is derived, never stored, and adds the colour on every screen that names a variant (catalogue, basket, confirmation result, reservations, handout, returns, losses): « 10 ans · Rouge », and only « Rouge » when the size is « Sans taille ». A renamed colour shows at once. The basket's stored label is bounded by the longest size label, the separator and the longest colour name (`largestVariantLabelLength`, 64).
  - **Stock rules do not change**: the basket, the confirmation, the cancellation and the return already work per variant.
  - **The colour of a deleted variant**: a colour that a variant uses is never deleted (`ON DELETE RESTRICT`), as one that a model has.
- **Why**: some articles (a scrunchie) are booked by colour: the coach wants the red one or the blue one, and each colour has its own count. Splitting such an article into one model per colour duplicates its photo and name, and one count for all colours books a colour that may be gone.
- **Consequences**: the migration is additive and the previous release keeps working through the `Variant` view (078), which has neither new column: its inserts leave the colour null and the flag false, which is what a variant is for it. **Rolling back the app is unsafe once a colour variant exists**: the previous release cannot see `colourId`, so it lists several variants of one size as one, books them as the same size and shows no colour. Restore the database branch taken before the first colour variant was written instead (`docs/DEPLOYMENT.md` → Rolling back). This is the first of three tasks, released together: the admin screens and the coach catalogue follow, and nothing sets the flag before them. Unit, integration and end-to-end tests keep the label, the index, the restricted delete, the code's rules and the migration with data.

## 080 — Changing how an article counts its stock is one locked conversion

- **Decision**: completes 079, which left the switch and the colour choice to the admin screens. An admin turns « Stock par couleur » on or off from the article's « Tailles » tab. `setStockByColour` (`src/lib/catalogue/stock-by-colour.ts`) does it in **one transaction that locks the article row `FOR UPDATE`**, as every other write of its sizes does. The confirmation and the cancellation lock it `FOR SHARE`, so a confirmation in flight makes the conversion wait and sees what it booked, and a conversion in flight makes the confirmation wait and finds the old sizes archived (stock rule 3 refuses archived variants).
  - **Nothing may be out**: every active variant must have `availableQty = totalQty`, read under the lock and checked again in the `WHERE` clause of the archiving statement. Otherwise the conversion is refused (« stock-out ») and nothing changes. The same rule holds in both directions.
  - **The admin gives the quantities**: one per size and colour when turning on, one per size when turning off. No quantity is read and written back, and nothing is split or summed automatically: a size cannot be turned into colours by guessing. A size of the form must match the article's active sizes exactly (« sizes-changed » otherwise), and each colour must be one of the article's active colours.
  - **The old variants are archived, never deleted**, so past reservations still show their lines. They cannot be restored while the switch is on (079: a colourless variant of such an article is refused). Turning the switch off again brings the first colourless variants back, because the unique index (079) keeps one variant per size and colour for ever: a variant of that size and colour that already exists is made active again with the new quantity, with a relative update that keeps the pieces still out on it (« not-enough-available » when more are out than the quantity asked for).
  - **Colours**: a new variant takes a colour of the article that is active (036); the add form requires one and the server decides again. Removing a colour from an article stays refused while a variant, archived ones included, counts stock in it (079).
  - **The inventory import** never adds a size to an article that already exists (071), and reports every size of the file for an article that counts by colour, saying so.
- **Why**: turning a switch must not lose a reservation or invent stock. Locking the row is the lock every stock write already takes; the quantities come from the admin, who counted them.
- **Consequences**: an admin who wants to change the mode waits for the pieces to come back, or corrects the reservations first. The coach catalogue follows in the last task of the three released together; until it ships, the release is not made.

## 081 — A coach chooses a colour, then a size, on an article that counts per colour

- **Decision**: completes 079 and 080, which left the coach catalogue to this last task of the three released together. Partly supersedes 045 and 069 for an article with `stockByColour`; every other article behaves as before.
  - **The article screen** asks for a **colour**, then a **size**. Each colour shows its remaining and total quantity over all its sizes; each size of the chosen colour shows its own. A sold-out colour or size is shown as such and cannot be chosen. A single choice (one colour, then one size) is preselected as the only size is: the size already chosen is kept when the coach picks another colour that has it in stock. When the article's only size is « Sans taille », only the colour is asked. The basket line is the variant, so there is one line per size and colour, labelled « 10 ans · Rouge » (079).
  - **The colour filter** of such an article needs stock **in that colour**; with a size too, stock in that colour and that size. The list, its available count, the filter sheet's result count and the colour options all come from the same variant rule (`NOT m."stockByColour" OR v."colourId" = colour`), so they cannot disagree. A colour is offered when some listed article has stock in it. The size options are unchanged: a size is offered when any colour of an article has it in stock. An article without `stockByColour` keeps 045 and 069: it only needs the model to have the colour.
  - **No schema change**: the partial index of 069 still serves the join; the colour test reads the few in-stock variants of a model from the heap.
- **Why**: a coach wants the red one or the blue one, so the screen must say what is left in each, and a filter on red must not bring an article whose red is gone.
- **Consequences**: the three tasks (079, 080 and this one) are released together; until now nothing set the switch. Photos per colour stay out of scope. Unit, integration and end-to-end tests keep the choice screen, the filters, the counts and the booking of two colours of one size.

## 082 — Accept the session lookups of photo requests

- **Decision**: keep the access check of the photo route as it is (024): one Better Auth session lookup per photo request. Nothing is cached between requests.
- **Measured** (`docs/DEPLOYMENT.md` → Measuring a visit, 2026-12-26, invented data): a lookup is 2 queries and 942 bytes from the database. A first catalogue visit makes 30 lookups, 20 of them for photos; a repeat visit asks for no photo, because the browser keeps them.
- **Options**:
  1. **Accept the cost.** 30 coaches who each download 60 photos in two sizes make 3,600 photo requests: 3.4 MB of the 5 GB monthly transfer. Even 600 visits that each downloaded 30 photos again would use 17 MB. The lookups run while the visit already keeps the database awake, so they add next to no compute hours.
  2. **Better Auth's joins** (`advanced.database.joins`). Tried on 1.7.30 with our Prisma setup: still 2 queries and 942 bytes. It changes the second statement's form only, so it gains nothing without Prisma's `relationJoins` preview feature, which was not tried.
  3. **One access query for photos only**: a join of the session and its user was 1 query and 261 bytes, saving 681 bytes per photo request (2.5 MB a month at the figure above). It would be a second place that decides access, against 024, and would have to verify the signed cookie itself, against what Better Auth does.
- **Why**: the gain of option 3 is about 0.05 % of the transfer limit, and it costs a second access check to keep correct.
- **Consequences**: look again if Neon's transfer or compute passes a warning threshold and photo requests are the cause, or if photo requests grow by ten times. A public showroom's photos need no session, and are a separate choice.

## 083 — The rename's views are dropped first, the legacy category column in the next release

- **Decision**: the structure that 067 and 078 left for an earlier release goes in two releases. **This one** drops the four views (`CostumeModel`, `CostumeCategory`, `CostumeModelColour`, `Variant`) in `20261229000000_drop_costume_views`, and no statement of the app on `ArticleModel` reads or returns `category` any more: Prisma returns every column of a written row unless the query has a `select`, so `editModel`, `setStockByColour`, the photo swap and the inventory load's create now have one. `src/lib/catalogue/legacy-category-unused.integration.test.ts` records what they send. **The next one**, only once this one is on `main` and serving, drops the `ArticleModel_legacy_category` trigger, its function, the `category` column and the `Category` enum type, in that order, with `legacyCategory` and the enum in `prisma/schema.prisma`.
- **Why**: a release migrates while the previous one still serves. The release before this one updates articles with no `select`, so dropping the column now would break article edits until the new release is live, or until a fix if its deployment fails. The `CostumeModel` view selects the column, so the views go first anyway.
- **Consequences**: until the column is gone, a new write that returns an article needs a `select`. A release from before the article rename (078) can no longer run on the schema: its rollback needs a restored database branch.

## 084 — The catalogue's size and colour filters take several values

- **Decision**: supersedes « The colour filter chooses one colour, not several » of 033, and completes 045, 069 and 081. The size filter, single until now, changes the same way.
  - Inside one filter, any chosen value matches. Between filters all must match: (8 ans or 10 ans) and (red or pink), with the category and the search.
  - An article needs an active variant in stock in one of the chosen sizes, not in all of them. An article that counts by colour needs one variant in stock with both a chosen size and a chosen colour. Any other article needs one of the chosen colours, and stock in one of the chosen sizes.
  - The available count adds up the matching variants only. An article is listed once and each variant is counted once.
  - The address repeats the parameter (`?size=8&size=10&color=<id>&color=<id>`), without duplicates and in the filter's order. A value that is unknown or no longer offered is ignored on its own. A link with one value works as before.
  - The controls are checkboxes. « Toutes les tailles » and « Toutes les couleurs » clear their own filter. The filter badge counts the sizes as one filter and the colours as one.
  - A card names the size or the colour of its count only when exactly one is chosen.
- **Why**: a coach who dresses a team in 8, 10 and 12 years, or who would take red or pink, had to filter once per value and compare the lists from memory.
- **Consequences**: each filter is one `IN` condition of the same query, so no query is added per value and nothing is cached. The category stays single, and shades are still not grouped. Unit, integration and end-to-end tests keep the matching, the counts, the address and the keyboard use.

## 085 — The legacy category is dropped

- **Decision**: the second release announced by 083. `20261230000000_drop_legacy_category` drops the `ArticleModel_legacy_category` trigger, its function `article_model_category_from_legacy`, the `category` column and the `Category` enum type, in that order. `legacyCategory` and the enum leave `prisma/schema.prisma`. The migration has a 5 s lock timeout, like 078.
- **Why**: only releases from before 067 needed them. The release that serves while this migrates, v2026.12.6, neither reads nor returns the column (083).
- **Consequences**: `ArticleModel.categoryId` is the only category of an article, and nothing is left of what 067 and 078 kept for an earlier release. The rule of 083 that a write returning an article needs a `select` ends; the existing ones stay, because their callers use nothing of the row. An app rollback goes no further than v2026.12.6 without a restored database branch (`docs/DEPLOYMENT.md` → Rolling back). `src/lib/catalogue/drop-legacy-category-migration.integration.test.ts` checks that every article keeps its category, and that the trigger, the function, the column and the type are gone. It replaces the test of 083 that recorded the app's statements.
