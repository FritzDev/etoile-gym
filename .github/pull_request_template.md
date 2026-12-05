<!--
The repository is public: anyone can read this description. Write in English, and
keep real names, emails, paths and secrets out of it (CLAUDE.md → This repository
is public).
-->

## Summary

<!--
What changes and why. Link the issue this pull request closes. Task pull requests
target dev (docs/DECISIONS.md → 054). When a criterion can only be checked on the
deployment, write "Part of #N" instead: the issue is closed by hand after the release.
-->

Closes #

## Acceptance criteria

### Verified

<!--
Copy the issue's criteria this pull request verifies, one per line, and tick the
ones verified. For example: - [x] <criterion>
-->

- [ ] `<criterion>`

### Not verified, and where they moved

<!--
Merging into dev closes the issue, so a criterion that could not be verified must move to
an open issue before the merge (docs/DECISIONS.md → 029). Say which criterion and
where it went; replace this line with "None." only when every criterion is verified.
-->

CRITERION → #ISSUE, or None.

## How it was tested

<!--
The commands you ran, the tests you added, and what a reviewer should try by
hand. Say if something could not be tested, and why.
-->

## Public repository checklist

- [ ] No secret, token, connection string or `.env*` file is committed (only `.env.example` with placeholders).
- [ ] Every name, email and address is invented (`@example.com` only), and no database dump, PDF, photo or import file is included.
- [ ] Every new commit's author and committer is a GitHub noreply address (`users.noreply.github.com`, or GitHub's own `noreply@github.com` for commits made in its web UI), never an address built from the computer's name (L1; check with `git log --format='%ae %ce' origin/dev..HEAD`, or `origin/main..HEAD` for a hotfix).
