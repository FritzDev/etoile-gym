# Lessons learned
Mistakes already made here and the rule each one gave. Read the rule in bold, then what happened and where. No secrets: the repository is public. Keep this file under 100 lines.

**L1 — Before pushing, check the author and committer of every new commit: both must be a GitHub `users.noreply.github.com` address.** On T001 Git had no identity and built one from the computer's names: check `git log --format='%ae %ce' origin/dev..HEAD` (`origin/main` before 054, and for a hotfix).

**L2 — A check must fail when it cannot run: test that case, not only the finding.** On T001 gitleaks 8.30.1 exited 0 with no leaks when it could not read Git: `scripts/scan-secrets.sh` also fails when its log holds an error.

**L3 — In every new clone or worktree, run `git hook run pre-commit` before the first commit: installing the hooks does not prove Git finds them.** On T002 the worktree's `core.hooksPath` pointed at nothing: unset it per worktree, or pass `-c core.hooksPath=.husky/_`.

**L4 — When a test guards a protection, remove the protection and watch the test fail.** On T002 the no-secret-logged test still passed without `onAPIError: { throw: true }`: it failed before the code that setting protects (`src/lib/auth/auth-logs.integration.test.ts`).

**L5 — Check what a security library relaxes in test mode, and force the protection on.** On T002 Better Auth skipped its origin check under `NODE_ENV=test` and any `TEST` variable, so cross-site sign-ins got 200; `src/lib/auth/auth.ts` sets `disableOriginCheck: false`.

**L6 — In end-to-end tests, look only at what is on screen, and run the whole suite: Next.js keeps earlier pages in the document, hidden.** On T003 lookups matched the hidden list: use `getByRole` (`e2e/accounts.spec.ts`). A one-letter size also sits inside the words of a card or a hidden select: filter a card by its exact title, not `hasText` (`e2e/catalogue.spec.ts`).

**L7 — Leave room below the last button of a screen for a toast, and let the page scroll there.** On T003 the « Compte créé. » toast covered « Terminé » on a 360 px screen, on a page that could not scroll further (`src/app/portal/layout.tsx`).

**L8 — When you take someone's access away, also revoke what they could have kept to get back in.** On T003 deactivating an admin cancelled only their own links; a reset link they had made for another admin still worked (`src/lib/accounts/accounts.ts`).

**L9 — To keep a secret out of test output, make tests fail on purpose and search what they print: Playwright also quotes addresses a test never handed to it.** On T003 a failing address assertion could print an activation token a page kept in its address: `expectAddress()` (`e2e/support/links.ts`) hides what follows `?` or `#`.

**L10 — In a new worktree, check that `.husky/_` and `src/generated/prisma` exist.** On T005 `pnpm install` skipped its scripts and the worktree's hooks pointed at the main checkout: `pnpm run prepare` and `pnpm run postinstall` fixed it.

**L11 — To say where a connection goes, ask the driver that connects: reading the address a second way can give another answer.** On T003 `pnpm admin:create` could show one server while changing another: the PostgreSQL driver also reads `host` and `port` from the query string (`src/lib/accounts/admin-cli.ts`).

**L12 — Check the column type in the migration before casting a raw SQL parameter.** A Prisma `String @id @default(uuid(7))` column is `TEXT` in PostgreSQL, not `uuid`. On T006 `AND "id" <> ${exceptId}::uuid` failed with `operator does not exist: text <> uuid`.

**L13 — After a client-side navigation, wait for something only the new screen shows; an element that was already visible proves nothing.** On T009 the test changed a filter while Next.js still showed the old form, so the address kept the old search (`e2e/catalogue-browse.spec.ts`).

**L14 — A CI job that runs `next typegen` or `next build` needs the app's dummy environment, even with no database to reach.** On #32 `pnpm typecheck` failed with `DATABASE_URL: is missing`: `next typegen` loads `next.config.ts`, which validates the environment (`.github/workflows/ci.yml`).

