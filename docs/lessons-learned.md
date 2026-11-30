# Lessons learned

Mistakes already made in this repository and the rule each one gave. Read before starting.

Add an entry when a mistake teaches a rule that will apply again. Number entries in order (`L1`, `L2`, …). Each one starts with the rule in bold, then says what happened and where (pull request or file). The repository is public: no secrets or personal data.

## L1

**Before pushing, check the author and committer of every new commit: both must be a GitHub `users.noreply.github.com` address.**

On the T001 branch, no Git identity was configured, so Git built an address from the computer's user and host name, and a quiet commit hid its warning. The first check read the previous commit instead of the new one; check with `git log --format='%ae %ce' origin/main..HEAD`.

## L2

**A check must fail when it cannot run. Test that case, not only the finding.**

On the T001 branch, the pre-commit hook trusted gitleaks' exit code, but gitleaks 8.30.1 exits 0 when it cannot read Git. `scripts/scan-secrets.sh` now also fails when the log contains an error.

## L3

**In every new clone or worktree, run `git hook run pre-commit` before the first commit: installing the hooks does not prove that Git finds them.**

On the T002 branch, the worktree's own `core.hooksPath` pointed to a folder that did not exist and overrode `.husky/_`, so commits would have skipped gitleaks and Biome without a word. `git config --show-origin --show-scope --get-all core.hooksPath` shows the source, and `git config --worktree --unset core.hooksPath` removes the worktree value.

## L4

**When a test guards a protection, remove the protection and watch the test fail.**

On the T002 branch, the test that checks that no secret is logged also passed with `onAPIError: { throw: true }` removed: its simulated failure happened before the protected code. It needed failures at each depth (`src/lib/auth/auth-logs.integration.test.ts`).

## L5

**Check what a security library relaxes in test mode, and force the protection on.**

On the T002 branch, two cross-site request tests got 200 instead of 403 because Better Auth skips its origin check when `NODE_ENV` is `test` or any `TEST` variable is set. `src/lib/auth/auth.ts` sets `disableOriginCheck: false`.

## L6

**In end-to-end tests, look only at what is on screen, and run the whole suite, not only the new file: Next.js keeps earlier pages in the document, hidden.**

On the T003 branch, text lookups also matched the hidden account list, so tests passed alone and failed once other tests had added accounts. Use `getByRole`, which skips hidden pages, or filter with `{ visible: true }` (`e2e/accounts.spec.ts`).

## L7

**Leave room below the last button of a screen for a toast, and let the page scroll there.**

On the T003 branch, the « Compte créé. » toast covered « Terminé » on a 360 px screen that could not scroll further, so the test's pointer rested under the toast and the button never became free (`src/app/portal/layout.tsx`).

## L8

**When you take someone's access away, also revoke what they could have kept to get back in, not only what is addressed to them.**

On the T003 branch, deactivating an admin cancelled only the links of their own account: a reset link they had made for another admin still worked. The plan called this outside the task; the security review showed the attack (`src/lib/accounts/accounts.ts`).

## L9

**To keep a secret out of test output, make tests fail on purpose and search what they print: Playwright also quotes addresses that a test never handed to it.**

After T003, a failing `toHaveURL()` could print a token kept in the address of a page that had opened a link, even without `page.goto()`. `e2e/support/links.ts` hides what follows `?` or `#` in `expectAddress()`, and CI hides what follows `activate#`; a token printed on its own is still not caught.

## L10

**In a new worktree, check that `.husky/_` and `src/generated/prisma` exist: a passing hook check can come from another checkout's hooks.**

On the T005 branch, `node_modules` was copied in, so `pnpm install` ran neither `prepare` nor `postinstall`, and `git hook run pre-commit` passed through the main checkout's hooks. `pnpm run prepare` and `pnpm run postinstall` fixed it.

## L11

**To say where a connection goes, ask the driver that connects. Reading the address a second way can give another answer.**

After T003, `pnpm admin:create` built the database name with `new URL()`, but the PostgreSQL driver also reads `host` and `port` from the query string and takes a missing port from `PGPORT`, so the prompt could show one server while the command changed another. `describeDatabase` now reads these from a `pg` client that does not connect until asked (`src/lib/accounts/admin-cli.ts`).

## L12

**Check the column type in the migration before casting a raw SQL parameter.**

A Prisma `String @id @default(uuid(7))` column is `TEXT` in PostgreSQL, not `uuid`: on the T006 branch, `AND "id" <> ${exceptId}::uuid` failed with `operator does not exist: text <> uuid`. Read `prisma/migrations/` for the real type, or let the column decide the cast.

## L13

**After a client-side navigation, wait for something only the new screen shows; an element that was already visible proves nothing.**

CI failed on the T009 branch: after « Tout effacer », the test waited for a card already on screen, then changed a filter while Next.js still showed the old form, so the old search stayed in the address. Wait for the cleared filters (`e2e/catalogue-browse.spec.ts`).

## L14

**A CI job that runs `next typegen` or `next build` needs the app's dummy environment, even with no database to reach.**

On the #32 branch, splitting `Verify` failed `pnpm typecheck` with `DATABASE_URL: is missing`: `next typegen` loads `next.config.ts`, which validates `DATABASE_URL`, `BETTER_AUTH_URL` and `BETTER_AUTH_SECRET`. Give every such job the same dummy values (`.github/workflows/ci.yml`).

## L15

**When moving files, also grep configuration and docs for the old paths: nothing compiles them, so no check will catch a stale one.**

In #30, `src/lib/` was grouped by domain but `components.json` still pointed `aliases.utils` at `@/lib/utils`, so the next `shadcn add` would have generated a broken import, and `docs/lessons-learned.md` kept four old flat paths. Search the repository for the old paths, including tool config, in the same change.
