# Etoile Gym: technical plan

## Goal and scope

Etoile Gym is an associative artistic gymnastics club in Calais, France. The project has two parts,
in one Next.js app:

1. A **committee portal**: private tools for the people who run the club. **This is built first.**
2. A **public showroom**: a presentation site for the club. **Later.**

The first portal app is **gala article inventory and reservation**.

- **In scope now**: sign-in and coach management, article catalogue, reservations, booking window,
  loan tracking, backups.
- **Out of scope now**: the public showroom, other portal apps, email sending, payments, offline
  mode, live push updates of stock. Stock per colour is in scope, for the articles that opt in
  (`docs/DECISIONS.md` → 079).

## Gala article app

### The problem

Over the years the club has collected about 60 article models (bottoms, tops, dresses and
jumpsuits). Each model comes in several sizes and quantities, for example red tutus, one size
(4–5 years), 29 items. The inventory lives in static PDFs, one page per model with a photo. Before
the end-of-year gala, about 30 coaches try to reserve articles for their teams at the same time.
The rule is first come, first served, but nothing prevents double booking, and nobody tracks what
was handed out or what came back.

### Users

- About 30 **coaches**, mostly on phones, not technical.
- 1 or 2 **admins** (article managers). An admin may also coach, so can be linked to teams and book like a coach (decision 049).
- Use is seasonal: heavy for a few weeks around the gala, almost idle the rest of the year.

### Features

| Feature | Behaviour |
| --- | --- |
| Catalogue | Models with photos; only in-stock models and sizes; filter by category, size and colour; search by name |
| Basket | A coach collects sizes and quantities from several models for one of their teams. Nothing is held until confirmation |
| Confirmation | Lines with enough stock are booked. A short line is not booked at all (no partial quantity) and stays in the basket with what is left |
| Booking window | An admin sets when booking opens and closes, and can close it at any time. The app stays online all year; only new bookings are time-boxed |
| My reservations | Until checkout, a coach can cancel a reservation, remove one line or change a line's quantity. Cancelling, removing and lowering work even after the window has closed; a raise needs it open (062) |
| Loan tracking | Each reservation goes through reserved → checked out → returned. At return, the admin records the quantity returned on each line |
| Catalogue admin | Add, edit and archive models, sizes, quantities and photos |
| Colours admin | Create colours, rename them, change their swatch and order, deactivate and reactivate them |
| Coach admin | Add accounts with a name, email and role; edit, deactivate and reactivate them; create activation and reset links to send |

### Sizes and colours

Sizes are a fixed list per size type (`docs/DECISIONS.md` → 035). `AGE` holds whole years from 2
to 16 (« 7 ans ») and a few ranges (« 10-12 ans », 072), `LETTER` XS to 3XL, `NUMBER` the even numbers from 32 to 50, `ONE_SIZE` two values,
adult and child (« TU adulte », « TU enfant »), `CUSTOM` one value (« Sur mesure ») and `NONE` one value (« Sans taille »). Every
variant has a size: there is no colour type. A variant stores its `sizeValue`, its `sizeType` and a
`sortOrder`; the French label is derived by `src/lib/catalogue/sizes.ts`, never stored. A size value
is unique per model. The forms pick the type, then a value of that type's list; changing the type
resets the value. A new variant's default order is the value's position in the list, and an admin
can still change it.

A **colour** belongs to the article model, whatever its sizes (`docs/DECISIONS.md` → 045): a model
has zero, one or several, through `ArticleModelColour`. Colours are rows of a list admins keep
(`docs/DECISIONS.md` → 036): a French name, a `#rrggbb` swatch, a sort order and a deactivation
date; a colour is never deleted while a model has it. The model forms and the filter read the active
colours from the database, in their sort order; a deactivated colour stays on the models that have
it and can only be removed from them, never newly added. The catalogue shows only models with an
active size in stock and offers only in-stock sizes; its colour filter offers the active colours of
those models. The size and colour filters each take several values (`docs/DECISIONS.md` → 084): any
of them matches, and both filters must match. Selected colours list the models that have one of them
and count their in-stock variants; with sizes too, the model must have such a colour and stock in
one of those sizes, and the count follows the variants of those sizes. The migration starts the list
with the 17 colours the fixed list held; the seed only links its models to them.

