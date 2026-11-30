# Lessons learned

Mistakes already made here and the rule each one gave. Read before starting. Add an entry when a
mistake teaches a lasting rule; number in order (`L1`, `L2`, …), bold rule first, then what happened
and where. The repository is public: no secrets or personal data.

## L1
**Before pushing, check the author and committer of every new commit: both must be a GitHub
`users.noreply.github.com` address.**

On the T001 branch, no Git identity was configured, so Git built an address from the computer's user
name and host name, and hidden warnings went unseen. Check with `git log --format='%ae %ce' origin/main..HEAD`.

## L2
**A check must fail when it cannot run. Test that case, not only the finding.**

On the T001 branch, gitleaks 8.30.1 exits 0 and reports no leaks when it cannot read Git, so the hook
would have scanned nothing. `scripts/scan-secrets.sh` now also fails when the log holds an error.

## L3
**In every new clone or worktree, run `git hook run pre-commit` before the first commit: installing
the hooks does not prove that Git finds them.**

On the T002 branch, the worktree's own `core.hooksPath` pointed to a missing folder and overrode
`.husky/_`, so commits would have skipped gitleaks and Biome silently. See
`git config --show-origin --show-scope --get-all core.hooksPath`; remove it with `git config --worktree --unset core.hooksPath`.

## L4
**When a test guards a protection, remove the protection and watch the test fail.**

On the T002 branch, the test that no secret is logged also passed with `onAPIError: { throw: true }`
removed: its simulated failure happened before the code that setting protects (`src/lib/auth-logs.integration.test.ts`).

## L5
**Check what a security library relaxes in test mode, and force the protection on.**

On the T002 branch, requests from another site got 200 instead of 403: Better Auth skips its origin
check when `NODE_ENV` is `test` or any `TEST` variable is set. `src/lib/auth.ts` sets `disableOriginCheck: false`.

## L6
**In end-to-end tests, look only at what is on screen, and run the whole suite, not only the new
file: Next.js keeps earlier pages in the document, hidden.**

On the T003 branch, text lookups matched the hidden account list and failed only in the full run. Use
`getByRole`, which skips hidden pages, or filter with `{ visible: true }` (`e2e/accounts.spec.ts`).

## L7
**Leave room below the last button of a screen for a toast, and let the page scroll there.**

On the T003 branch, the « Compte créé. » toast covered « Terminé » on a 360 px screen, and the
paused pointer never freed the button (`src/app/portal/layout.tsx`).

## L8
**When you take someone's access away, also revoke what they could have kept to get back in.**

On the T003 branch, deactivating an admin cancelled only the links of their own account; a reset link
they had made for another admin still worked (`src/lib/accounts.ts`).

## L9
**To keep a secret out of test output, make tests fail on purpose and search what they print:
Playwright also quotes addresses that a test never handed to it.**

A failing `toHaveURL()` can print an activation token held in the page's address. `e2e/support/links.ts`
hides what follows `?` or `#` (`expectAddress()`), and CI hides what follows `activate#` in the output
(`.github/workflows/ci.yml`). A token printed on its own still needs care.

## L10
**In a new worktree, check that `.husky/_` and `src/generated/prisma` exist: a passing hook check can
come from another checkout's hooks.**

On the T005 branch, `node_modules` was copied in, so `pnpm install` ran neither `prepare` nor
`postinstall`, and `core.hooksPath` pointed to the main checkout's hooks. Run `pnpm run prepare` and
`pnpm run postinstall`.

## L11
**To say where a connection goes, ask the driver that connects. Reading the address a second way can
give another answer.**

After T003, `pnpm admin:create` built a database name with `new URL()`, but the PostgreSQL driver
also reads `host` and `port` from the query string, decodes the server name, and takes a missing port
from `PGPORT`. `describeDatabase` now asks a `pg` client (`src/lib/admin-cli.ts`).

## L12
**Check the column type in the migration before casting a raw SQL parameter.** A Prisma
`String @id @default(uuid(7))` column is `TEXT` in PostgreSQL, not `uuid`. On the T006 branch,
`AND "id" <> ${exceptId}::uuid` failed with `operator does not exist: text <> uuid`. Read
`prisma/migrations/` for the real type, or let the column decide the cast.

## L13
**After a client-side navigation, wait for something only the new screen shows; an element that was
already visible proves nothing.**

CI failed on the T009 branch: after « Tout effacer », the test waited for a card that was already on
screen, then changed a filter while Next.js still showed the old form, so the address kept the old
search and the expected card never appeared. Wait for the cleared filters (`e2e/catalogue-browse.spec.ts`).
