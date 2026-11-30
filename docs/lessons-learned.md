# Lessons learned

Mistakes already made in this repository and the rule each one gave. Read before starting. Add an
entry when a mistake teaches a rule that will apply again. Number entries in order (`L1`, `L2`, …).
Each one starts with the rule in bold, then says what happened and where (pull request or file). The
repository is public: no secrets or personal data.

**L1 — Commit identity.** Before pushing, check the author and committer of every new commit: both
must be a GitHub `users.noreply.github.com` address. On the T001 branch, no Git identity was
configured, so Git built an email address from the computer's user name and host name. Committing
quietly hid its warning, and the first check read the previous commit instead of the new one. The
commits were re-stamped before being pushed. Check with `git log --format='%ae %ce' origin/main..HEAD`.

**L2 — A check must fail when it cannot run.** Test that case, not only the finding. On the T001
branch, the first pre-commit hook trusted the exit code of gitleaks. gitleaks 8.30.1 exits 0 and
reports no leaks when it cannot read Git, so nothing would have been scanned.
`scripts/scan-secrets.sh` now also fails when the gitleaks log contains an error.

**L3 — Prove the hook runs in this checkout.** In every new clone or worktree, run
`git hook run pre-commit` before the first commit: installing the hooks does not prove that Git
finds them. On the T002 branch, the worktree had its own `core.hooksPath`, which pointed to a folder
that did not exist. It overrode the `.husky/_` value that `pnpm install` writes, so commits would
have skipped gitleaks and Biome without a word.
`git config --show-origin --show-scope --get-all core.hooksPath` shows where each value comes from;
`git config --worktree --unset core.hooksPath` removes the worktree's own value, and
`git -c core.hooksPath=.husky/_ commit` overrides it for one command.

**L4 — Test the protection by removing it.** When a test guards a protection, remove the protection
and watch the test fail. On the T002 branch, the test that checks that no secret is logged passed at
once; it still passed with `onAPIError: { throw: true }` removed, because its simulated database
failure happened before the code that setting protects. It needed failures at each depth
(`src/lib/auth-logs.integration.test.ts`).

**L5 — Force on what a security library relaxes for tests.** Check what it relaxes in test mode. On
the T002 branch, two tests of requests sent from another site got 200 instead of 403: Better Auth
skips its origin check when `NODE_ENV` is `test`, and also when any `TEST` variable is set.
`src/lib/auth.ts` sets `disableOriginCheck: false`.

**L6 — In end-to-end tests, look only at what is on screen, and run the whole suite.** Next.js keeps
earlier pages in the document, hidden. On the T003 branch, text lookups also matched the hidden
account list: they passed alone and failed in the full run, once other tests had added accounts. Use
`getByRole`, which skips hidden pages, or filter with `{ visible: true }` (`e2e/accounts.spec.ts`).

**L7 — Leave room below the last button for a toast, and let the page scroll there.** On the T003
branch, the « Compte créé. » toast covered « Terminé » on a 360 px screen, at the bottom of a page
that could not scroll further. The pointer of the test rested under the toast, which paused it, so
the button never became free (`src/app/portal/layout.tsx`).

**L8 — Revoke what can get an account back in, not only what is addressed to it.** When you take
someone's access away, also revoke the links they could have kept. On the T003 branch, deactivating
an admin cancelled only the links of their own account; a reset link they had made for another
admin still worked, so they could take that account over. The plan listed this as outside the task,
which understated it; the security review showed the attack (`src/lib/accounts.ts`).

**L9 — Keep secrets out of test output by making tests fail on purpose and searching what they
print.** Playwright also quotes addresses that a test never handed to it. After T003, a failing
`toHaveURL()` could print a token: a page that has opened a link keeps it in its address, even when
the test did not use `page.goto()`. Temporary tests showed that a reload that starts and then stalls
prints it too; no earlier test reloaded such a page. `e2e/support/links.ts` now compares addresses
with what follows `?` or `#` hidden (`expectAddress()`), and replaces the error of its own reload. A
page that loads again by itself can still make Playwright print its address, so CI also hides what
follows `activate#` in the end-to-end output (`.github/workflows/ci.yml`). That net does not catch a
token printed on its own, so the rule on tests still applies.

**L10 — In a new worktree, check that `.husky/_` and `src/generated/prisma` exist.** A passing hook
check can come from another checkout's hooks. On the T005 branch, the worktree arrived with
`node_modules` copied in; `pnpm install` finished at once and ran neither `prepare` nor `postinstall`.
`git hook run pre-commit` still passed, because the worktree's `core.hooksPath` pointed to the main
checkout's hooks, and a commit made with `git -c core.hooksPath=.husky/_` would have skipped gitleaks
and Biome. `pnpm run prepare` and `pnpm run postinstall` fixed it.

**L11 — To say where a connection goes, ask the driver that connects.** Reading the address a second
way can give another answer. After T003, `pnpm admin:create` asked for a "yes" under a database name
built with `new URL()`, but the PostgreSQL driver also reads `host` and `port` from the query string,
decodes the server name, and takes a missing port from `PGPORT`. The prompt could show one server
while the command changed another. `describeDatabase` now reads these from a `pg` client, which does
not connect until asked (`src/lib/admin-cli.ts`); a test compares them with what the app's adapter
asks a stand-in server.

**L12 — Check the migration before casting a raw SQL parameter.** A Prisma `String @id
@default(uuid(7))` column is `TEXT` in PostgreSQL, not `uuid`. On the T006 branch,
`AND "id" <> ${exceptId}::uuid` failed with `operator does not exist: text <> uuid`; read
`prisma/migrations/` for the column's real type, or let the column decide the cast.
