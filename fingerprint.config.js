/* eslint-disable import-x/no-commonjs */
/** @type {import('@expo/fingerprint').Config} */

/**
 * This config is used when generating an EAS fingerprint for the project.
 * Docs - https://docs.expo.dev/versions/latest/sdk/fingerprint/#fingerprintconfigjs
 */

// Expo loads this CommonJS config synchronously in Node. These builtins run
// the autolinking CLI and resolve patch paths from the Yarn lockfile.
/* eslint-disable import-x/no-nodejs-modules */
const { execSync } = require('node:child_process');
const { readdirSync, readFileSync } = require('node:fs');
const { posix } = require('node:path');
/* eslint-enable import-x/no-nodejs-modules */

const PATCHES_DIRECTORY = '.yarn/patches';
const PATCH_SOURCE_REASON = 'Detect native dependency patch changes.';

// These packages shape the native build independently of autolinking.
const ALWAYS_NATIVE_PACKAGES = [
  'react-native',
  '@react-native/gradle-plugin',
  '@react-native/codegen',
  'expo-modules-autolinking',
  'expo-modules-core',
];

/**
 * Combines native build dependencies with Expo modules and React Native
 * libraries discovered on iOS and Android.
 *
 * Falls back to `null` when discovery is unavailable so callers can hash every
 * dependency source conservatively.
 *
 * @returns {Set<string> | null}
 */
function getNativePackageNames() {
  try {
    const expoResolutions = ['ios', 'android'].map((platform) =>
      JSON.parse(
        execSync(
          `yarn expo-modules-autolinking resolve -p ${platform} --json`,
          {
            stdio: ['pipe', 'pipe', 'ignore'],
          },
        ).toString(),
      ),
    );
    const reactNativeConfigurations = ['ios', 'android'].map((platform) =>
      JSON.parse(
        execSync(
          `yarn expo-modules-autolinking react-native-config --platform ${platform} --json`,
          {
            stdio: ['pipe', 'pipe', 'ignore'],
          },
        ).toString(),
      ),
    );

    return new Set([
      ...ALWAYS_NATIVE_PACKAGES,
      ...expoResolutions.flatMap(({ modules }) =>
        modules.map(({ packageName }) => packageName),
      ),
      ...reactNativeConfigurations.flatMap(({ dependencies }) =>
        Object.keys(dependencies),
      ),
    ]);
  } catch {
    // Conservative mode includes every dependency source in the fingerprint.
    return null;
  }
}

const nativePackages = getNativePackageNames();

/**
 * Classifies patches by the package names in Yarn's resolved patch locators.
 * A single patch can be shared by multiple packages.
 *
 * @param {Set<string>} packageNames
 * @returns {Map<string, boolean>}
 */
function getNativeStatusByPatchPath(packageNames) {
  // Keep parser load failures inside the patch-directory fallback.
  const { load } = require('js-yaml');
  const lockfile = load(readFileSync('yarn.lock', 'utf8'));
  const patchStatusByPath = new Map();

  for (const { resolution } of Object.values(lockfile)) {
    if (typeof resolution !== 'string') {
      continue;
    }

    const locator = /^((?:@[^/@]+\/)?[^/@]+)@patch:[^#]+#(.+)$/u.exec(
      resolution,
    );
    if (!locator) {
      continue;
    }

    const [, packageName, selectorWithParams] = locator;
    // Yarn separates locator parameters with `::` and decodes the selector
    // before splitting it into individual patch paths.
    const selector = decodeURIComponent(selectorWithParams.split('::', 1)[0]);
    for (const patchPath of selector.split('&')) {
      const pathWithoutFlags = patchPath.slice(patchPath.lastIndexOf('!') + 1);
      if (!pathWithoutFlags.startsWith('~/')) {
        continue;
      }

      const filePath = posix.normalize(pathWithoutFlags.slice(2));
      patchStatusByPath.set(
        filePath,
        packageNames.has(packageName) ||
          patchStatusByPath.get(filePath) === true,
      );
    }
  }
  return patchStatusByPath;
}

/**
 * Registers native and unclassified patches so their paths and contents
 * contribute to the fingerprint. Conservative mode tracks the whole directory.
 *
 * @param {Set<string> | null} packageNames
 * @returns {import('@expo/fingerprint').HashSource[]}
 */
