# Lessons learned

Mistakes already made in this repository and the rule each one gave. Read before starting.

Add an entry when a mistake teaches a rule that will apply again. Number entries in order
(`L1`, `L2`, …). Each one starts with the rule in bold, then says what happened and where (pull
request or file). The repository is public: no secrets or personal data.

## L1

**Before pushing, check the author and committer of every new commit: both must be a GitHub
`users.noreply.github.com` address.** On T001, no Git identity was configured, so Git built one
from the user and host name. Check with `git log --format='%ae %ce' origin/main..HEAD`.

## L2

**A check must fail when it cannot run. Test that case, not only the finding.** On T001, the hook
trusted gitleaks' exit code, but gitleaks 8.30.1 exits 0 with no leaks when it cannot read Git.
`scripts/scan-secrets.sh` now also fails when its log contains an error.

## L3

**In every new clone or worktree, run `git hook run pre-commit` before the first commit: installing
the hooks does not prove Git finds them.** On T002, the worktree's `core.hooksPath` pointed to a
missing folder instead of `.husky/_`; `git config --worktree --unset core.hooksPath` fixes it.

## L4

**When a test guards a protection, remove the protection and watch the test fail.** On T002, the
test that checks no secret is logged passed even with `onAPIError: { throw: true }` removed: its
failure happened before the protected code and needed failures at each depth
(`src/lib/auth/auth-logs.integration.test.ts`).

## L5

**Check what a security library relaxes in test mode, and force the protection on.** On T002,
cross-site tests got 200 because Better Auth skips its origin check in `test` and with any `TEST`
variable; `src/lib/auth/auth.ts` sets `disableOriginCheck: false`.

## L6

**In end-to-end tests, look only at what is on screen, and run the whole suite, not only the new
file: Next.js keeps earlier pages in the document, hidden.** On T003, text lookups also matched the
hidden account list; use `getByRole` or `{ visible: true }` (`e2e/accounts.spec.ts`).

## L7

**Leave room below the last button of a screen for a toast, and let the page scroll there.** On
T003, the « Compte créé. » toast covered « Terminé » on a 360 px screen at the bottom of a page that
could not scroll, so the test's pointer paused it under the toast (`src/app/portal/layout.tsx`).

## L8

**When you take someone's access away, also revoke what they could have kept to get back in.** On
T003, deactivating an admin cancelled only their own links, not a reset link they made for another
admin (`src/lib/accounts/accounts.ts`).

## L9

**To keep a secret out of test output, make tests fail on purpose and search what they print:
Playwright also quotes addresses a test never handed to it.** After T003, a failing `toHaveURL()`
could print a page's token; `e2e/support/links.ts` and CI now hide URL suffixes, not bare tokens.

## L10

**In a new worktree, check that `.husky/_` and `src/generated/prisma` exist: a passing hook check
can come from another checkout's hooks.** On T005, copied-in `node_modules` made `pnpm install` skip
`prepare` and `postinstall`, so the check used the main checkout's hooks; running both fixed it.

## L11

**To say where a connection goes, ask the driver that connects. Reading the address a second way
can give another answer.** After T003, `pnpm admin:create` built a name with `new URL()`, but `pg`
also reads `host`/`port` from the query string and `PGPORT`. `describeDatabase` now asks a client
(`src/lib/accounts/admin-cli.ts`).

## L12

**Check the column type in the migration before casting a raw SQL parameter.** A Prisma `String @id
@default(uuid(7))` is `TEXT`, not `uuid`. On T006, `AND "id" <> ${exceptId}::uuid` failed with
`operator does not exist: text <> uuid`; read `prisma/migrations/` for the real type.

## L13

**After a client-side navigation, wait for something only the new screen shows; an element already
visible proves nothing.** CI failed on T009 after « Tout effacer »: a wait matched a card already on
screen, so a later filter kept the old search (`e2e/catalogue-browse.spec.ts`).

## L14

**A CI job that runs `next typegen` or `next build` needs the app's dummy environment, even with no
database to reach.** On #32, splitting `Verify` failed with `DATABASE_URL: is missing`: `next
typegen` loads `next.config.ts`, which validates `.env.example` (`.github/workflows/ci.yml`).

## L15

**After moving modules, search the whole repository for the old paths and run `pnpm typecheck` and
`pnpm test:coverage`, even on a branch that only edits docs.** On #29, main had moved `log.ts` and
`env.ts` into `src/lib/core/`, but two importers still used the old paths; check outside `src/` too.
