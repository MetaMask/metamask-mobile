#!/usr/bin/env node
/**
 * Fails when a release JS bundle contains the AgenticService bridge.
 *
 * `app/dev-tools/AgenticService/AgenticService.ts` is loaded with a dynamic
 * import behind `__DEV__`, so Metro drops it from release bundles. An import
 * that Metro cannot drop puts the module into the shipped app.
 *
 * Minification empties `AgenticService.install()` when `__DEV__` is false, so an
 * imported module is found through its `RELEASE_BUNDLE_MARKER` export. The other
 * markers show that the bridge itself is present.
 *
 * The bundle is searched as bytes, so plain JS and Hermes bytecode both work:
 * property names and string literals survive minification and are stored as
 * ASCII in the Hermes string table.
 *
 * Usage: node scripts/check-release-bundle-agentic.mjs <bundle> [<bundle>...]
 * Exit codes: 0 no marker found, 1 marker found, 2 bundle missing or empty.
 */
import fs from 'node:fs';

const MARKERS = [
  '__AGENTIC__',
  'setupWallet',
  'applyWalletFixture',
  'AgenticService',
];
const CONTEXT_BYTES = 60;

function findMarker(bundle, marker) {
  const offsets = [];
  let offset = bundle.indexOf(marker);
  while (offset !== -1) {
    offsets.push(offset);
    offset = bundle.indexOf(marker, offset + marker.length);
  }
  return offsets;
}

function excerpt(bundle, offset, marker) {
  return bundle
    .toString(
      'latin1',
      Math.max(0, offset - CONTEXT_BYTES),
      offset + marker.length + CONTEXT_BYTES,
    )
    .replace(/[^\x20-\x7e]/g, '.');
}

function fail(message, exitCode) {
  console.error(process.env.GITHUB_ACTIONS ? `::error::${message}` : message);
  process.exitCode = Math.max(process.exitCode ?? 0, exitCode);
}

function checkBundle(bundlePath) {
  let bundle;
  try {
    bundle = fs.readFileSync(bundlePath);
  } catch (error) {
    fail(`Cannot read bundle ${bundlePath}: ${error.message}`, 2);
    return;
  }
  if (bundle.length === 0) {
    fail(`Bundle ${bundlePath} is empty`, 2);
    return;
  }

  console.log(`Scanning ${bundlePath} (${bundle.length} bytes)`);
  const found = [];
  for (const marker of MARKERS) {
    const offsets = findMarker(bundle, marker);
    console.log(`  ${marker}: ${offsets.length}`);
    if (offsets.length > 0) {
      found.push(marker);
      console.log(
        `    first at byte ${offsets[0]}: ${excerpt(bundle, offsets[0], marker)}`,
      );
    }
  }

  if (found.length === 0) {
    console.log(`OK: no AgenticService markers in ${bundlePath}`);
    return;
  }
  fail(
    `${bundlePath} contains AgenticService markers: ${found.join(', ')}. ` +
      'This debug-only bridge must not ship in a release build. Load ' +
      'app/dev-tools/AgenticService/AgenticService only through a dynamic ' +
      'import() inside `if (__DEV__)`, as NavigationService.ts does.',
    1,
  );
}

const bundlePaths = process.argv.slice(2);
if (bundlePaths.length === 0) {
  fail(
    'Usage: node scripts/check-release-bundle-agentic.mjs <bundle> [<bundle>...]',
    2,
  );
}
bundlePaths.forEach(checkBundle);