function getNativePatchSources(packageNames) {
  const allPatchSources = [
    {
      type: 'dir',
      filePath: PATCHES_DIRECTORY,
      reasons: [PATCH_SOURCE_REASON],
    },
  ];

  if (!packageNames) {
    return allPatchSources;
  }

  try {
    const patchStatusByPath = getNativeStatusByPatchPath(packageNames);
    return readdirSync(PATCHES_DIRECTORY, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isFile() &&
          entry.name.endsWith('.patch') &&
          patchStatusByPath.get(`${PATCHES_DIRECTORY}/${entry.name}`) !== false,
      )
      .sort(({ name: left }, { name: right }) =>
        left < right ? -1 : left > right ? 1 : 0,
      )
      .map(({ name }) => ({
        type: 'file',
        filePath: `${PATCHES_DIRECTORY}/${name}`,
        reasons: [PATCH_SOURCE_REASON],
      }));
  } catch {
    return allPatchSources;
  }
}

const nativePatchSources = getNativePatchSources(nativePackages);

// Accumulates `package.json` content across streamed chunks (see fileHookTransform).
let packageJsonBuffer = '';

const config = {
  // Use a stable I/O limit across Node 24 macOS build environments, where
  // detected CPU counts vary.
  concurrentIoLimit: 4,

  /**
   * Track files and directories under `extraSources` if they affect native code changes.
   *
   * Resolved Yarn patch locators link files to the native package allowlist.
   * Unclassified patch files are tracked as a precaution.
   *
   * Note: `.github/workflows` and `.github/scripts` are tracked as whole directories
   * (`type: 'dir'`) rather than as a hand-picked list of files. This is deliberate:
   * a denylist of "known native-affecting workflows" would silently fail to track any
   * *new* workflow that changes native compilation, which the OTA guardrail (see
   * `docs/nightly-ota-updates.md`) would then treat as fingerprint-unchanged — a false
   * negative that can ship OTA updates over builds with different native code, crashing
   * production. Tracking the whole directory means new workflows affect the fingerprint
   * by default; we only opt out (via `ignorePaths` below) automation we've verified can't
   * touch the compiled native binary (labelers, changelog/Crowdin/notification automation,
   * or test runners like `run-e2e-*.yml` that only execute against an already-built app).
   * This trades a few more false-positive fingerprint invalidations (safe, just forces an
   * occasional unnecessary native rebuild) for eliminating the false-negative risk.
   */
  extraSources: [
    {
      type: 'dir',
      filePath: '.github/workflows',
      reasons: [
        'Detect changes to CI/build/OTA workflows that could affect the native binary.',
      ],
    },
    {
      type: 'dir',
      filePath: '.github/scripts',
      reasons: ['Detect changes to scripts invoked by CI/build/OTA workflows.'],
    },
    {
      type: 'file',
      filePath: 'react-native.config.js',
      reasons: ['Detect react-native.config.js changes.'],
    },
    {
      type: 'file',
      filePath: './scripts/build.sh',
      reasons: ['Detect build configuration changes.'],
    },
    {
      type: 'dir',
      filePath: './scripts/inpage-bridge',
      reasons: ['Detect inpage provider changes bundled into native apps.'],
    },
    ...nativePatchSources,
    {
      type: 'file',
      filePath: './scripts/setup.mjs',
      reasons: ['Detect setup script changes.'],
    },
  ],

  /**
   * Paths excluded from the fingerprint entirely (on top of `@expo/fingerprint`'s own
   * defaults). Every `.github/**` entry below has been verified to only run GitHub metadata
   * automation (labels/comments/notifications), static lint/compliance checks, branch/release
   * bookkeeping, or test execution against an already-built app artifact — none of them
   * can change the compiled native binary or the OTA JS bundle. Entries outside `.github/**`
   * carry their own inline justification.
   *
   * IMPORTANT: this is a denylist by design (see the comment on `extraSources` above).
   * When adding a new workflow/script, it is tracked by default; only add it here once
   * you've confirmed it can't affect the native binary. When in doubt, leave it tracked.
   */
  ignorePaths: [
    // The root `.gitignore`, which `@expo/fingerprint` hashes by default (as the
    // `bareGitIgnore` source). Nothing the native build consumes depends on it. Its only
    // consumer inside fingerprinting is `resolveProjectWorkflowAsync`, which classifies the
    // project as bare or managed (`useCNG`) by running `git check-ignore` against the
    // platform marker files: `android/app/build.gradle`, the Android manifest, and the Xcode
    // `project.pbxproj`. `git check-ignore` never reports a *tracked* file as ignored, and
    // all three markers are committed here, so that classification is pinned to `generic`
    // regardless of this file's contents — verified by adding `ios/MetaMask.xcodeproj/` and
    // both Android markers to `.gitignore` and observing an unchanged fingerprint. Hashing
    // the text therefore adds no signal, and only means edits that cannot reach the native
    // binary (new tooling/log/build-artifact patterns) invalidate every cached native build.
    '.gitignore',

    // .github/scripts own tooling/deps - irrelevant to any workflow's runtime behavior.
    '.github/scripts/node_modules/**',
    '.github/scripts/.yarn/**',
    '.github/scripts/package.json',
    '.github/scripts/tsconfig.json',
    '.github/scripts/yarn.lock',
    '.github/scripts/.gitignore',

    // Shared GitHub-automation helpers (PR templates, labels, issue/PR metadata) and
    // fitness-function lint rules - static checks/bookkeeping, no build logic.
    '.github/scripts/shared/**',
    '.github/scripts/fitness-functions/**',
    '.github/scripts/add-release-label-to-pr-and-linked-issues.ts',
    '.github/scripts/check-pr-has-required-labels.ts',
    '.github/scripts/check-template-and-add-labels.ts',
    '.github/scripts/check-template-and-add-labels.test.ts',
    '.github/scripts/close-release-bug-report-issue.ts',
    '.github/scripts/create-bug-report-issue.ts',
    '.github/scripts/extract-semver.sh',
    '.github/scripts/generate-regression-slack-summary.mjs',
    '.github/scripts/get-next-semver-version.sh',
    '.github/scripts/get-stable-released-version.sh',
    '.github/scripts/resolve-previous-ref.sh',
    '.github/scripts/run-update-release-changelog-mobile.sh',
    '.github/scripts/scripts.types.ts',
    '.github/scripts/validate-pr-commit.sh',

    // QA-owned test orchestration and reporting scripts.
    // New scripts added here are assumed not to affect native compilation.
    '.github/scripts/qa-automation/**',

    // Swaps CI reports: read Sentry or CI artifacts and post to Slack, don't build.
    '.github/scripts/swaps/**',

    // Note: `.github/scripts/bump-ota-version-constants.sh` is intentionally NOT ignored,
    // since it writes OTA version metadata consumed by the release pipeline.

    // PR/issue label and metadata automation.
    '.github/workflows/add-release-label.yml',
    '.github/workflows/add-team-label.yml',
    '.github/workflows/auto-draft-prs.yml',
    '.github/workflows/auto-label-not-ready-for-e2e.yml',
    '.github/workflows/block-stable-main-to-main.yml',
    '.github/workflows/block-stable-sync-to-release.yml',
    '.github/workflows/check-pr-labels.yml',
    '.github/workflows/check-pr-max-lines.yml',
    '.github/workflows/check-template-and-add-labels.yml',
    '.github/workflows/pr-title-linter.yml',
    '.github/workflows/remove-labels-after-pr-closed.yml',
    '.github/workflows/stale-issue-pr.yml',

    // AI/RCA/flaky-test/QA reporting - reads CI history, doesn't build.
    '.github/workflows/ai-pr-risk-analysis.yml',
    '.github/workflows/automated-rca.yml',
    '.github/workflows/remove-rca-needed-label-sheets.yml',
    '.github/workflows/triage-forwarder.yml',
    '.github/workflows/flaky-test-report.yml',
    '.github/workflows/analyze-app-profiling.yml',
    '.github/workflows/qa-stats.yml',
    '.github/workflows/swaps-cpu-profile-report.yml',
    '.github/workflows/swaps-performance-budgets.yml',
    '.github/workflows/post-merge-validation.yml',

    // Release/branch bookkeeping (merges, syncs, changelog) - no native or OTA build step.
    '.github/workflows/create-release-draft.yml',
    '.github/workflows/merge-previous-release-branches.yml',
    '.github/workflows/merge-stable-sync-pr.yml',
    '.github/workflows/merge-stable-sync-release-pr.yml',
    '.github/workflows/merge-version-bump-pr.yml',
    '.github/workflows/nightly-temp-branch-sync.yml',
    '.github/workflows/release-branch-sync.yml',
    '.github/workflows/stable-branch-sync.yml',
    '.github/workflows/update-release-changelog.yml',
    '.github/workflows/changelog-check.yml',

    // Release bug-report issue bookkeeping.
    '.github/workflows/close-bug-report.yml',
    '.github/workflows/create-bug-report.yml',

    // Static lint/compliance checks - analyze diffs/metadata, don't compile anything.
    '.github/workflows/cla.yml',
    '.github/workflows/check-attributions.yml',
    '.github/workflows/update-attributions.yml',
    '.github/workflows/check-feature-flag-registry.yml',
    '.github/workflows/check-feature-flag-registry-drift.yml',
    '.github/workflows/fitness-functions.yml',
    '.github/workflows/security-code-scanner.yml',

    // Crowdin translation sync.
    '.github/workflows/crowdin_download_translations.yml',
    '.github/workflows/crowdin_upload_sources.yml',
    '.github/workflows/crowdin-rc-download-translations.yml',
    '.github/workflows/crowdin-rc-upload-sources.yml',

    // Fire-and-forget dispatchers/re-runners around `ci.yml` (which is itself tracked) -
    // these don't run any build steps of their own.
    '.github/workflows/rerun-ci-on-skipped-e2e-labels.yml',

    // Notification-only.
    '.github/workflows/slack-rc-notification.yml',

    // Builds a dev CI container image, not a shipped mobile binary.
    '.github/workflows/docker.yml',

    // Run or report on tests against an already-built app artifact - can't change the
    // compiled binary.
    '.github/workflows/run-appium-e2e-workflow.yml',
    '.github/workflows/run-appium-smoke-tests-android.yml',
    '.github/workflows/run-appium-smoke-tests-ios.yml',
    '.github/workflows/run-e2e-api-specs.yml',
    '.github/workflows/performance-test-runner.yml',
    '.github/workflows/update-e2e-fixtures.yml',
    '.github/workflows/upload-to-testflight.yml',
    '.github/workflows/runway-ota-resolve-context.yml',

    // Reuses a native binary compiled by an earlier run, swaps in a JS bundle, patches the
    // build number and re-signs. It never invokes a compiler, so the native code it ships is
    // byte-identical to the donor's and nothing it does can change what a native build of
    // this commit would produce - the same reasoning that already exempts
    // `upload-to-testflight.yml` above. Tracking it would also be self-defeating: the fast
    // path only runs when this fingerprint matches an earlier build, so every edit to the
    // workflow would invalidate the very donors it needs.
    '.github/workflows/build-rc-repack.yml',

    // Gating only: every `workflow_call` output it exposes (`native_build_needed`,
    // `ios_e2e_needed`, `android_e2e_needed`, `skip_e2e`, `run_performance`, ...) is a
    // boolean or a spec-file list that decides *whether* downstream jobs run. It emits no
    // build parameter (no `build_type`, no `metamask_environment`), so it cannot change
    // what gets compiled - only whether a compile is attempted.
    '.github/workflows/get-requirements.yml',
  ],

  /**
   * Transform package metadata before hashing.
   *
   * - `package.json`: only the dependencies/devDependencies of native packages
   *   (as resolved by native package discovery) are included in the hash. Fields like
   *   `version`, `scripts`, and JS-only package version bumps are excluded.
   *
   * If autolinking resolution failed at startup (`nativePackages === null`),
   * package metadata is hashed unchanged.
   *
   * The hook is called as a streaming transform: once per file chunk (with
   * `isEndOfFile === false`) and once more at end-of-file (`chunk === null`,
   * `isEndOfFile === true`). Content larger than a single chunk (such as
   * `package.json`) must therefore be buffered and parsed only once complete.
   *
   * @type {import('@expo/fingerprint').FileHookTransformFunction}
   */
  fileHookTransform: (source, chunk, isEndOfFile) => {
    // Fall back to hashing everything if we couldn't resolve native packages.
    if (!nativePackages) return chunk;

    // Filter package.json to only native-relevant dependency entries.
    if (source.type === 'file' && source.filePath === 'package.json') {
      // Buffer chunks until the full file has been read, then parse once.
      if (chunk) packageJsonBuffer += chunk.toString();
      if (!isEndOfFile) return '';

      const pkg = JSON.parse(packageJsonBuffer);
      packageJsonBuffer = '';

      const filterToNative = (deps = {}) =>
        Object.fromEntries(
          Object.entries(deps).filter(([name]) => nativePackages.has(name)),
        );

      return JSON.stringify({
        dependencies: filterToNative(pkg.dependencies),
        devDependencies: filterToNative(pkg.devDependencies),
        // Preserve autolinking config overrides (e.g. expo.autolinking).
        expo: pkg.expo,
      });
    }

    return chunk;
  },
};

module.exports = config;
