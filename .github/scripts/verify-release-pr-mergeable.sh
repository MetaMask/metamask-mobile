#!/bin/bash

#
# verify-release-pr-mergeable.sh
#
# Fails unless a release PR into stable is ready for a production build or OTA:
#   - open, non-draft, targeting stable
#   - no merge conflicts (mergeable)
#   - every required CI check succeeded on the PR head
#   - GitHub reports it mergeable under the stable rulesets (mergeStateStatus not BLOCKED)
#
# mergeStateStatus is computed for the caller. The stable ruleset requires release-team approvals,
# so GH_TOKEN must be able to read org team membership (members: read). The default workflow token
# cannot, and always reads BLOCKED. reviewDecision is not used: it is null once the ruleset has a
# required-reviewers rule.
#
# Environment Variables (required):
#   PR_NUMBER         - The release PR to verify
#   GH_TOKEN          - Token with pull_requests: read and members: read
#   GITHUB_REPOSITORY - Repository in format "owner/repo"
#
# Environment Variables (optional):
#   CHECKS_TOKEN      - Token with checks: read for the required checks (default: GH_TOKEN)
#   REQUIRED_CHECKS   - Newline-separated check run names that must succeed on the PR head
#                       (default: "Check all jobs pass")
#   EXPECTED_SHA      - Fail unless the PR head is this commit
#
# Outputs (GITHUB_OUTPUT):
#   head_sha          - The PR head commit the checks apply to
#

set -euo pipefail

REQUIRED_CHECKS="${REQUIRED_CHECKS:-Check all jobs pass}"
CHECKS_TOKEN="${CHECKS_TOKEN:-$GH_TOKEN}"

# Head, mergeable and merge state are read together so they describe the same commit.
# mergeable and mergeStateStatus are computed asynchronously and read UNKNOWN until ready.
for _ in 1 2 3 4 5 6; do
  PR_JSON=$(gh pr view "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" \
    --json state,isDraft,baseRefName,headRefOid,mergeable,mergeStateStatus)
  MERGEABLE=$(jq -r '.mergeable' <<< "$PR_JSON")
  MERGE_STATE=$(jq -r '.mergeStateStatus' <<< "$PR_JSON")
  if [[ "$MERGEABLE" != "UNKNOWN" && "$MERGE_STATE" != "UNKNOWN" ]]; then
    break
  fi
  sleep 10
done

STATE=$(jq -r '.state' <<< "$PR_JSON")
IS_DRAFT=$(jq -r '.isDraft' <<< "$PR_JSON")
BASE_REF=$(jq -r '.baseRefName' <<< "$PR_JSON")
HEAD_SHA=$(jq -r '.headRefOid' <<< "$PR_JSON")

FAILURES=()
SUMMARY=()

if [[ "$STATE" == "OPEN" && "$IS_DRAFT" == "false" && "$BASE_REF" == "stable" ]]; then
  SUMMARY+=("PASS | Open, non-draft PR into stable")
else
  SUMMARY+=("FAIL | Open, non-draft PR into stable (state: ${STATE}, draft: ${IS_DRAFT}, base: ${BASE_REF})")
  FAILURES+=("must be an open, non-draft PR into stable")
fi

if [[ -n "${EXPECTED_SHA:-}" && "$HEAD_SHA" != "$EXPECTED_SHA" ]]; then
  SUMMARY+=("FAIL | Head is ${EXPECTED_SHA} (got ${HEAD_SHA})")
  FAILURES+=("head moved to ${HEAD_SHA} (expected ${EXPECTED_SHA}), re-run on the current head")
fi

if [[ "$MERGEABLE" == "MERGEABLE" ]]; then
  SUMMARY+=("PASS | No merge conflicts")
else
  SUMMARY+=("FAIL | No merge conflicts (mergeable: ${MERGEABLE})")
  FAILURES+=("is not mergeable into stable (mergeable: ${MERGEABLE})")
fi

while IFS= read -r CHECK_NAME; do
  [[ -z "$CHECK_NAME" ]] && continue
  # The most recent run of the check on the head commit wins, so a successful re-run counts.
  CHECK_RESULT=$(GH_TOKEN="$CHECKS_TOKEN" gh api -X GET \
    "repos/${GITHUB_REPOSITORY}/commits/${HEAD_SHA}/check-runs" \
    -f check_name="$CHECK_NAME" -f per_page=100 \
    --jq '.check_runs | sort_by(.started_at) | last | if . == null then "missing" else (.conclusion // .status) end')
  if [[ "$CHECK_RESULT" == "success" ]]; then
    SUMMARY+=("PASS | Required check \"${CHECK_NAME}\"")
  else
    SUMMARY+=("FAIL | Required check \"${CHECK_NAME}\" (${CHECK_RESULT})")
    FAILURES+=("required check \"${CHECK_NAME}\" is ${CHECK_RESULT} on ${HEAD_SHA}")
  fi
done <<< "$REQUIRED_CHECKS"

case "$MERGE_STATE" in
  CLEAN | UNSTABLE | HAS_HOOKS)
    SUMMARY+=("PASS | Stable branch rules (merge state: ${MERGE_STATE})")
    ;;
  BLOCKED)
    SUMMARY+=("FAIL | Stable branch rules (merge state: BLOCKED)")
    FAILURES+=("is BLOCKED by the stable branch rules: it needs 2 release-team approvals on the current head")
    ;;
  *)
    SUMMARY+=("FAIL | Stable branch rules (merge state: ${MERGE_STATE})")
    FAILURES+=("does not meet the stable branch rules (merge state: ${MERGE_STATE})")
    ;;
esac

echo "Release PR #${PR_NUMBER} at ${HEAD_SHA}:"
printf '  %s\n' "${SUMMARY[@]}"

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### Release PR #${PR_NUMBER} at \`${HEAD_SHA}\`"
    echo ""
    echo "| Result | Requirement |"
    echo "| --- | --- |"
    printf '| %s |\n' "${SUMMARY[@]}"
  } >> "$GITHUB_STEP_SUMMARY"
fi

if [[ ${#FAILURES[@]} -gt 0 ]]; then
  for FAILURE in "${FAILURES[@]}"; do
    echo "::error::Release PR #${PR_NUMBER} ${FAILURE}."
  done
  exit 1
fi

echo "head_sha=${HEAD_SHA}" >> "${GITHUB_OUTPUT:-/dev/null}"
echo "Release PR #${PR_NUMBER} meets the stable branch rules at ${HEAD_SHA}."
