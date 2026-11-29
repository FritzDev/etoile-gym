#!/bin/sh
# Runs the gitleaks command given as arguments, used by the pre-commit hook and CI.
# gitleaks exits 0 when it cannot read Git, so its log is checked too.

if report=$("$@" --no-banner --no-color --redact 2>&1); then
  status=0
else
  status=$?
fi
printf '%s\n' "$report" >&2

if [ "$status" -ne 0 ]; then
  exit "$status"
fi
if printf '%s\n' "$report" | grep -q ' ERR '; then
  echo "gitleaks could not complete the scan." >&2
  exit 1
fi