**L15 — After moving modules, search the whole repository for the old paths and run `pnpm typecheck` and `pnpm test:coverage`, even on a branch that only edits docs.** On #29 `scripts/check-migrations.ts` still imported the old paths: importers outside `src/` are the ones refactors forget.

**L16 — In this Next.js version a page's default export cannot `await` outside `<Suspense>`, so its access check belongs in the Suspense-wrapped child.** On #17 moving `requireAccess` to the top of `CataloguePage` failed `next build` with "encountered uncached or runtime data during prerendering".

**L17 — When a test checks that the screen it just left no longer holds a secret, poll: Next.js cleans that page up a tick after the next one appears.** On #17 (WebKit) the greeting was visible while the hidden form still held the link ~20 ms: poll `browserHolds` (`expectBrowserForgets`).

**L18 — A Prisma query is lazy: it reaches the database only once awaited or handled; a stored promise has not started.** On #18 a lock test polled `pg_stat_activity` for a second waiting request while a transaction was held open: none appeared. Attach a `.then()`, or run the write in a function.

**L19 — `$queryRaw` cannot read a column of type `void`; a lock like `pg_advisory_xact_lock` must be taken with `$executeRaw`.** On #18 every confirmation failed with "Failed to deserialize column of type 'void'": the reader maps result columns, and the lock returns none.

**L20 — A deadline checked in the statement that takes its lock is read before the wait: take the clock from its own statement, once the lock is held.** On #18 the window was decided by the SELECT that locked its row FOR SHARE, so a confirmation held past `closesAt` still booked (`src/lib/booking/booking-window.ts`).

**L21 — End-to-end tests share one database, so a test's invented records must not use a size or name another test asserts.** On #19 a basket test left an active « 8 ans » variant: the catalogue test then found it in the hidden previous page. Put a token in every invented label.

**L22 — A test that drops "the first POST" to a Server Action's address drops the wrong action: name it by its payload.** On #52 the basket screen also posts its stock read there, so the stock read got the 500 and the confirmation succeeded: filter on the team name the confirmation carries (`e2e/basket.spec.ts`).

**L23 — A delayed answer applies to the state held now, not to the snapshot taken before its request, and must leave whatever it did not consume.** On #19 the basket wrote back its pre-request copy after a confirmation, losing a size added in another page: re-read storage and keep `current - booked` (`src/lib/basket/basket.ts`). On #79 a catalogue page requested before the list was read again appended its rows to the replacement list: tag each load with the render it belongs to and drop an answer whose token changed (`src/app/portal/catalogue/catalogue-list.tsx`).

**L24 — Record an async read as done only when it succeeds, and drop cached values when what they describe changed.** On #19 round 2 a failed stock read had already been marked read, so removing a line accepted stale availability: set the revision next to the successful answer, and start from empty when the revision changes (`src/app/portal/basket/basket-screen.tsx`).

**L25 — Order a screen's lines the way the screen next to it orders them, and never by a size label: as text « 10 ans » sorts before « 8 ans ».** On #20 the reservations list ordered lines by variant label while the catalogue orders by model and `Variant.sortOrder`, so the same costume read differently on the two screens (`src/lib/reservations/my-reservations.ts`): order by the columns that carry the meaning, label last.

**L26 — Type a refusal-message map over the actions' refusal statuses, derived from a `src/lib` result
type that the actions and the map share, so a status without a message fails to compile instead of falling back silently.** On #20 `refusalMessage(status: string)` showed the generic failure for any unknown key (`src/lib/reservations/messages.ts`); #60 retyped the booking and catalogue maps the same way, with their result types moved into `src/lib/`, because `src/lib` must not import from `src/app`.

**L27 — An end-to-end assertion on a screen that lists rows must filter by the test's token: the run's three browser projects share one database, and each project's rows stay for the next.** On #22 the losses list passed on desktop, then failed with 2 and 3 on phone and WebKit (`e2e/returns.spec.ts`): count or read only inside `filter({ hasText: token })`. Now that every list is paginated (048), a row the test just made may not sit on the first page at all: ask the list's own search for the token instead of assuming it is shown — on #80 the accounts access test kept reading the unfiltered list and failed on phone and iPhone once a page held only other "Camille Exemple" accounts (`e2e/access.spec.ts`).