An article can also opt in to **stock per colour** (`ArticleModel.stockByColour`, false by default;
`docs/DECISIONS.md` → 079, which partly supersedes 045). A variant (`Variant`) then carries one
of the article's colours (`colourId`), so stock is counted per size and colour: a scrunchie in red
and in blue are two variants with their own counts. A size is unique per model **and colour**; two
colourless variants of one size are still refused. The basket, the confirmation, the cancellation and
the return already work per variant, so their stock rules do not change. A variant's label adds its
colour on every screen: « 10 ans · Rouge », and only « Rouge » for « Sans taille ». A coach chooses a colour, then a size (`docs/DECISIONS.md` → 081); the catalogue's colour filter needs stock in a chosen colour.
The code, not the
database, enforces that a variant has a colour when and only when its article counts by colour, and that
it is one of the article's; an archived variant may have none. An admin turns the switch on or off from
the article (`docs/DECISIONS.md` → 080): one transaction that locks the article row, refused while
anything is reserved or checked out, that archives the old variants and creates the new ones with the
quantities the admin gives.

### Lists and pagination

Every list loads by pages (`docs/DECISIONS.md` → 044), because the database and the photos share
Neon's transfer limit (032). A page holds 20 rows. A list orders by columns that do not change under
a row, then by its `id`, and reads one row more than it shows to know whether another page exists.
The shared cursor, page parsing and `take + 1` slice live in `src/lib/core/pagination.ts`; a list
adds an index that matches its order and cursor. The catalogue reads the page, its filters and its
search in the database, and its size and colour options from the whole catalogue. The address holds
the filters, the search and `p`, the number of loaded pages, so a reload or a return from a detail
page rebuilds the same list; the client appends the next pages with a skeleton, an inline retry and
a « Voir plus » link that works without JavaScript. Nothing is cached: stock is read at request
time, and a change to it is never cached or optimistic.

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router) |
| Language | TypeScript, strict mode |
| UI | shadcn/ui and Tailwind CSS |
| Linter and formatter | Biome |
| ORM | Prisma |
| Database | PostgreSQL: Docker locally, Neon in production |
| Authentication | Better Auth, email and password |
| Validation | Zod |
| Photo storage | S3 API, behind one interface: Neon Object Storage in production, a local S3 server in development and CI |
| Unit and integration tests | Vitest |
| End-to-end tests | Playwright |
| Git hooks | Husky |
| Package manager | pnpm |
| Hosting | Vercel, for a trial year |
| CI | GitHub Actions |

Pin the latest stable versions when scaffolding, and read the installed version's documentation
before using an API.

## Local development

- Docker Compose runs PostgreSQL; the app runs with `pnpm dev`.
- With photos (T007), Docker Compose and CI also run an S3-compatible server, with separate buckets
  for development and tests (`docs/DECISIONS.md` → 032).
- Configuration comes from an untracked `.env` file, described by `.env.example` and checked by a
  Zod schema at start.
- `pnpm db:seed` loads the 15 models of the mock and three invented coaches, only into the local
  database that `pnpm db:up` has marked (decision 028).
- End-to-end tests have their own database, emptied before each run; integration tests have another.
- No external account is needed to develop or test.

## Testing

The effort goes where a bug costs the most: stock and access.

- **Coverage**: at least 80% (statements, branches, functions, lines) on business logic and Server
  Actions, **in each file**. No global target on presentation components. The measured files are
  `src/lib/` and Server Action files (`actions.ts`, `*.actions.ts`).
- **Server Actions**: tests for the success case, invalid input, a missing or wrong role, and at
  least one edge case.
- **Concurrency**: tests run simultaneous operations against a **real PostgreSQL** and check that
  no variant is overbooked or restored twice. Mocks cannot prove this.
- **End to end**: the key journeys (activate an account and sign in; book a basket, including a
  short line; cancel; check out and return; admin edits the catalogue), on a desktop browser, a
  360 px phone and WebKit, the engine of iPhone browsers.
