# Deployment

How the portal runs in production: Vercel (Hobby) for the app, Neon (free plan) for the database
and, from T007, the photos. All of it is in Frankfurt. Why this setup was chosen: `docs/DECISIONS.md`
→ 013, 032 and 053. This guide gives variable **names** only: values live in Vercel, in Neon and in
your password manager, never in the repository, an issue or a chat.

## How a deployment works

- Work is merged into `dev`, the default branch. Only `main` deploys, and it changes only through a
  release (see "Releasing"): every push to it makes a production deployment. A push to any other
  branch, `dev` included, makes a Preview deployment that Vercel cancels before it builds ("Canceled by Ignored Build
  Step", from `git.deploymentEnabled` in `vercel.json`): CI checks those branches. So no preview is
  built, and none can reach the production database or photos. Canceled deployments still count
  towards the Hobby plan's deployment quota, so many pushes in a day can use it up.
- Vercel runs `node scripts/vercel-build.ts` (`buildCommand` in `vercel.json`). It:
  1. checks the settings, and stops when `VERCEL_ENV` is missing, or when a production build has no
     `MIGRATION_DATABASE_URL`, or when both URLs reach the same server, port, database and user;
  2. generates the Prisma client (`prisma generate`): Vercel restores `node_modules` from its cache
     and then skips `postinstall`, and the client in `src/generated` is not committed;
  3. builds the app (`pnpm run build`). The env check in `next.config.ts` stops a build that lacks
     a variable, so a deployment started by hand outside production, which gets no variables, fails;
  4. in production only, runs `prisma migrate deploy` over the direct connection, up to 3 times
     10 seconds apart: the connection that wakes a sleeping Neon database can fail (P1001).
- If any step fails, the deployment fails and the live one keeps serving. A build that fails leaves
  the database alone, because migrations run after the build.
- Functions run in `fra1` (Frankfurt), next to the Neon database (`regions` in `vercel.json`).

## Variables

| Name                     | Where                                         | What                                                                                     |
| ------------------------ | --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `DATABASE_URL`           | Vercel, Production only                       | Neon's **pooled** connection string (its host has `-pooler`). Used by the app.           |
| `MIGRATION_DATABASE_URL` | Vercel, Production only                       | Neon's **direct** connection string (no `-pooler`). Used by migrations only.             |
| `BETTER_AUTH_SECRET`     | Vercel, Production only                       | At least 32 random characters, used only here: `openssl rand -base64 32`.                |
| `BETTER_AUTH_URL`        | Vercel, Production only                       | The production address, an origin with `https://`, e.g. `https://<project>.vercel.app`. |
| `NEXT_PUBLIC_SENTRY_DSN` | Vercel, Production only                       | The Sentry DSN, from the EU project below (docs/DECISIONS.md → 073). Optional: without it nothing is reported. A DSN is not a secret, but mark it **Sensitive** anyway: the repository must never hold it. |
| `ENABLE_EXPERIMENTAL_COREPACK` | Vercel, Production only                 | `1`, so Vercel uses the pnpm version of `package.json`.                                  |

Set them in Vercel → Project → Settings → Environment Variables, each for **Production** only:
untick **Preview** and **Development**. The Preview environment must stay empty, so that a preview
made by hand cannot build. Mark the secrets **Sensitive**.

The settings check cannot tell the two database URLs apart once both are valid and different: if
they are swapped, the build passes and migrations go through the pooler. Copy each from Neon's
**Connect** dialog with the pooling toggle set as the table says.

`VERCEL_ENV` comes from Vercel: keep **Automatically expose System Environment Variables** ticked
on the same page.

## First setup

Done once, by someone signed in to the club's Vercel and Neon accounts.

### Neon

1. Create a project in **AWS Europe Central 1 (Frankfurt)**. A project's region cannot change, and
   it is the only European region with object storage.
2. Use the default branch (`production`) and database. Do not create Vercel preview branches: do not
   install the Neon integration's preview-branch option, because a branch copies the coaches' names
   and emails.
3. Click **Connect**: with **Connection pooling** on, copy the string for `DATABASE_URL`; with it
   off, the one for `MIGRATION_DATABASE_URL`. Store both in the password manager.

### Vercel

1. Import the GitHub repository `FritzDev/etoile-gym` as a new project. The framework is Next.js;
   leave the build settings empty, as `vercel.json` sets them.
2. Settings → Build and Deployment: Node.js **26.x** (the version of `.nvmrc`).
3. Add the variables above, Production only, before the first deployment.
4. Deploy `main` (the first release). In the deployment's build log, check that migrations ran
   (`Applying migrations over the direct connection`) and that the functions' region is `fra1`
   (Settings → Functions).
5. Settings → Deployment Protection: keep the default. Previews are off anyway.

### The first admin

Run `pnpm admin:create` on your computer, against production, with variables set in the shell for
one command so they win over your `.env` and never reach a file or the shell history:

```bash
read -rs MIGRATION_URL   # paste the direct connection string, then Enter; nothing is shown
DATABASE_URL="$MIGRATION_URL" BETTER_AUTH_URL="https://<project>.vercel.app" pnpm admin:create
unset MIGRATION_URL
```

The command shows the database and address it will change and asks for confirmation. It prints the
activation link once: open it on the production site and set the password. Do not run it in a
terminal that records its output (`docs/DECISIONS.md` → 025). Later admins and coaches are created
in the app.

### Loading the inventory

Once, after the release that has the « Sans taille » and age range sizes (`docs/DECISIONS.md` → 071 and 072). Extract and
review the data file first; `pnpm inventory:load` is a dry run against your local database, and
refuses a data file with a problem. Then, for production, set the database and all five storage
settings in one terminal, so none reaches a file or the shell history:

```bash
read -rs "DATABASE_URL?Direct database string: " && export DATABASE_URL
read -rs "STORAGE_ENDPOINT?Storage endpoint: " && export STORAGE_ENDPOINT
read -rs "STORAGE_REGION?Storage region: " && export STORAGE_REGION
read -rs "STORAGE_BUCKET?Bucket: " && export STORAGE_BUCKET
read -rs "STORAGE_ACCESS_KEY_ID?Key ID: " && export STORAGE_ACCESS_KEY_ID
read -rs "STORAGE_SECRET_ACCESS_KEY?Secret: " && export STORAGE_SECRET_ACCESS_KEY
pnpm inventory:load           # dry run: check the database and bucket it names
pnpm inventory:load --apply   # asks for "yes"
```

The prompts are zsh's. Close the terminal afterwards. Keep `import/inventory.json`.

## Releasing

`dev` collects the merged tasks; `main` is what runs in production (`docs/DECISIONS.md` → 054).

1. Check that `dev`'s latest CI run is green, and choose a moment when the club is not using the app
   heavily (not during a gala weekend).
   The release pull request skips its own jobs and takes its checks from that run
   (`docs/DECISIONS.md` → 075).
2. Open a pull request from `dev` to `main`, titled `release: vYYYY.MM.N` (for example
   `release: v2026.12.1`). Its description lists the issues it ships and the migrations it applies,
   counted from where the branches split, so a hotfix on `main` is not shown as removed:
   `git fetch origin && git diff --stat origin/main...origin/dev -- prisma/migrations`. Check that
   no migration removes what the release before it still reads (see Migrations).
3. Merge it with **Create a merge commit**, never squash or rebase: those give `main` commits that
   `dev` does not have, and the next release conflicts. The `main` ruleset allows only merge
   commits, so the other buttons are not offered (see "Branch rules").
4. Watch the production deployment: the build log shows the migrations, and the site signs in.
5. Optionally tag the merge commit:
   `git fetch origin && git tag v2026.12.1 origin/main && git push origin v2026.12.1`.

A release ships every migration merged since the last one, in one deployment: read them together.
Criteria that need the live deployment are checked after the release (see Work tracking in
`CLAUDE.md`).

**Hotfix**: a pull request from a branch of `main` to `main`, merged with a merge commit, then at once
a pull request from `main` to `dev` (merge commit too), so `dev` has the fix. `main` is not the
default branch, so the hotfix pull request closes no issue: put `Closes #N` in the `main` → `dev`
pull request, which does, or close the issue by hand once the fix is live.

**Security updates**: Dependabot targets `dev`, the default branch, so a merged security update is not
live until a release. Release it the same day: a release of `dev`, or a hotfix if `dev` holds work
that is not ready.

### Branch rules

Set once, by a repository admin: GitHub → Settings → Rules → Rulesets → New ruleset → **Import a
ruleset**, with `.github/rulesets/main.json`, then `.github/rulesets/dev.json` once `dev` exists.
They say:

- `main`: require a pull request and the CI checks; allowed merge method **Merge** only; block force
  pushes and deletion.
- `dev`: require a pull request and the CI checks; allowed merge method **Squash** only, as task
  pull requests have always been merged; block force pushes and deletion.

The CI checks are the four required job names of `.github/workflows/ci.yml`, from the GitHub Actions
app: the end-to-end shards report to a gate job named `Build and end-to-end tests`, which keeps that
required name. Renaming a job means updating both files and re-importing them. No one can bypass the
rules.

## Migrations

- Write them locally (`pnpm db:migrate --name …`), commit them, and merge into `dev`. The next
  release applies them in production; nothing else touches the production schema.
- The live deployment keeps serving while the next one migrates, and until it goes live. So a
  migration must keep working with the code of the release before it: add first, and remove only in
  a later **release**, not just a later task. A release bundles every task merged into `dev`, so a
  task that removes a column, table or value checks that the change it depends on is already on
  `main` (`git log origin/main -- prisma/migrations`); if it is not, it waits for the next release.
- A table or column is renamed in place, with a view under the old name for the release before
  (`docs/DECISIONS.md` → 078), and the view goes in a later release, merged only once `main` already
  serves code that no longer names it, as the views of the article rename did (083). Never merge a
  bare `RENAME`.
- A failed migration fails the deployment. Read the build log, then fix with a new migration. If a
  migration failed halfway, Prisma refuses the next ones until it is resolved:
  `prisma migrate resolve --rolled-back <name>` (or `--applied`) with the direct connection, as for
  the first admin.

## Rolling back

- **App**: Vercel → Deployments → the production tile → **Instant Rollback**. On Hobby it goes back
  to the previous production deployment only. After it, releases merged into `main` no longer go
  live on their own: once fixed, promote the new deployment (**Promote**, or `vercel promote <deployment>`).
- **Database**: migrations only go forward. To undo a schema change, merge a new migration. To undo
  lost or damaged data, restore the branch in Neon: the branch → **Backup & Restore** → restore
  from history. The free plan keeps about 6 hours (check the current figure). The restore
  overwrites the whole branch and keeps the old state as a `…_old_…` branch. It does not restore
  photos.
- An app rollback over a migration only works if the older code runs on the newer schema: the same
  rule as above.
- The views of the article rename are dropped (`docs/DECISIONS.md` → 083): a release from before the
  rename, which names the `Costume…` tables, cannot run on this schema. Roll back no further than
  the releases that name the `Article…` tables, or restore the database branch (above).
- The 067 category migration breaks that rule once this release has written costumes: the previous
  release reads the legacy `category` column as a required enum, and this release's writes leave it
  empty. No trigger can fill it back, because a costume may carry a category the old enum never had
  (docs/DECISIONS.md → 067). Restore the database branch (above) instead, taken before the release
  wrote anything.
- « Sans taille » sizes break it too (`docs/DECISIONS.md` → 072): once one is written, for example by
  loading the inventory, the release before cannot read it. Restore the database branch (above)
  instead, taken before the first one was written.
- Stock per colour breaks it too (`docs/DECISIONS.md` → 079): once an article counts its stock by
  colour and has a variant with a colour, the release before cannot see the colour, so it shows
  several variants of one size without telling them apart. Restore the database branch (above) instead,
  taken before the first colour variant was written.
- Beyond the restore window, use the nightly backup on the NAS (`docs/TECHNICAL_PLAN.md` → Hosting
  and operations).

## Photo storage (from T007)

Photos live in a private Neon Object Storage bucket, reached through the S3 API
(`docs/DECISIONS.md` → 032). Development and CI use SeaweedFS, pinned in `compose.yaml` and in
`.github/workflows/ci.yml`: its S3 API runs the same code as production, and its community edition
is still maintained, unlike MinIO's. Both only listen on `127.0.0.1`.

1. In the Neon project, on the `production` branch, create one bucket (Neon CLI:
   `neon buckets create <name>`). Keep it private.
2. Create a credential with `storage:read` and `storage:write` (**Connect** → **Storage**, or
   Settings → Credentials). The secret is shown once: put it straight into Vercel and the password
   manager. A credential works on the whole branch and its child branches, and cannot be limited to
   one bucket: create no child branch of `production`.
3. For the NAS backup, create a separate credential with `storage:read` only.
4. Add these variables in Vercel, **Production only**, marked Sensitive:

| Name                        | What                                                                      |
| --------------------------- | ------------------------------------------------------------------------- |
| `STORAGE_ENDPOINT`          | The branch's S3 endpoint, `https://…storage….neon.tech`, from **Connect** |
| `STORAGE_REGION`            | The short region, `eu-central-1`                                          |
| `STORAGE_BUCKET`            | The bucket's name                                                         |
| `STORAGE_ACCESS_KEY_ID`     | The credential's key ID                                                   |
| `STORAGE_SECRET_ACCESS_KEY` | The credential's secret                                                   |

These are the names the app validates and `.env.example` lists with the local server's fake values.
They do not name Neon, so another S3 provider needs only new values, and they avoid Vercel's reserved
names and the `AWS_*` variables Vercel itself sets in functions. Neon requires path-style addressing.
A missing setting stops the build and the app instead of falling back to local files.

On a development computer, `pnpm storage:up` starts the local server and creates the development and
test buckets. The test setup creates its own test bucket if it is absent.

Previews do not exist, and the Preview environment never gets these variables.

## Error reports (from T076)

Unhandled errors are reported to hosted Sentry, scrubbed to the kind of error and the route
(`docs/DECISIONS.md` → 073). Done once, by someone creating the Sentry organisation:

1. Create the Sentry organisation on the free **Developer** plan, in the **EU region** (Frankfurt):
   the region is chosen when the organisation is created, and it cannot move. Create one project
   for the app (Next.js) and take its DSN (**Settings → Client Keys (DSN)**). If the EU region is
   not offered on the free plan, stop and decide before merging anything that reports.
2. In **Project Settings → Alerts**, create an alert rule that emails the same **two people as the
   uptime alerts (T074)** when a new issue appears. The free plan has one member: that account
   reads the reports; the second person receives the alert emails only.
3. Keep **spike protection on** (Organisation Settings → Spike Protection): it is the account's own
   defence against a flood. The plan's per-key rate limits need a Business plan, so the app caps
   itself instead: 3 reports per error per loaded page, 300 a day per server instance.
4. Add the DSN to Vercel as `NEXT_PUBLIC_SENTRY_DSN`, **Production only**, marked **Sensitive**.
   Nothing else is needed: there is no auth token, because source maps are not uploaded
   (`docs/DECISIONS.md` → 073).

**What is sent, and who can read it.** Sentry (Functional Software, Inc.) in the EU receives, per
unhandled error: the error's kind (for example `TypeError`), the route without its query string,
and scrubbed stack frames. Never a message, a name, an email, a cookie, a header, a query string or
an activation token (`docs/DECISIONS.md` → 025). Nothing is sent at all when the DSN is absent —
development, tests, CI and the e2e build never report. Events are kept 30 days on the free plan
(check the current figure on Sentry's pricing page). One person has access: the club's Sentry
account; the two alert addresses receive emails. **Where to read reports:** sentry.io → the
organisation → the project → **Issues**.

**After the release that ships this**, verify on the production address: force one server error
(for example a page whose Server Action fails) and one browser error, and check that each produces
one clean report in **Issues**, with no message and no address in it. Keep the check's results in
the task's issue (#237).

## Uptime alerts

UptimeRobot watches the site from outside (`docs/DECISIONS.md` → 074). In its dashboard, two HTTP
monitors on the production address:

| Path                   | Interval |
| ---------------------- | -------- |
| `/api/health`          | 5 minutes |
| `/api/health/database` | 12 hours  |

Never shorten the second one: each call wakes the Neon database (see "Checks on the deployment").

**Who is alerted**: two people, by email: the holder of the UptimeRobot account and a second person
the club names. Their addresses are set in UptimeRobot only, never in this repository. Sentry's
alerts go to the same two.

**After changing the monitors or recipients**, force a failure: point a monitor at a path that does
not exist, check that both people get the email, then restore it.

**When an alert arrives**, check in this order:

1. Vercel: its status page, then the latest production deployment and the function logs (kept 1
   hour).
2. Neon, especially for `/api/health/database`: its status page, then the project's usage
   (compute hours and transfer; using up either suspends the database) and `DATABASE_URL`.
3. If the latest release caused it, roll back (see "Rolling back").

The database monitor runs twice a day, so a database outage can take up to 12 hours to be noticed
this way.

## Measuring a visit

`pnpm measure:visit` measures what one catalogue visit and one article screen cost. It runs on your
computer only, on invented data, and needs what the end-to-end tests need (`README.md`):
`pnpm db:up`, `pnpm storage:up`, a `.env` and `pnpm exec playwright install chromium`. It takes about
two minutes, builds the app and **drops the schema of the e2e database**, so do not run it beside
`pnpm test:e2e` on the same database. It prints the tables below and writes them, with the
catalogue's statements, to `measure-output/visit.json` (not committed).

How it measures (`measure/`):

- **Data**: 20 articles (the catalogue's first page), each with 4 sizes, 2 colours and an invented
  photo prepared as the app prepares an upload (about 18 KB for a thumbnail, 173 KB for a full
  photo), and one coach with one team.
- **Phone**: 360 × 740 pixels, Chrome's « Slow 4G » network, a processor four times slower. A cold
  visit starts signed in with an empty cache; a warm one repeats it in the same browser. The list is
  scrolled until every lazy photo has loaded.
- **Database**: the app reaches PostgreSQL through a counting proxy, which reads the wire protocol.
  A query is one statement run (`BEGIN` included); bytes are what the database sent back. This gives
  what a Prisma query log would, plus the bytes, with no change to the app. TLS and the cost of
  opening a connection are not counted, so Neon's transfer figure is higher.
- **Requests**: what the browser asked the app for, without the built files (`/_next/`), and without
  the photos it took from its cache. Each is at most one function invocation: Vercel can serve a
  static prefetch from its cache without one.
- **Session lookups**: the reads of the `Session` table. One photo request is then replayed alone,
  and so is each prefetch of the cold catalogue visit.

### Baseline (2026-12-26)

| Screen                                  | Queries | Database bytes | Session lookups | Page requests | Prefetches | Photo requests | Photo bytes |
| --------------------------------------- | ------: | -------------: | --------------: | ------------: | ---------: | -------------: | ----------: |
| Catalogue, cold cache                   |      74 |         43,160 |              30 |             1 |         11 |             20 |     368,162 |
| Catalogue, warm cache                   |      34 |         24,320 |              10 |             1 |         14 |              0 |           0 |
| Article tapped in the catalogue, cold   |      18 |          6,864 |               3 |             1 |          1 |              1 |     172,834 |
| Article screen loaded directly, cold    |      36 |         13,378 |               9 |             1 |          6 |              1 |     172,834 |
| Article screen loaded directly, warm    |      34 |         12,436 |               8 |             1 |          6 |              0 |           0 |

Function invocations are the three request columns added up, at most: 32 for a cold catalogue visit,
15 for a warm one, 3 for a tapped article, 8 and 7 for an article loaded directly. The number of
prefetches can differ by a few from one run to the next.

- **A first catalogue visit makes 30 session lookups**: 20 for the photos, 2 for the page and 8 for
  the prefetches. Each is **2 queries** (the session, then its user) and 942 bytes: together 60 of
  the 74 queries and 28 KB of the 43 KB.
- **A `<Link>` prefetch of a portal page can read the database.** The prefetch of a route's static
  outline (`next-router-prefetch: 1`) reads nothing. The prefetch of its App Shell
  (`next-router-prefetch: 3`), once per route, is rendered for the signed-in user: on the catalogue,
  4 routes, each 2 session lookups, 4 to 8 queries and 1.9 to 2.4 KB.

### Redoing the estimate of decision 032

Monthly transfer = database data + photos + backups.

- **Database data** = visits × screens per visit × bytes per screen. With 032's 600 visits and 20
  screens, and the largest repeat screen above (the warm catalogue, 24 KB) instead of the assumed
  100 KB: 0.29 GB instead of 1.2 GB.
- **Photos** = coaches × photos × (thumbnail + full photo), each downloaded once from storage. With
  30 coaches, 60 photos and the sizes above (18 + 173 KB): 0.34 GB. For real sizes, divide the
  bucket's stored bytes by its number of photos.
- **Backups**: 032's 0.5 GB, not measured.

Total: about **1.1 GB a month**, against 2.1 GB in 032. The session lookups of 3,600 photo requests
are 3.4 MB of it. The admin screens and the reservations were not measured, and database bytes grow
with the data (the catalogue's filters read every article), so measure again when the catalogue or
the screens change a lot, and compare with Neon's own figure.

## Monthly usage check

Once a month, and after the first busy week of a booking window, open the Neon console: the
**Projects** page shows compute, storage and network transfer; the bucket's page shows the stored
photos. Judge a month still running by its pace (used ÷ days elapsed × days in the month). Limits of
the free plan, from <https://neon.com/docs/introduction/plans>, checked on 2026-12-26:

| Limit (per project)                      | Value                      | Warning at | Act at | When it is used up                                  |
| ---------------------------------------- | -------------------------- | ---------- | ------ | --------------------------------------------------- |
| Compute                                  | 100 CU-hours a month       | 50         | 80     | The database is suspended until the next period     |
| Public network transfer, database+photos | 5 GB a month               | 2.5 GB     | 4 GB   | The database and photos are suspended (HTTP 402)    |
| Database storage                         | 1 GB                       | 0.5 GB     | 0.8 GB | Writes that need space fail                         |
| Object storage                           | 5 GB                       | 2.5 GB     | 4 GB   | Not documented for the photos                       |

The database also sleeps after 5 idle minutes, which cannot be turned off on this plan.

- **At a warning**: note the figure, check again a week later, and find the cause.
  - Compute: something keeps the database awake. Check that only the `/api/health` monitor runs every
    5 minutes (see "Uptime alerts"), and the Vercel logs for automated traffic.
  - Transfer: redo the estimate above with the month's visits. Check how often backups run and their
    size, then photo downloads.
  - Database storage: find the largest tables in Neon's SQL editor (`pg_total_relation_size`).
  - Object storage: compare the number of objects with twice the number of article photos.
- **At the action threshold**: act before the limit. Compute or transfer: reduce the cause, or move
  to Neon's paid plan (a new decision, `docs/DECISIONS.md` → 032). Transfer: also space out the
  backups. Storage: remove what is no longer needed, or move to the paid plan.

## Checks on the deployment

Run after the first deployment, and after changing the hosting setup. The results of the first run
are in the pull request of T004.

- **Sign-in** works at the production address.
- **Health checks**: two public routes answer without signing in and carry no version, configuration
  or personal data: `GET /api/health` answers `200` with a fixed body and never touches the database,
  storage or session; `GET /api/health/database` runs one trivial query through the pooled connection
  and answers `200` when it succeeds or `503` otherwise. `/api/health` can be pinged as often as
  every 5 minutes (it never wakes the database); keep `/api/health/database` at once or twice a day.
  Neon's free database sleeps after 5 idle minutes, and keeping it awake all month would exceed the
  100 free compute hours; each database check wakes it, so the first route takes the frequent pings
  and the second only proves the database is reachable. A `503` from `/api/health/database` means
  the database did not answer: check Neon and `DATABASE_URL`.
- **Region**: Settings → Functions shows `fra1`, and a function's log shows `fra1`.
- **Migrations**: the build log shows `prisma migrate deploy` applying, or finding nothing to apply.
  To check that a failure stops the deployment: a migration that fails would be released to `main`,
  so this is checked once, on a throwaway project if needed, not on production.
- **No preview**: a push to another branch, `dev` included, makes a deployment that is canceled
  before it builds, and the Preview environment has no variables.
- **`x-forwarded-for`**: the sign-in rate limit counts per address and trusts that header
  (`docs/DECISIONS.md` → 023). Send 11 failed sign-ins, each with a different made-up
  `x-forwarded-for`, from one machine. If Vercel overwrites the header, the 11th is refused with
  `429`; if it trusted the client, none would be. Wait 60 seconds afterwards.

  ```bash
  for i in $(seq 1 11); do
    curl -s -o /dev/null -w "%{http_code}\n" -X POST "https://<project>.vercel.app/api/auth/sign-in/email" \
      -H "Content-Type: application/json" -H "Origin: https://<project>.vercel.app" \
      -H "X-Forwarded-For: 203.0.113.$i" \
      -d '{"email":"nobody@example.com","password":"not-the-password"}'
  done
  ```

- **Cold database**: leave the site unused for more than 5 minutes, so Neon suspends the database,
  then sign in. The button shows « Connexion… » while it waits, and sign-in succeeds.
  On 2026-12-29 the first `/api/health/database` after an idle spell took 1.8 s, then 0.8 s on a
  second try (warm: 0.1 s). The app gives up on a connection after 5 s and on a query after 10 s
  (`src/lib/core/db.ts`).
