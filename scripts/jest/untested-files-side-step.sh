#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$ROOT"

TEST_FILE="${UNTESTED_SIDE_TEST:-app/util/identity/hooks/useAuthentication/useSignOut.test.ts}"
SHARD_FINAL="${1:-./tests/coverage/coverage-final.json}"
OUT="${2:-$SHARD_FINAL}"
SIDE_DIR="${UNTESTED_SIDE_DIR:-./tests/coverage/side}"

[[ -f "$TEST_FILE" ]] || { echo "test file not found: $TEST_FILE" >&2; exit 2; }
[[ -f "$SHARD_FINAL" ]] || { echo "shard coverage-final not found: $SHARD_FINAL" >&2; exit 2; }

mkdir -p "$SIDE_DIR"
rm -f "$SIDE_DIR/coverage-final.json"

unset JEST_SKIP_UNTESTED_FILES || true

yarn jest --config jest.config.js "$TEST_FILE" \
  --coverage --coverageReporters=json --coverageDirectory="$SIDE_DIR" \
  --maxWorkers=8 --silent --forceExit

node "$ROOT/scripts/jest/merge-untested-coverage.mjs" \
  "$SHARD_FINAL" "$SIDE_DIR/coverage-final.json" "$OUT"
