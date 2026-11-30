# Backlog

**Frozen record** (`docs/DECISIONS.md` → 030). These tasks became GitHub issues, run with
fritz-factory (`docs/DECISIONS.md` → 029). GitHub is the source of truth and this file is no longer
edited. The tooling that read it, `pnpm issues:create`, is retired.

The sections below keep the format they were written in.

Each `## KEY — Title` section is one task. It becomes one issue, unless all its criteria are ticked.
The repository is public, so tasks must follow the rules of `CLAUDE.md`.

Format of a section:

- `milestone`: 1 to 4 (see "Roadmap" in `docs/TECHNICAL_PLAN.md`)
- `labels`: comma-separated. A task for an agent has exactly one `profile:` label, which picks the
  fritz-factory profile (`profile:light` for small mechanical work, `profile:standard` for normal
  work, `profile:critical` for complex or security-sensitive work). A task done outside
  fritz-factory, by a human or in an interactive session, has no profile and carries `agent:skip`.
- `depends`: comma-separated keys of issues that must be done first (or `none`)

Then the body: Context, Scope, Acceptance criteria (checkboxes), References.

Keys starting with `H` are human tasks.

Definition of done for every agent task: its acceptance criteria are met, its tests are merged with
it (see "Testing" in the plan), the checks pass, and no rule for the public repository is broken.

---

## H1 — Protect the public repository

- milestone: 1
- labels: agent:skip
- depends: none

### Context
The repository is public. GitHub can block many secrets before they are published.

### Scope
- Repository settings on GitHub.

### Acceptance criteria
- [x] Secret scanning and push protection are enabled.
- [ ] Workflow permissions default to read-only, and workflows from outside contributors need approval.
- [ ] The main branch is protected: changes arrive through pull requests.

### References
- docs/TECHNICAL_PLAN.md → Security and the public repository

---

## T001 — Scaffold the project and tooling

- milestone: 1
- labels: profile:standard
- depends: none

### Context
There is no application code yet.

### Scope
- Next.js 16 (App Router), strict TypeScript, Tailwind CSS, shadcn/ui, Biome, Husky, Vitest, Playwright, Prisma, Zod, pnpm.
- PostgreSQL for local development with Docker Compose.
- CI with GitHub Actions.