- **CI**: Biome, type check, Vitest with coverage, Playwright and build must pass before a merge.

## Data model

Names are indicative; the authentication tables follow Better Auth.

| Entity | Main fields |
| --- | --- |
| `User` | name, email (unique), role (`ADMIN`, `COACH`), deactivation date, teams (coaches and admins) |
| `Team` | name (unique ignoring case and accents), deactivation date; many-to-many with accounts |
| `Colour` | French name (unique ignoring case and accents, at most 50 characters), `#rrggbb` swatch, sort order, deactivation date; never deleted while an article model or a variant has it |
| `ArticleCategory` | French name (unique ignoring case and accents, at most 50 characters), symbol (one emoji), sort order, deactivation date; never deleted while an article model has it (`docs/DECISIONS.md` → 067) |
| `ActivationToken` | user, token hash, expiry, date used |
| `ArticleModel` | name, category (required foreign key to `ArticleCategory`), photo key, stock-by-colour flag (false by default), archive date, colours (rows of `Colour`); the legacy `category` enum column stays until a later release drops it |
| `Variant` | model, `sizeValue` (fixed list of its type, required), `sizeType`, optional colour (foreign key to `Colour`, deletes restricted; set when the model counts by colour), `sortOrder`, `totalQty`, `availableQty`, archive date; a size is unique per model and colour, colourless variants included (`NULLS NOT DISTINCT`) |
| `ArticleModelColour` | model, colour (foreign key, deletes restricted); at most once per model |
| `BookingWindow` | single row: `opensAt`, `closesAt`, `closedAt` (closed by an admin) |
| `Reservation` | coach, team (foreign key), team name at booking time (snapshot), status, submission id (unique per coach), confirmation result, status dates, admins who checked out and recorded the return |
| `ReservationLine` | reservation, variant, quantity, returned quantity, removal date |

The tables are `ArticleCategory`, `ArticleModel`, `ArticleModelColour` and `ArticleVariant` (the model
`Variant`). The views under the old `Costume…` names and `Variant`, which kept the previous release
running through the rename, are dropped (decisions 078 and 083).

The database enforces the stock, quantity, status, booking window and uniqueness rules. No record
with history is removed by a cascade: only a variant's sign-in data and a model's colour links go
with their row. Decision 028 lists what it enforces, and what is left to the code; 045 changes the
colour links.

- Reservation status: `RESERVED` → `CHECKED_OUT` → `RETURNED`, or `RESERVED` → `CANCELLED`.
- Booking is open when an admin has not closed it and `opensAt` ≤ now < `closesAt`.
- Models, variants, teams, colours and users with history are archived or deactivated, never deleted.
- Teams are a list kept by admins, with several accounts each; an account has several teams.
  Admins attach accounts from the team's own screen, and the basket offers only the
  signed-in account's own active teams (decision 049). The account never types a team name.
- A reservation stores the team and a copy of its name, so renaming or deactivating a
  team does not rewrite past reservations.
- There is no season entity: reservations are dated, and one booking window is enough.

## Stock rules

`totalQty` is what the club owns. `availableQty` is what can be booked. Their difference is what is
reserved or checked out.

1. A database check enforces `0 <= availableQty <= totalQty`. Prisma cannot declare it, so it is
   written in a SQL migration.
2. **Never read a quantity and write it back.** Stock changes are relative updates with their
   condition in the `WHERE` clause.
3. **Confirmation** is one transaction. The booking window is checked inside it. Each line is a
   conditional decrement (`availableQty >= n`, model and variant not archived); a line that updates
   no row is reported as short. If no line succeeds, no reservation is created.
4. Every operation that updates several variants does so **in variant id order**, to avoid
   deadlocks.
5. **Submission id**: the phone creates one per basket submission and keeps it until it receives a
   result. A repeat returns the stored result of the first reservation instead of booking again. A
   submission that booked nothing stores nothing and may be evaluated again. Lines left in the
   basket are sent later under a new id.
6. **Status changes** are conditional on the expected current status. Removing a line, cancelling,
   checking out and returning first update the reservation row with that condition, which locks it,
   and only then touch stock. Stock is never restored twice.
