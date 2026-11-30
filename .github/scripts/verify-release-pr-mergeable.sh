#!/bin/bash

#
# verify-release-pr-mergeable.sh
#
# Fails unless a release PR into stable has no conflicts, its required checks passed, and it meets
# every stable branch rule (approvals, required reviewers), as reported by GitHub's mergeStateStatus.
# The criteria are configured only in the stable rulesets. reviewDecision is not used: it is null
# once the ruleset has a required-reviewers rule.
#
# mergeStateStatus is computed for the caller, so GH_TOKEN must be able to read release-team
# membership (members: read). The default workflow token cannot, and always reads BLOCKED.
#
# Environment Variables (required):
#   PR_NUMBER         - The release PR to verify
#   GH_TOKEN          - GitHub API token with members: read (the repository is public)
#   GITHUB_REPOSITORY - Repository in format "owner/repo"
#
# Environment Variables (optional):
#   CHECKS_TOKEN      - Token with checks: read for the required checks (default: GH_TOKEN)
#   EXPECTED_SHA      - Fail unless the PR head is this commit
#
# Outputs (GITHUB_OUTPUT):
#   head_sha          - The PR head commit the merge state applies to
#

set -euo pipefail

# Head and merge state are read together so they describe the same commit.
# mergeable and mergeStateStatus are computed asynchronously and read UNKNOWN until ready.
for _ in 1 2 3 4 5 6; do
  read -r BASE_REF HEAD_SHA MERGEABLE MERGE_STATE < <(gh pr view "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" \
    --json baseRefName,headRefOid,mergeable,mergeStateStatus \
    --jq '"\(.baseRefName) \(.headRefOid) \(.mergeable) \(.mergeStateStatus)"')
  if [[ "$MERGEABLE" != "UNKNOWN" && "$MERGE_STATE" != "UNKNOWN" ]]; then
    break
  fi
  sleep 10
done

if [[ "$BASE_REF" != "stable" || "$MERGEABLE" != "MERGEABLE" || ! "$MERGE_STATE" =~ ^(CLEAN|UNSTABLE|HAS_HOOKS)$ ]]; then
  echo "::error::Release PR #${PR_NUMBER} must be an open, non-draft PR into stable with no conflicts that meets the stable branch rules (approvals, required checks). Base: ${BASE_REF}, mergeable: ${MERGEABLE}, merge state: ${MERGE_STATE}."
  exit 1
fi

if ! GH_TOKEN="${CHECKS_TOKEN:-$GH_TOKEN}" gh pr checks "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" --required; then
  echo "::error::Release PR #${PR_NUMBER} has required checks that are failing or still running."
  exit 1
fi

if [[ -n "${EXPECTED_SHA:-}" && "$HEAD_SHA" != "$EXPECTED_SHA" ]]; then
  echo "::error::Release PR #${PR_NUMBER} head moved to ${HEAD_SHA} (expected ${EXPECTED_SHA}). Re-run on the current head."
  exit 1
fi

echo "head_sha=${HEAD_SHA}" >> "${GITHUB_OUTPUT:-/dev/null}"
echo "Release PR #${PR_NUMBER} meets the stable branch rules at ${HEAD_SHA} (merge state: ${MERGE_STATE})."
