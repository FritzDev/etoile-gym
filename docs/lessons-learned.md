# Lessons learned

Mistakes already made in this repository and the rule each one gave. Read before starting. Each
entry is the rule in bold, then what happened and where. No secrets or personal data: the
repository is public. Shorten the oldest entries before the file passes 100 lines.

**L1 — Before pushing, check the author and committer of every new commit: both must be a GitHub
`users.noreply.github.com` address.** On T001 Git had no identity and built an email from the computer's names: check `git log --format='%ae %ce' origin/main..HEAD`.

**L2 — A check must fail when it cannot run. Test that case, not only the finding.** On T001 gitleaks 8.30.1 exited 0 with no leaks when it could not read Git:
`scripts/scan-secrets.sh` also fails when its log holds an error.

**L3 — In every new clone or worktree, run `git hook run pre-commit` before the first commit: installing the hooks does not prove Git finds them.** On T002 the worktree's
`core.hooksPath` pointed at nothing: unset it per worktree, or pass `-c core.hooksPath=.husky/_`.

**L4 — When a test guards a protection, remove the protection and watch the test fail.** On T002 the no-secret-logged test still passed without `onAPIError: { throw: true }`:
it failed before the code that setting protects (`src/lib/auth/auth-logs.integration.test.ts`).

**L5 — Check what a security library relaxes in test mode, and force the protection on.** On T002 Better Auth skipped its origin check under `NODE_ENV=test` and any `TEST` variable, so cross-site sign-ins got 200; `src/lib/auth/auth.ts` sets `disableOriginCheck: false`.

**L6 — In end-to-end tests, look only at what is on screen, and run the whole suite: Next.js
keeps earlier pages in the document, hidden.** On T003 text lookups matched the hidden account
list, alone passing and failing in the full run: use `getByRole` (`e2e/accounts.spec.ts`).

**L7 — Leave room below the last button of a screen for a toast, and let the page scroll
there.** On T003 the « Compte créé. » toast covered « Terminé » on a 360 px screen, at the bottom
of a page that could not scroll further, so the test's pointer never freed the button
(`src/app/portal/layout.tsx`).

**L8 — When you take someone's access away, also revoke what they could have kept to get back in,
not only what is addressed to them.** On T003 deactivating an admin cancelled only their own
links; a reset link they had made for another admin still worked (`src/lib/accounts/accounts.ts`).

**L9 — To keep a secret out of test output, make tests fail on purpose and search what they print:
Playwright also quotes addresses a test never handed to it.** On T003 a failing address assertion
could print an activation token a page kept in its address: `expectAddress()`
(`e2e/support/links.ts`) hides what follows `?` or `#`; a page that reloads can still print one.

**L10 — In a new worktree, check that `.husky/_` and `src/generated/prisma` exist: a passing hook
check can come from another checkout's hooks.** On T005 `pnpm install` skipped its scripts, and the
worktree's `core.hooksPath` pointed at the main checkout's hooks; `pnpm run prepare` and
`pnpm run postinstall` fixed it.

**L11 — To say where a connection goes, ask the driver that connects. Reading the address a
second way can give another answer.** On T003 `pnpm admin:create` could show one server while
changing another: the PostgreSQL driver also reads `host` and `port` from the query string.
`src/lib/accounts/admin-cli.ts` reads them from a `pg` client, which does not connect until asked.

**L12 — Check the column type in the migration before casting a raw SQL parameter.** A Prisma
`String @id @default(uuid(7))` column is `TEXT` in PostgreSQL, not `uuid`. On T006
`AND "id" <> ${exceptId}::uuid` failed with `operator does not exist: text <> uuid`.

**L13 — After a client-side navigation, wait for something only the new screen shows; an element
that was already visible proves nothing.** On T009 the test changed a filter while Next.js still
showed the old form, so the address kept the old search and the expected card never appeared
(`e2e/catalogue-browse.spec.ts`).

**L14 — A CI job that runs `next typegen` or `next build` needs the app's dummy environment,
even with no database to reach.** On #32 `pnpm typecheck` failed with `DATABASE_URL: is missing`:
`next typegen` loads `next.config.ts`, which validates the environment. Give every such job the
same dummy values (`.github/workflows/ci.yml`).

**L15 — After moving modules, search the whole repository for the old paths and run
`pnpm typecheck` and `pnpm test:coverage`, even on a branch that only edits docs.** On #29 main
had moved `log.ts` and `env.ts` into `src/lib/core/`, but `scripts/check-migrations.ts` still
imported the old paths. Importers outside `src/` are the ones refactors forget.

**L16 — In this Next.js version a page's default export cannot `await` outside `<Suspense>`, so
its access check belongs in the Suspense-wrapped child.** On #17 moving `requireAccess` to the
top of `CataloguePage` failed `next build` with "encountered uncached or runtime data during
prerendering". Keep the guard in the child and render every data-reading component under it.

**L17 — When a test checks that the screen it just left no longer holds a secret, poll: Next.js
cleans that page up a tick after the next one appears.** On #17 (WebKit) the greeting was visible
while the hidden form still held the link ~20 ms: poll `browserHolds` (`expectBrowserForgets`).

**L18 — A Prisma query is lazy: it reaches the database only once awaited or handled; a stored
promise has not started.** On #18 a lock test polled `pg_stat_activity` for a second waiting
request while a transaction was held open: none appeared, because the stored `db.$executeRaw`
had never been sent. Attach a `.then()` to a stored promise, or run the write in a function.

**L19 — `$queryRaw` cannot read a column of type `void`; a lock like `pg_advisory_xact_lock` must
be taken with `$executeRaw`.** On #18 the reservation engine took its advisory lock with
`$queryRaw`, and every confirmation failed with "Failed to deserialize column of type 'void'":
the reader maps result columns, and `pg_advisory_xact_lock` returns none. `$executeRaw` runs the
command and reads nothing.

**L20 — A deadline checked in the statement that takes its lock is read before the wait: take the clock from its own statement, once the lock is held.** On #18 the window was decided by the SELECT that locked its row FOR SHARE: `now()` is frozen at the transaction's start and output is evaluated before the lock waits, so a confirmation held past `closesAt` still booked (`src/lib/booking/booking-window.ts`).

**L21 — End-to-end tests share one database, so a test's invented records must not use a size or name another test asserts.** On #19 a basket test left an active « 8 ans » variant:
the catalogue test then found it in the hidden previous page, and its `getByText("8 ans")` count failed. Put a token in every invented label, and filter to visible text.

**L22 — A test that drops "the first POST" to a Server Action's address drops the wrong action: name it by its payload.** On #52 the basket screen also posts its stock read there, so on slow WebKit runs the stock read got the 500 and the confirmation succeeded, leaving no lost-answer toast: filter on the team name the confirmation carries (`e2e/basket.spec.ts`).

**L23 — A delayed answer applies to the state held now, not to the snapshot taken before its request, and must leave whatever it did not consume.** On #19 the basket wrote back its pre-request copy after a confirmation, losing a size added in another page, and deleted a booked line whatever its current quantity, losing an edit made while the answer was lost: re-read storage and keep `current - booked` (`src/lib/basket/basket.ts`).

**L24 — Record an async read as done only when it succeeds, and drop cached values when what they describe changed.** On #19 round 2 a failed stock read had already been marked read, so removing a line accepted stale availability and never retried it; the revision also kept showing pre-confirmation quantities while loading. Set the revision next to the successful answer, and start from empty when the revision changes (`src/app/portal/basket/basket-screen.tsx`).
