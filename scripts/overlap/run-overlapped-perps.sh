#!/bin/zsh
cd /Users/racitores/DEV/metamask-mobile-coverage-proto || exit 1
rm -rf .stryker-tmp /tmp/overlapped-cv-cov /tmp/overlapped-perps-report.json

echo "=== STEP 1: baseline CV coverage start $(date +%T)"
T0=$(date +%s)
TEST_OS=ios npx jest -c jest.config.view.js app/components/UI/Perps/Views/PerpsHomeView/PerpsHomeView.view.test.tsx \
  --coverage --coverageReporters=json --coverageDirectory=/tmp/overlapped-cv-cov --forceExit --silent > /tmp/overlapped-cv.log 2>&1
EC1=$?
T1=$(date +%s)
echo "=== STEP 1 exit=$EC1 duration=$((T1-T0))s"
ls -lh /tmp/overlapped-cv-cov/coverage-final.json

echo "=== STEP 2: overlapped analyze start $(date +%T)"
T2=$(date +%s)
TEST_OS=ios /tmp/overlapped-tool/node_modules/.bin/overlapped analyze \
  --runner jest \
  --reference-coverage /tmp/overlapped-cv-cov/coverage-final.json \
  --include "app/components/UI/Perps/Views/PerpsHomeView/PerpsHomeView.test.tsx" \
  --concurrency 8 \
  --report /tmp/overlapped-perps-report.json > /tmp/overlapped-analyze.log 2>&1
EC2=$?
T3=$(date +%s)
echo "=== STEP 2 exit=$EC2 duration=$((T3-T2))s"

echo "=== STEP 3: overlapped prune --dry-run"
/tmp/overlapped-tool/node_modules/.bin/overlapped prune \
  --report /tmp/overlapped-perps-report.json \
  --dry-run > /tmp/overlapped-prune.log 2>&1
EC3=$?
echo "=== STEP 3 exit=$EC3"
echo "ALL DONE total=$((T3-T0))s"