**L28 — Read `event.currentTarget` in the handler, never inside a `setState` updater: the updater runs during the next render, after React has cleared it.** On #22 round 1 the new "cleared field" test crashed the return form with "Cannot read properties of null (reading 'value')", in code that had worked until the test's interaction order changed: capture the value into a variable before the updater (`src/app/portal/manage/reservations/[id]/return-form.tsx`).

**L29 — In the test browser a toast never times out, so close the stack before clicking a form's last button — by slot, because the role engine cannot see the portal's buttons.** On #22 the phone and WebKit runs timed out under the stack; a `getByRole("Fermer")` loop closed nothing: address `[data-slot='toast-close']` (`e2e/returns.spec.ts`). On #64 CI a pointer click on that button waited forever while the stacking toasts moved and covered it: dispatch the button's own click (`dispatchEvent("click")`), give it a short timeout so a toast that leaves on its own cannot hold the test, and let the stack's count decide. Address a modal panel by `[data-slot='dialog-content']`, not by its role alone.

**L30 — Read a multi-value form field from the `FormData` object, never from the form element.** On #63 `event.currentTarget.getAll("teamIds")` threw in the browser and the save sent nothing: it is `new FormData(form).getAll(...)`. A client exception leaves no server log; a missing toast is the sign.

**L31 — A form that shows a subset of a set must not replace the whole set: keep what it cannot show, and never give that field a default in the update schema.** On #63 saving an account detached a coach from a deactivated team the form hid, and an omitted `teamIds` became « remove every team ».

**L32 — Coverage is checked per file, so a new catch or fallback needs a test for each side: all tests green can still fail CI on branches.** On #63 the race tests covered only the « name taken » path of `nameTakenByRace`, and `pnpm test:coverage` refused `src/lib/teams/teams.ts` at 77.5% branches while 1185 tests passed. A comparator shared by several screens needs a test in each screen's own file too: on #64 round 2 only my-reservations covered the new tiebreaker.

**L33 — A migration that rewrites existing rows is untested by a suite whose database is migrated empty: run its own SQL on crafted rows.** On #63 the team backfill was the only data rewrite in the PR and nothing ran it; a scratch schema built with `LIKE public."Team" INCLUDING ALL` plus the migration's marked SQL proved every case/accent/NBSP/NFD/blank/150-character name gets a team (`src/lib/teams/team-backfill.integration.test.ts`). On #64 round 2 the variant-sizes migration's four deletes had no such replay either: a scratch schema with the same foreign keys now proves they run child-first (`src/lib/catalogue/variant-sizes-migration.integration.test.ts`).

**L34 — Give the e2e job time for Playwright's system dependencies: `playwright install --with-deps` runs apt on every run, even on a browser cache hit.** On #65 the job hit its 20-minute cap while apt was downloading at ~380 kB/s, before a single test ran: the cap now leaves room for the install as well as the tests (`.github/workflows/ci.yml`). On #79 a 35-minute cap was cut at 9 minutes of tests after apt took 25: a normal install is 30 seconds but a slow mirror can eat most of the cap, so leave 55 minutes.

**L35 — A form's DOM and its React state must agree: `reset()` clears fields without state, and a controlled field is still uncontrolled before hydration.** On #64 the add-variant form reset the DOM only, so after a LETTER size the type select showed AGE while the state still held LETTER, and the next size posted the mismatched pair: remount the fields with a key (or reset their state) and let a repeatable choice such as the size type stay. Its CI then failed only on the iPhone run because a type select changed before hydration was reverted; disable controlled fields until `useHydrated()` (`src/app/portal/manage/catalogue/catalogue-fields.tsx`), and any button that opens a dialog or a row's menu, whose tap is lost before hydration (`src/app/portal/manage/colours/colours-screen.tsx`, `teams-screen.tsx`). When that control is a Base UI Select, disable its trigger rather than its root: the root also disables the hidden input, so a form the browser submits before hydration silently drops the chosen value. On #66 the colour form's reset left its swatch in state, and a row seeded its fields once, so a refresh showed a renamed colour beside its old input: key the fields on the values they were seeded from.