### Acceptance criteria
- [x] `pnpm dev` serves a minimal French home page, and `pnpm build` completes with no error.
- [x] `pnpm check` (Biome), `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass, with at least one smoke test each for Vitest and Playwright.
- [x] `tsconfig.json` has `strict: true`; Biome rejects explicit `any`; ESLint and Prettier are not installed.
- [x] shadcn/ui is initialised, with `components.json` at the root.
- [x] `docs/` and `.claude/` are excluded from Biome and `tsc`.
- [x] Docker Compose starts PostgreSQL; Prisma connects to it and a migration command works.
- [x] `.env.example` holds placeholders only, and a Zod schema validates the environment at start.
- [x] Vitest enforces 80% coverage (statements, branches, functions, lines) on business logic and Server Actions, and has a separate way to run tests against a real PostgreSQL.
- [x] The pre-commit hook blocks a commit that fails Biome or contains a secret found by gitleaks.
- [x] CI runs on pull requests and the main branch: secret scan, Biome, type check, Vitest with coverage (with a PostgreSQL service), Playwright and build.
- [x] CI uses only dummy credentials and no production secret, declares read-only permissions and does not use `pull_request_target`.
- [x] `CLAUDE.md` lists the commands and the current state; the files that Next.js generates for agents are committed.

### References
- docs/TECHNICAL_PLAN.md → Tech stack, Local development, Testing, Security and the public repository

---

## T002 — Sign-in, roles and portal shell

- milestone: 1
- labels: profile:critical
- depends: T001

### Context
Nothing in the portal is visible without signing in.

### Scope
- Better Auth with email and password, the `ADMIN` and `COACH` roles, sessions.
- A command that creates the first admin, and the page where an activation link sets the password.
- The French, mobile-first portal layout and navigation, in the club's colours (`docs/DECISIONS.md` → 022).

### Acceptance criteria
- [x] Public sign-up is disabled, including through the authentication library's own endpoints.
- [x] A local command creates an admin and prints a single-use activation link valid for 7 days. It never runs in CI, and no real email is committed.
- [x] The token is stored hashed, travels in the URL fragment, and is consumed only on form submit: opening the link twice without submitting keeps it valid.
- [x] A used, expired or unknown link is rejected with a clear French message. Two simultaneous submissions of one link set the password only once.
- [x] A user can sign in and out; session cookies are `HttpOnly` and `Secure` in production, and a phone stays signed in for several weeks.
- [x] Sign-in attempts are rate limited, with counters in the database.
- [x] One server-side helper checks session, active account and role. Every protected page and Server Action uses it, and tests show that a coach and a visitor are refused admin actions.
- [x] `/` leads to sign-in or to the portal. The navigation shows the admin area to admins only and can host more apps later.
- [x] No password, token or connection string appears in logs.

### References
- docs/TECHNICAL_PLAN.md → Authentication, Users and permissions
- docs/DECISIONS.md → 003, 004

---

## T003 — Manage coach accounts

- milestone: 1
- labels: profile:critical
- depends: T002

### Context
Admins decide who can sign in, and no email service is used.

### Scope
- Admin screens to add, edit, deactivate and reactivate accounts, and to create activation and reset links.

### Acceptance criteria
- [x] An admin adds an account with name, email and role. Emails are unique, ignoring case.
- [x] Creating a link cancels the earlier ones. Setting a password through a reset link ends the user's sessions.
- [x] The list shows each account as waiting for activation, active or deactivated.
- [x] Deactivating ends the user's sessions at once and blocks sign-in and unused links. Accounts are not deleted.
- [x] The last active admin cannot be deactivated or demoted.
- [x] A coach cannot call any of these actions.

The check of the link's copy and share buttons on a real phone moved to H5 (`docs/DECISIONS.md` → 029).

### References
- docs/TECHNICAL_PLAN.md → Authentication

---

## H2 — Create the hosting accounts and settle the terms

- milestone: 1
- labels: agent:skip
- depends: none

### Context
Hosting must cost nothing. Vercel's Hobby plan is for non-commercial personal use, and no official ruling was found for associations.

### Scope
- Vercel and Neon accounts and settings.

### Acceptance criteria
- [ ] You have decided that the club's use fits Vercel Hobby, ideally with Vercel's written confirmation. If it does not, a new decision records the replacement before T004.
- [ ] A Vercel project is linked to the repository, and a Neon project exists in a European region.
- [ ] Production secrets are set in Vercel only.
- [ ] Preview deployments do not receive the production database or secrets, in particular those of pull requests from forks.

### References
- docs/TECHNICAL_PLAN.md → Hosting and operations
- docs/DECISIONS.md → 013

---

## T004 — First production deployment

- milestone: 1
- labels: agent:skip
- depends: T002, H2

### Context
Deploying early exposes hosting problems while the app is small. It is done in an interactive
session, not by fritz-factory: its criteria need the live deployment.

### Scope
- Production configuration for Vercel and Neon, database migrations and a deployment guide.

### Acceptance criteria
- [ ] The main branch deploys to production, and sign-in works there.
- [ ] The app uses Neon's pooled connection; migrations use the direct one and run as a defined step of the deployment. A failed migration stops it.
- [ ] Functions run in the European region nearest to the database.
- [ ] Preview deployments cannot reach the production database.
- [ ] A check on the deployment shows that Vercel overwrites an `x-forwarded-for` header sent by a client: the sign-in rate limit trusts it.
- [ ] The first sign-in after the database has slept shows a loading state and succeeds.
- [ ] A guide in `docs/` covers setup, variable names (no values), migrations, creating the first admin and rolling back.

### References
- docs/TECHNICAL_PLAN.md → Hosting and operations
- docs/DECISIONS.md → 023

---

## T005 — Costume data model and seed

- milestone: 2
- labels: profile:critical
- depends: T002

### Context
The data model must make overbooking impossible.

### Scope
- Prisma models for costume models, variants, the booking window, reservations and lines.
- A development seed.

### Acceptance criteria
- [x] The schema follows "Data model", with indexes for the planned queries and uniqueness of the variant label per model and of the submission id per coach.
- [x] A SQL migration enforces `0 <= availableQty <= totalQty` and positive line quantities; a test on PostgreSQL shows that a violation is rejected.
- [x] A returned quantity, when set, is between 0 and the line quantity, enforced by the database.
- [x] Records with history cannot be deleted by a cascade.
- [x] The seed loads the mock's 15 models and their sizes with the right quantities and size types, plus invented `@example.com` users. It can run twice without duplicates and refuses to run in production.

### References
- docs/TECHNICAL_PLAN.md → Data model, Stock rules, Sizes
- docs/design/costumes/costumes-mock.html

---

## T006 — Manage the catalogue

- milestone: 2
- labels: profile:standard
- depends: T002, T005

### Context
Admins maintain models, sizes and quantities.

### Scope
- Admin screens to add, edit and archive models and variants. Photos come in T007.

### Acceptance criteria
- [ ] An admin can create and edit a model (name, category) and its variants (label, size type, order, quantity).
- [ ] A quantity edit is applied as a difference to total and available, and rejected with a clear message if available would drop below 0.
- [ ] A test shows that saving a form opened before a reservation does not erase that reservation's effect on stock.
- [ ] A model or variant with history is archived instead of deleted, and can be restored.
- [ ] Each variant shows total, available and the quantity out on reservations.
- [ ] Invisible characters are removed from names and size labels before they are saved, labels take the one spelling of decision 028, and a blank name or label is rejected.
- [ ] Adding the label of an archived variant of the same model is refused, with a message that offers to restore it. Archiving a model leaves its variants as they are.
- [ ] Tests on a real PostgreSQL run quantity edits at the same time as other stock changes: no change is lost, and total minus available still equals the quantity out on reservations.
- [ ] A coach cannot call any of these actions.

### References
- docs/TECHNICAL_PLAN.md → Stock rules, Users and permissions
- docs/DECISIONS.md → 012, 028

---

## T007 — Costume photos

- milestone: 2
- labels: profile:standard
- depends: T004, T006, H3

### Context
Coaches choose costumes from photos. Photos must stay out of the database and the repository.

### Scope
- A storage interface (Vercel Blob in production, local files in development) and photo upload in the catalogue admin.

### Acceptance criteria
- [ ] Before building, the current free limits of the storage are recorded in the pull request, and the privacy of the photos is settled (see H3). If public URLs are not acceptable, stop and record a new decision.
- [ ] An admin can add, replace and remove a model's photo from a phone.
- [ ] The server accepts only image files up to a stated size, checks their content, resizes them and removes their metadata, including location. Common phone photos upload successfully despite the host's request size limit.
- [ ] Replaced and removed photos are deleted from storage.
- [ ] Development and CI need no external account.
- [ ] Local uploads are ignored by git.

### References
- docs/TECHNICAL_PLAN.md → Tech stack, Security and the public repository
- docs/DECISIONS.md → 014

---

## H3 — Provide the inventory PDFs

- milestone: 2
- labels: agent:skip
- depends: none

### Context
The real inventory is in PDFs, one page per model with a photo. They must not be committed.

### Scope
- Put the PDFs in the ignored import folder (`import/`) on your computer.
- Check the photos.

### Acceptance criteria
- [ ] The PDFs are in `import/`, and `git status` does not show them.
- [ ] You have checked whether photos show children or other people. If they do, a decision records whether they are used, cropped or retaken, and how they are protected.

### References
- docs/TECHNICAL_PLAN.md → Security and the public repository

---

## T008 — Import the inventory

- milestone: 2
- labels: agent:skip
- depends: T007, H3

### Context
About 60 models should not be typed in by hand. This task needs the PDFs on the machine that runs it. A worktree does not contain ignored files, so ask for their location. It is done in an
interactive session, not by fritz-factory: the photos may show people, and the result needs a
review.

### Scope
- A script that turns the PDFs into a data file and photos for review, and a second step that loads them.

### Acceptance criteria
- [ ] Extraction writes a readable data file and the photos under `import/`, and lists the pages it could not read with certainty.
- [ ] The data file can be corrected by hand and is validated before loading, with clear errors.
- [ ] Loading has a dry run, and running it twice creates no duplicate and does not reset the stock of existing variants.
- [ ] Loading into production is a deliberate local command.
- [ ] Invisible characters are removed from names and size labels before they are written, and labels take the one spelling of decision 028.
- [ ] Costume names are not unique, so how a second run recognises a costume it already added is chosen and recorded as a new decision.
- [ ] Only the script and tests with invented sample data are committed: no PDF, photo or data file.
- [ ] After your review, every model of the PDFs is in the app or listed as left out with the reason.

### References
- docs/DECISIONS.md → 015, 028

---

## T009 — Browse the catalogue

- milestone: 2
- labels: profile:standard
- depends: T002, T005

### Context
Coaches look for costumes on their phones.

### Scope
- Catalogue list and model detail with availability.

### Acceptance criteria
- [ ] Models show photo (or a placeholder), name, category and available quantity.
- [ ] Filters by category, size and availability combine with a search by name that ignores case and accents.
- [ ] With a size selected, only models offering it are listed, with the availability of that size. Sizes are grouped by type and ordered sensibly.
- [ ] The model detail shows each variant with its available and total quantity.
- [ ] Sold-out items are visibly different, and archived ones are hidden.
- [ ] Availability is read fresh when the page is loaded, not served from a stale cache.
- [ ] The screens work on a 360 px wide phone, with loading skeletons, an empty state and an error state.

### References
- docs/TECHNICAL_PLAN.md → Gala costume app, Design
- docs/design/costumes/README.md

---

## T010 — Booking window

- milestone: 3
- labels: profile:standard
- depends: T002, T005

### Context
Booking opens at an announced time, while the app stays online all year.

### Scope
- Admin settings for the window, its status for everyone, and one server function that says whether booking is open.

### Acceptance criteria
- [ ] An admin sets opening and closing dates and times in Paris time, and can close or reopen at once.
- [ ] The closing time must be after the opening time.
- [ ] Coaches see whether booking is not yet open (with the opening time), open (with the closing time) or closed.
- [ ] One server function decides, using server or database time, never the phone's clock. It can be used inside a transaction.
- [ ] Used inside a transaction, the function locks the booking window row, so a change by an admin waits for that transaction to end. A test on a real PostgreSQL shows it.
- [ ] Tests cover the boundaries and the March and October time changes.

### References
- docs/TECHNICAL_PLAN.md → Data model
- docs/DECISIONS.md → 011, 028

---

## T011 — Reservation engine

- milestone: 3
- labels: profile:critical
- depends: T010

### Context
About 30 coaches book at the same moment. This is the core of the app.

### Scope
- The Server Action that confirms a basket, with its tests. The basket screen is T012.

### Acceptance criteria
- [ ] The input is a team or show, a submission id and lines with positive whole quantities, each variant appearing once. Invalid input is rejected.
- [ ] Rules 1 to 5 of "Stock rules" are followed.
- [ ] A line with too little stock, or archived, is not booked at all, and the result gives what is left. The other lines are booked.
- [ ] If nothing can be booked, no reservation is created and the result says why for each line.
- [ ] Outside the booking window nothing is booked, for admins too.
- [ ] The reservation belongs to the signed-in user; no user id is taken from the input.
- [ ] A repeated submission id, including two calls at the same moment, books once and returns the same result.
- [ ] Two identical calls wait for each other before either touches stock, for example on an advisory lock on the coach and the submission id: the second never answers that everything is short. The unique submission id is only the last barrier.
- [ ] The booking window row and each line's model row stay locked until the transaction ends (the model row with `FOR SHARE`, before the stock update), so closing the window or archiving a model meanwhile waits. Tests on a real PostgreSQL show both.
- [ ] Tests on a real PostgreSQL run at least 30 simultaneous confirmations for the same scarce variants, in different line orders: no overbooking, no deadlock error shown to a user, and the booked quantities match the stock removed.

### References
- docs/TECHNICAL_PLAN.md → Stock rules
- docs/DECISIONS.md → 006, 007, 028

---

## T012 — Basket and confirmation

- milestone: 3
- labels: profile:standard
- depends: T009, T011

### Context
Coaches collect costumes from several models, then confirm once.

### Scope
- Adding to the basket, the basket screen and the confirmation result.

### Acceptance criteria
- [ ] From a model, a coach adds quantities per size. The basket survives a reload and is separate for each user on a shared phone.
- [ ] The screens say clearly that the basket holds no stock.
- [ ] The basket shows current availability and warns about lines that exceed it. The team or show is required, with the coach's earlier entries suggested.
- [ ] Confirmation waits for the server, cannot be sent twice by double tap, and shows what was booked and what was not.
- [ ] Booked lines leave the basket; short lines stay with what is left, so the coach can adjust and confirm again.
- [ ] After a lost connection, retrying keeps the same submission id and cannot book twice, even if the basket was edited meanwhile: the first result is shown and the basket updated from it.
- [ ] When booking is not open, the basket can be filled but not confirmed, and says why.
- [ ] An end-to-end test covers a basket with a short line.

### References
- docs/TECHNICAL_PLAN.md → Gala costume app, Stock rules
- docs/DECISIONS.md → 005, 006, 008

---

## T013 — My reservations

- milestone: 3
- labels: profile:critical
- depends: T012

### Context
Coaches check their bookings and free what they no longer need.

### Scope
- The list of one's own reservations, cancellation and line removal.

### Acceptance criteria
- [ ] A coach sees only their own reservations, with status, team or show, date and lines.
- [ ] While a reservation is `RESERVED`, the coach can cancel it or remove a line, after a confirmation step, even when booking is closed.
- [ ] Rules 4, 6 and 7 of "Stock rules" are followed. Removing the last line cancels the reservation.
- [ ] A coach cannot act on another coach's reservation, including by calling the action directly.
- [ ] Tests on a real PostgreSQL show that a double cancel, two removals of one line, or a removal racing with a checkout never restore stock twice.
- [ ] Cancelled reservations and removed lines stay in the history.
- [ ] After concurrent cancellations and removals, each variant's total minus available equals the quantity on the open lines (tested on a real PostgreSQL).

### References
- docs/TECHNICAL_PLAN.md → Stock rules
- docs/DECISIONS.md → 010, 028

---

## T014 — Manage reservations and check out

- milestone: 3
- labels: profile:standard
- depends: T013

### Context
At the handout, an admin needs to find what each team booked, quickly.

### Scope
- Admin list of reservations, checkout and cancellation.

### Acceptance criteria
- [ ] Reservations are grouped by coach and team or show, filtered by status, and searchable by coach, team or costume.
- [ ] A handout view lists what to give to one team, usable on a phone.
- [ ] An admin marks a reservation as checked out after a confirmation step; the date and the admin are recorded.
- [ ] An admin can cancel a `RESERVED` reservation, which restores stock.
- [ ] Rules 4 and 6 of "Stock rules" apply; a reservation changed meanwhile gives a clear message, with tests on a real PostgreSQL.
- [ ] A coach cannot call any of these actions.

### References
- docs/TECHNICAL_PLAN.md → Stock rules, Users and permissions
- docs/DECISIONS.md → 028

---

## T015 — Record returns

- milestone: 3
- labels: profile:critical
- depends: T014

### Context
Missing or damaged costumes must leave the stock.

### Scope
- The return form and its stock update.

### Acceptance criteria
- [ ] For a `CHECKED_OUT` reservation, the admin enters the quantity returned on each line, between 0 and the quantity booked.
- [ ] A summary of missing or damaged items must be confirmed. Leaving or dismissing the form changes nothing.
- [ ] Rules 4, 6 and 8 of "Stock rules" are followed, in one transaction.
- [ ] Recording a return twice, even at the same moment, changes stock once (tested on a real PostgreSQL).
- [ ] The reservation history shows the missing or damaged quantities, the date and the admin, and there is a list of all losses.
- [ ] Returned quantities are set only by a return, which sets one on every line that was not removed.
- [ ] After concurrent returns, each variant's total minus available still equals the quantity on the open lines (tested on a real PostgreSQL).
- [ ] An end-to-end test covers booking, checkout and a return with a missing item.

### References
- docs/TECHNICAL_PLAN.md → Stock rules
- docs/DECISIONS.md → 010, 028

---

## T016 — Backup and restore

- milestone: 4
- labels: profile:standard
- depends: T004, T007

### Context
The data must survive a mistake or the loss of a free-tier account.

### Scope
- Scripts for the Synology NAS and a restore guide. Scheduling them is H4.

### Acceptance criteria
- [ ] One script saves a `pg_dump` through the direct connection, with a client version matching the server, and a copy of the photos.
- [ ] It keeps a set number of dated versions, checks that each backup is usable and exits with an error on any failure.
- [ ] Secrets are read from an untracked file, and the script prints none. The committed files contain no NAS address or path.
- [ ] A guide explains installation on the NAS, failure notification, and restoring the database and photos.
- [ ] A test or documented run restores a backup of fake data into an empty database.

### References
- docs/TECHNICAL_PLAN.md → Hosting and operations

---

## H4 — Schedule the backups and test a restore

- milestone: 4
- labels: agent:skip
- depends: T016

### Context
A backup counts once it has been restored.

### Scope
- The NAS scheduled task.

### Acceptance criteria
- [ ] The nightly task runs during the season and tells you when it fails.
- [ ] A production backup has been restored into a separate database and checked.

### References
- The restore guide from T016

---

## T017 — Load test and user guide

- milestone: 4
- labels: profile:standard
- depends: T015

### Context
The rush happens once, at a known time. Test it before then.

### Scope
- A load test script and a short French guide.

### Acceptance criteria
- [ ] A script simulates 30 coaches confirming at the same moment against a chosen environment, using test accounts and test stock, and reports response times, errors and a stock consistency check.
- [ ] It refuses to target production unless explicitly asked, and cleans up its test data.
- [ ] No address or credential is committed.
- [ ] A French guide of about two pages covers coaches (activate, book, cancel) and admins (accounts, window, handout, returns), with screenshots of fake data.

### References
- docs/TECHNICAL_PLAN.md → Testing

---

## H5 — Rehearse before the gala

- milestone: 4
- labels: agent:skip
- depends: T008, T017, H4

### Context
Check the real setup with real people before booking opens.

### Scope
- A rehearsal on the deployed app.

### Acceptance criteria
- [ ] The load test passes on the deployed app, run when no real booking is open.
- [ ] A few coaches activate their account and book test items on their own phones, and their problems are fixed or filed.
- [ ] An admin does one checkout and one return.
- [ ] On a real phone, the app shows a new activation link with copy and share buttons that work. It cannot be shown again; a new one can be created.
- [ ] Test data is removed, stock matches the real inventory, and the real booking window is set.
- [ ] Free-tier usage on Vercel and Neon has been checked.

### References
- docs/TECHNICAL_PLAN.md → Hosting and operations