7. **Cancel or remove a line**: `availableQty` goes up by the quantity. Removing the last line
   cancels the reservation.
8. **Return**: one return closes the reservation. On each line, `availableQty` goes up by the
   returned quantity and `totalQty` goes down by the rest (missing or damaged). An admin fixes a
   repair or a mistake by adjusting stock.
9. **Admin quantity edit**: the difference is applied to both quantities, and rejected if
   `availableQty` would drop below 0. A form opened earlier must not overwrite newer stock.
10. **No optimistic UI** for these operations: the screen shows the server's result.
11. **Change a reserved line's quantity** (docs/DECISIONS.md → 062): one transaction that locks the
    reservation first, then a relative update. Lowering puts the difference back, whatever the booking
    window says. Raising books the difference under the same checks a confirmation makes: booking
    open, the team still the coach's and active, the article not archived, within the stock — each
    check inside the transaction, each refusal naming the one that failed. The minimum is 1;
    removing the line is the separate action for 0.
12. **Change how an article counts its stock** (docs/DECISIONS.md → 080): one transaction that locks
    the model row `FOR UPDATE`, like the confirmation's `FOR SHARE` that it waits for or is waited for
    by. Every active variant must have `availableQty = totalQty`. The old variants are archived, the new
    ones created with the quantities the admin gives; nothing is read and written back.

## Users and permissions

| Action | Coach | Admin |
| --- | --- | --- |
| Browse the catalogue | yes | yes |
| Book while the window is open | yes | yes |
| See, cancel and edit own reservations before checkout | yes | yes |
| See all reservations, cancel any before checkout, check out, record returns | no | yes |
| Manage the catalogue, colours, the booking window, teams and accounts | no | yes |
| Book for one of their own teams | yes | yes, once linked to a team |

Nothing is visible without signing in, except the sign-in and activation screens. Every Server
Action, route handler and page checks the session, that the account is active, and the role, on the
server, with one helper whose result is never cached (`docs/DECISIONS.md` → 024). Activation is the
one action without a session: the single-use token is the permission.

## Authentication

- Public sign-up is disabled. An admin creates the account with the coach's name and email.
- Only the authentication library's sign-in and sign-out endpoints are reachable
  (`docs/DECISIONS.md` → 023). New passwords have 12 to 128 characters and follow the strength
  rules of decision 070; existing shorter passwords can still sign in.
- The app then shows a **single-use activation link**, valid for 7 days, which the admin sends by
  any channel (for example WhatsApp). The coach chooses a password on it. No email service is used.
- A forgotten password uses the same link mechanism. Creating a new link cancels earlier ones. The
  old password and the open sessions stay until the new link is used.
- The app shows a new link once, with copy and share buttons, and never keeps it.
- The token is stored hashed. It is put in the URL fragment (`#…`), so it does not reach server
  request logs. It is consumed only when the form is submitted, because chat apps open links to
  build previews.
- Sessions use `HttpOnly`, `Secure` cookies and last 60 days from sign-in, without renewal, so
  phones stay signed in during the season. Deactivating an account, resetting its password or
  changing its email or role ends its sessions. A sign-in that overlaps a deactivation, a reset or a
  new email opens none either (`docs/DECISIONS.md` → 027). The role is not part of that: it is read
  on every request.
- A new email or role also cancels unused links. Deactivating also removes the password, so a
  reactivated account needs a new activation link.
- When someone stops being an active admin, every pending link of every account is cancelled: they
  could have kept any of them.
- Sign-in attempts are rate limited per client address (10, restarting after 60 quiet seconds),
  with counters in the database (serverless instances share no memory).
- A command run locally creates the first admin and prints its activation link. The last active
  admin (not deactivated, with a password) cannot be deactivated or demoted.

## Hosting and operations

Budget is zero.

This setup is a one-year trial. If the club approves the app, a production setup will be decided
then, most likely a VPS with the app and the database, and S3 storage for photos
(`docs/DECISIONS.md` → 032).

- **Vercel (Hobby)** for the app and **Neon (free plan)** for the database and the photos, all in
  Frankfurt, the only European region where Neon offers object storage.