**L36 — A page count that the client adds with `window.history.replaceState` is invisible to the Next.js router, so applying the same filters is a no-op navigation.** On #79 resyncing the list when its server props changed fired never: the router still held the first address and had nothing to navigate to, so 25 loaded cards stayed under a `p=1` address. Ask `router.refresh()` when the filters did not change, and prove it with an end-to-end test. Two lists that share one address must also share their page counts in one client component: a count read from `window.location` during render is stale as soon as the other list loads, and differs from the server's first render.

**L37 — The local test database is shared with the other worktrees, so a schema that has drifted is not this branch's fault: run the suite on a fresh database built from this branch's migrations before changing code.** On #79 integration runs failed with a missing pagination index and later a missing `VariantColor` table while the PR touched neither, and `_prisma_migrations` held a migration from another branch. Create a private `<db>_79_test`, run `prisma migrate deploy` against it and point `TEST_DATABASE_URL` at it.

**L38 — A suite that times out after minutes of waiting is the machine, not the change: re-run the suite, and the failing file alone, before touching code.** On #77 a full `pnpm test:integration` took 712 s and timed out an admin-race test, then the coverage run timed out reservation tests; the same files passed alone in seconds and the suite passed whole on a second run. Check `uptime` first.

**L39 — A select built on Base UI focuses its chosen option a tick after ArrowDown opens it: in a keyboard test, wait for that option to be focused before sending Home or Enter.** On #78 the keys reached the page instead of the list, so the colour stayed and the keyboard check failed on two browser projects.

**L40 — A version a screen sends back must move on every path that changes what the screen lists, even a change made from another screen; and every row the screen shows needs a state marker when a neighbouring count excludes it.** On #72 promoting a coach to admin cleared their teams without moving each team's `updatedAt`, so an older team screen was not refused as stale, and a linked account deactivated later was listed beside a count that skipped it.

**L41 — A client component may import only types, or a pure module, from a server file: a value import that reaches the Prisma client drags `node:module` into the browser bundle.** On #80 `admin-reservations-list.tsx` imported its grouping helper from `admin-reservations.ts`, which had just started importing `Prisma` as a value, and `next build` failed with “the chunking context (unknown) does not support external modules”: the pure helpers now live in `admin-reservation-groups.ts`, which the list imports.

**L42 — A row below an infinite-scroll list cannot be clicked while that list is still loading its next page: scrolling to the row starts the load, which moves it and lets « Voir plus » take the click.** On #73 the catalogue test clicked an archived row under the active list; the click ran the list's Server Action and the archived model never opened, so wait for the section's final count, or open the row where that section cannot load, before clicking a row beneath it, and check that dropping the count from the row's back link still fails the test.

**L43 — A list's default filter must leave the address out: give its option the empty value, and write the parameter only when the choice differs from the default.** On #81 the five status filters wrote `state=active` into every list address, load-more link and back link, so one view had two addresses; the active option now carries `""` and the query omits it, while a missing `state` still parses as active.

**L44 — A host that caches `node_modules` can skip install scripts: generate what `postinstall` makes in the build command itself.** On #11 the first Vercel build installed in 38 ms from its cache, never ran `prisma generate`, and `next build` failed on every import of `@/generated/prisma/client`, which is untracked: `scripts/vercel-build.ts` now generates the client before building.

**L45 — A dialog that is closing stays "visible" through its exit animation, so wait past it before asserting it stayed open.** On #109 round 1 the new confirm test passed without its guard because `toBeVisible` read the panel during the 100 ms close, and the disabled Confirm button had dropped focus out of the dialog: hold the action with `page.route`, put focus back on `[data-slot='dialog-content']`, then wait longer than the animation. A Server Action's POST carries the page's query string, so match its route with a RegExp rather than a queryless glob.
