#!/usr/bin/env bash
#
# Unattended Headless Buy sandbox run on a Linux Android pod (after `yarn install`
# and with an emulator or device reachable through adb).
#
# Steps: resolve the main-e2e APK (path or URL), optionally repack it for the
# UAT cluster, run the SmokeHeadlessBuySandbox spec on Android, and write a JSON
# result (status pass|fail|needs-remint|blocked, per-test results, screenshots).
#
# Env (names only; never echo values):
#   MM_ANDROID_APK_PATH        main-e2e APK path or http(s) URL (required)
#   MM_REPACK_UAT              true to repack with builds.yml main-e2e-uat (MM_API_ENV=uat)
#   MM_INFURA_PROJECT_ID       required when MM_REPACK_UAT=true (the MM_INFURA_PROJECT_ID
#                              secret). It is inlined into the bundle; without it
#                              NetworkController throws and the app dies with
#                              "Engine does not exist". The local .js.env is never read.
#   HEADLESS_BUY_RESULT_PATH   result JSON path (default test-reports/headless-buy-sandbox/result.json)
#   TRANSAK_SANDBOX_ACCESS_TOKEN or TRANSAK_SANDBOX_ACCESS_TOKEN_FILE
#   TRANSAK_SANDBOX_FAILED_ACCESS_TOKEN or TRANSAK_SANDBOX_FAILED_ACCESS_TOKEN_FILE (optional, +failed case)
#   TRANSAK_SANDBOX_API_KEY    optional; else read from the exp client-config flags
#   HEADLESS_BUY_SANDBOX_REGION us|eu, ANDROID_AVD_NAME, APPIUM_RETRIES_OVERRIDE (default 0)
#
# Exit codes: 0 pass, 1 fail, 2 needs-remint, 3 blocked.

set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT" || exit 1

RESULT_PATH="${HEADLESS_BUY_RESULT_PATH:-test-reports/headless-buy-sandbox/result.json}"
mkdir -p "$(dirname "$RESULT_PATH")"
OUT_DIR="$(cd "$(dirname "$RESULT_PATH")" && pwd)"
RESULT_PATH="$OUT_DIR/$(basename "$RESULT_PATH")"
RUN_LOG="$OUT_DIR/headless-buy-sandbox-run.log"
REPORT_JSON="$OUT_DIR/playwright-report.json"
rm -f "$REPORT_JSON"
: > "$RUN_LOG"

log() { printf '[headless-buy-sandbox] %s\n' "$*" | tee -a "$RUN_LOG"; }

finish() {
  local status
  status="$(yarn tsx scripts/headless-buy-sandbox-result.ts \
    --out "$RESULT_PATH" --report "$REPORT_JSON" --log "$RUN_LOG" "$@" | tail -n 1)"
  log "status: ${status:-fail} (result: $RESULT_PATH)"
  case "$status" in
    pass) exit 0 ;;
    needs-remint) exit 2 ;;
    blocked) exit 3 ;;
    *) exit 1 ;;
  esac
}

# 1. APK
APK="${MM_ANDROID_APK_PATH:-}"
if [[ -z "$APK" ]]; then
  log 'MM_ANDROID_APK_PATH is not set'
  finish --reason 'MM_ANDROID_APK_PATH is not set'
fi
if [[ "$APK" =~ ^https?:// ]]; then
  log 'Downloading the main-e2e APK'
  if ! curl -fsSL --retry 3 -o "$OUT_DIR/main-e2e.apk" "$APK"; then
    finish --reason 'APK download failed'
  fi
  APK="$OUT_DIR/main-e2e.apk"
fi
if [[ ! -f "$APK" ]]; then
  finish --reason "APK not found at $APK"
fi
APK="$(cd "$(dirname "$APK")" && pwd)/$(basename "$APK")"

# 2. Optional UAT repack (JS bundle only; MM_API_ENV is inlined into the bundle)
if [[ "${MM_REPACK_UAT:-false}" == 'true' ]]; then
  if [[ -z "${MM_INFURA_PROJECT_ID:-}" ]]; then
    log 'MM_INFURA_PROJECT_ID is not set (required for the UAT repack)'
    finish --reason 'MM_INFURA_PROJECT_ID is not set (required for the UAT repack)'
  fi
  REPACKED="$OUT_DIR/main-e2e-uat.apk"
  log 'Repacking the APK with builds.yml main-e2e-uat'
  (
    eval "$(node scripts/apply-build-config.js main-e2e-uat --export)"
    # Bundle-time flags the CI Android E2E repack sets on top of builds.yml
    # (build-android-e2e.yml); builds.yml main-e2e does not carry them.
    export PLATFORM=android
    export E2E=true
    export E2E_MOCK_OAUTH=true
    export MM_SECURITY_ALERTS_API_ENABLED=true
    export MM_POOLED_STAKING_ENABLED=true
    # Metro's transform cache key ignores inlined env values, so keep this
    # profile apart from other local bundles (for example one built without
    # MM_INFURA_PROJECT_ID) instead of reusing their transforms.
    export METRO_TRANSFORM_PROFILE=headless-buy-sandbox-uat
    export REPACK_SOURCE_APK="$APK"
    export REPACK_OUTPUT_APK="$OUT_DIR/main-e2e-uat.tmp.apk"
    export REPACK_FINAL_APK="$REPACKED"
    export REPACK_WORKING_DIR="$OUT_DIR/repack-working"
    # apktool refuses to decode into a directory left by a failed run.
    rm -rf "$REPACK_WORKING_DIR"
    # Same heap as the CI repack (build-rc-repack.yml); the default OOMs in Metro.
    export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}"
    export REPACK_SOURCEMAP_PATH="$OUT_DIR/index.android.bundle.map"
    if [[ -z "${REPACK_ANDROID_KEYSTORE_PATH:-}" ]]; then
      # Sign with the standard Android debug credentials (scripts/repack.js
      # defaults), kept in the output dir so nothing lands in the checkout.
      DEBUG_KEYSTORE="$OUT_DIR/debug.keystore"
      if [[ ! -f "$DEBUG_KEYSTORE" ]]; then
        if ! keytool -genkeypair -keystore "$DEBUG_KEYSTORE" \
          -storepass android -keypass android -alias androiddebugkey \
          -keyalg RSA -keysize 2048 -validity 10000 \
          -dname 'CN=Android Debug,O=Android,C=US'; then
          echo 'keytool failed to create the debug keystore (is a JDK on PATH?)'
          exit 1
        fi
      fi
      export REPACK_ANDROID_KEYSTORE_PATH="$DEBUG_KEYSTORE"
      export REPACK_ANDROID_KEYSTORE_PASSWORD=android
      export REPACK_ANDROID_KEYSTORE_ALIAS=androiddebugkey
      export REPACK_ANDROID_KEY_PASSWORD=android
    fi
    yarn build:repack:android
  ) >> "$RUN_LOG" 2>&1
  if [[ $? -ne 0 || ! -f "$REPACKED" ]]; then
    finish --reason 'UAT repack failed (see run log)'
  fi
  APK="$REPACKED"
fi

# 3. Run the spec on Android
log 'Running SmokeHeadlessBuySandbox on android-smoke'
ANDROID_APK_PATH="$APK" \
  PLAYWRIGHT_JSON_OUTPUT_FILE="$REPORT_JSON" \
  APPIUM_RETRIES_OVERRIDE="${APPIUM_RETRIES_OVERRIDE:-0}" \
  yarn appium-smoke:android --grep SmokeHeadlessBuySandbox 2>&1 | tee -a "$RUN_LOG"

# 4. Result
finish