- Vercel's Hobby plan is for non-commercial personal use. No official ruling was found for
  associations: settle this before going live (task H2).
- Neon free: 100 compute hours a month, 1 GB of database storage, and the database sleeps after
  5 idle minutes (checked in November 2026); 5 GB of object storage, and 5 GB of transfer a month
  shared by the database and the photos (checked in December 2026). Using up the transfer suspends
  the database. Check the current limits before relying on them. Photos are **not** stored in the
  database. The app uses the pooled connection; migrations and backups use the direct one.
- **Photos** live in a private bucket. Because they share the database's transfer, the app stores a
  thumbnail and a full photo, shows thumbnails in lists, and serves both from its own route, after
  checking access, so that browsers cache them (`docs/DECISIONS.md` → 032). Compare Neon's transfer
  figure with the estimate there after the first busy week.
- Preview deployments never use the production database or photo storage: only `main` deploys,
  and migrations run as the last step of the production build (`docs/DECISIONS.md` → 053). The
  setup, variables, migrations, first admin and rollback are in `docs/DEPLOYMENT.md`.
- **Backups**: during the season, a nightly job on the club's Synology NAS saves a `pg_dump` of the
  database and a copy of the photos, keeps several versions, and reports failures. It downloads only
  new or changed photos and builds the dated versions from its local copy. A restore is tested
  before the season. The job reads its secrets from an untracked file on the NAS.

## Security and the public repository

The repository is public so that GitHub Actions is free. The rules for contributors are in
`CLAUDE.md`. In addition:

- GitHub secret scanning and push protection are enabled; gitleaks runs in CI and before commits.
- CI uses a throwaway PostgreSQL with dummy credentials. It holds no production secret and never
  reaches the production database. Workflow permissions are read-only, and `pull_request_target` is
  not used.
- CI logs, reports, traces and screenshots can be downloaded by anyone: only fake data goes in.
- Production secrets live only in Vercel and on the NAS.
- The only personal data stored is the name and email of coaches and admins, and client IP
  addresses in the sign-in rate-limit counters. Sessions keep no IP address or browser name.
  Old counters are removed during later sign-in activity, not on a schedule.
- Inventory PDFs and photos stay out of the repository. No stored photo shows a person: one that
  does is cropped, retaken or left out (`docs/DECISIONS.md` → 032).

## Design

- Mobile first, clean and sporty, friendly to non-technical users.
- The first UX mock, `docs/design/costumes/costumes-mock.html`, stays as the source of the
  development seed. For the look and the navigation, `docs/design/redesign/` replaces it (below).
- The theme uses the club's colours, white and blue, taken from its logo (`docs/DECISIONS.md` →
  022). They replace the purple of the mock and live as tokens in `src/app/globals.css`. The font
  is Inter, served by the app (`docs/DECISIONS.md` → 055).
- The look and navigation of the portal follow `docs/design/redesign/`: a four-tab bar on phones,
  Gestion in the account menu, a top bar and a Gestion side menu on computers (055). This plan
  and the glossary win where they differ.
- Text meets WCAG AA contrast (4.5:1 for small text).
- UI language: French.

## Roadmap

The first tasks were written in `docs/backlog/BACKLOG.md`, now a frozen record (`docs/DECISIONS.md`
→ 030); tasks are tracked as GitHub issues (`docs/DECISIONS.md` → 029).

| Milestone | Content |
| --- | --- |
| 1 — Foundation | Tooling, sign-in, coach accounts, first deployment |
| 2 — Inventory | Data model, catalogue admin, photos, PDF import, catalogue |
| 3 — Booking and loans | Booking window, reservations, basket, checkout, returns |
| 4 — Launch | Backups, load test, user guide, rehearsal |

## Later

### Other portal apps

To be defined: dashboard, member management, events and competitions, shared documents, internal
announcements. Keep the portal's navigation and permissions able to host more apps, without
building anything for them now.

### Public showroom

No sign-in. Sections to refine: home, about the club (history, values, coaches), disciplines, teams
and results, training schedule, news, contact and how to join. Audience: future members, parents,
the public and the local press. French, mobile first.
