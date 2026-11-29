# Lessons learned

Mistakes already made in this repository and the rule each one gave. Read before starting.

Add an entry when a mistake teaches a rule that will apply again. Number entries in order
(`L1`, `L2`, …). Each one starts with the rule in bold, then says what happened and where (pull
request or file). The repository is public: no secrets or personal data.

## L1

**Before pushing, check the author and committer of every new commit: both must be a GitHub
`users.noreply.github.com` address.**

On the T001 branch, no Git identity was configured, so Git built an email address from the
computer's user name and host name. Committing quietly hid its warning, and the first check read
the previous commit instead of the new one. The commits were re-stamped before being pushed. Check
with `git log --format='%ae %ce' origin/main..HEAD`.

## L2

**A check must fail when it cannot run. Test that case, not only the finding.**

On the T001 branch, the first pre-commit hook trusted the exit code of gitleaks. gitleaks 8.30.1
exits 0 and reports no leaks when it cannot read Git, so nothing would have been scanned.
`scripts/scan-secrets.sh` now also fails when the gitleaks log contains an error.
