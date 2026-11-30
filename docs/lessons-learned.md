# Lessons learned

Mistakes already made here and the rule each one gave. Read before starting. Add an entry when a
mistake teaches a rule that applies again, number entries in order, and keep the repository's
secrets and personal data out of them.

## L1
**Before pushing, check the author and committer of every new commit: both must be a GitHub
`users.noreply.github.com` address.** On T001, Git built an address from the computer's user and
host name, and a quiet commit hid its warning. Check with `git log --format='%ae %ce' origin/main..HEAD`.

## L2
**A check must fail when it cannot run. Test that case, not only the finding.** On T001, the
pre-commit hook trusted gitleaks' exit code, but gitleaks 8.30.1 exits 0 with no leaks when it cannot
read Git. `scripts/scan-secrets.sh` also fails when the log contains an error.

## L3
**In every new clone or worktree, run `git hook run pre-commit` before the first commit: installing
the hooks does not prove that Git finds them.** On T002, the worktree's `core.hooksPath` pointed to a
missing folder and won over `.husky/_`, so commits would have skipped the checks silently. Inspect
with `git config --show-origin --show-scope --get-all core.hooksPath`, and unset the worktree value.

## L4
**When a test guards a protection, remove the protection and watch the test fail.** On T002, the
test that no secret is logged still passed with `onAPIError: { throw: true }` removed: its simulated
failure happened before the protected code. It needed failures at each depth
(`src/lib/auth/auth-logs.integration.test.ts`).

## L5
**Check what a security library relaxes in test mode, and force the protection on.** On T002, two
cross-site tests got 200 instead of 403: Better Auth skips its origin check when `NODE_ENV` is
`test` or any `TEST` variable is set. `src/lib/auth/auth.ts` sets `disableOriginCheck: false`.

## L6
**In end-to-end tests, look only at what is on screen, and run the whole suite, not only the new
file: Next.js keeps earlier pages in the document, hidden.** On T003, text lookups also matched the
hidden account list and only failed in the full run. Use `getByRole`, which skips hidden pages, or
`{ visible: true }` (`e2e/accounts.spec.ts`).

## L7
**Leave room below the last button of a screen for a toast, and let the page scroll there.** On
T003, the « Compte créé. » toast covered « Terminé » on a 360 px screen, and the page could not
scroll further, so the test pointer never freed the button (`src/app/portal/layout.tsx`).

## L8
**When you take someone's access away, also revoke what they could have kept to get back in, not
only what is addressed to them.** On T003, deactivating an admin cancelled only their own links: a
reset link they had made for another admin still worked. The plan called this out of scope, which
understated it (`src/lib/accounts/accounts.ts`).

## L9
**To keep a secret out of test output, make tests fail on purpose and search what they print:
Playwright also quotes addresses that a test never handed to it.** After T003, a failing
`toHaveURL()` could print a token that a page kept in its address, and no earlier test reloaded such
a page. `e2e/support/links.ts` hides what follows `?` or `#`, and CI hides what follows `activate#`.
A token printed on its own is still possible.

## L10
**In a new worktree, check that `.husky/_` and `src/generated/prisma` exist: a passing hook check
can come from another checkout's hooks.** On T005, `node_modules` had been copied in, so `pnpm
install` ran neither `prepare` nor `postinstall`, and `core.hooksPath` pointed to the main checkout's
hooks. `pnpm run prepare` and `pnpm run postinstall` fix it.

## L11
**To say where a connection goes, ask the driver that connects. Reading the address a second way
can give another answer.** After T003, `pnpm admin:create` built a database name with `new URL()`,
but the PostgreSQL driver also reads `host` and `port` from the query string and `PGPORT`.
`describeDatabase` now asks a `pg` client (`src/lib/accounts/admin-cli.ts`).

## L12
**Check the column type in the migration before casting a raw SQL parameter.** A Prisma `String @id
@default(uuid(7))` column is `TEXT`, not `uuid`. On T006, `AND "id" <> ${exceptId}::uuid` failed with
`operator does not exist: text <> uuid`: read `prisma/migrations/`, or let the column decide the
cast.

## L13
**After a client-side navigation, wait for something only the new screen shows; an element that was
already visible proves nothing.** CI failed on T009: after « Tout effacer », the test waited for a
card already on screen, then changed a filter while Next.js still showed the old form, so the
expected card never appeared (`e2e/catalogue-browse.spec.ts`).

## L14
**A CI job that runs `next typegen` or `next build` needs the app's dummy environment, even with no
database to reach.** On #32, splitting `Verify` failed `pnpm typecheck` with `DATABASE_URL: is
missing`: `next typegen` loads `next.config.ts`, which validates the app's variables. Give every
such job the same dummy values (`.github/workflows/ci.yml`).


## L15

**After moving modules, search the whole repository for the old paths and run `pnpm typecheck` and
`pnpm test:coverage`, even on a branch that only edits docs.** On #29, main had already moved
`log.ts` and `env.ts` into `src/lib/core/`, but `scripts/check-migrations.ts` and
`src/lib/migration-check.ts` still imported the old paths, so a README-only PR failed both the
static check and the migration check. Importers outside `src/` are the ones refactors forget.
