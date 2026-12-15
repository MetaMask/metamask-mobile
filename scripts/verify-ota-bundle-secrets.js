#!/usr/bin/env node
/**
 * Fails an OTA publish when the exported JS bundle does not contain the app
 * secrets it must ship with.
 *
 * Babel inlines `process.env.*` at transform time, and Metro's transform cache
 * is not keyed on env. A bundle built without the secrets, or one that reuses
 * transforms cached by such a build, therefore ships every secret as
 * `undefined` and the app cannot initialize Engine. `eas update` bundles and
 * uploads in a single command, so `scripts/build.sh` exports first, runs this
 * check, and only then publishes the verified export with `--skip-bundler`.
 *
 * Usage:
 *   node scripts/verify-ota-bundle-secrets.js <ios|android> [distDir]
 *
 * Secret values are read from this process's environment only. They are never
 * logged and never passed on a command line; output names the variable only.
 */

/* global Buffer */

const fs = require('fs');
const path = require('path');
const { checkValue } = require('./lib/validate-value');

/**
 * Secrets that app code inlines unconditionally and that every OTA GitHub
 * environment (build-exp, build-rc, build-production) defines.
 */
const REQUIRED_BUNDLE_SECRETS = [
  'MM_INFURA_PROJECT_ID',
  'MM_SENTRY_DSN',
  'SEGMENT_WRITE_KEY',
  'WALLET_CONNECT_PROJECT_ID',
];

/**
 * Hermes bytecode stores ASCII string literals as raw bytes and other strings
 * as UTF-16LE, so both encodings are checked.
 *
 * @param {Buffer} bundle - Exported bundle contents.
 * @param {string} value - Value expected to be inlined.
 * @returns {boolean} Whether the bundle contains the value.
 */
function bundleContainsValue(bundle, value) {
  return (
    bundle.includes(Buffer.from(value, 'utf8')) ||
    bundle.includes(Buffer.from(value, 'utf16le'))
  );
}

/**
 * @param {object} params
 * @param {string[]} params.names - Environment variable names to verify.
 * @param {Record<string, string | undefined>} params.env - Environment to read values from.
 * @param {Buffer} params.bundle - Exported bundle contents.
 * @returns {string[]} One message per problem, naming the variable but never its value.
 */
function findBundleSecretProblems({ names, env, bundle }) {
  const problems = [];
  for (const name of names) {
    const issues = checkValue(name, env[name]);
    if (issues.length > 0) {
      problems.push(...issues.map((issue) => issue.message));
    } else if (!bundleContainsValue(bundle, env[name])) {
      problems.push(
        `${name}: value is set in the environment but missing from the bundle`,
      );
    }
  }
  return problems;
}

/**
 * @param {string} distDir - `expo export` output directory.
 * @param {string} platform - `ios` or `android`.
 * @returns {string} Path to the platform's exported bundle.
 */
function resolveBundlePath(distDir, platform) {
  const metadata = JSON.parse(
    fs.readFileSync(path.join(distDir, 'metadata.json'), 'utf8'),
  );
  const bundle = metadata?.fileMetadata?.[platform]?.bundle;
  if (!bundle) {
    throw new Error(`no ${platform} bundle listed in ${distDir}/metadata.json`);
  }
  return path.join(distDir, bundle);
}

function main() {
  const [platform, distDir = 'dist'] = process.argv.slice(2);
  if (platform !== 'ios' && platform !== 'android') {
    console.error(
      'Usage: node scripts/verify-ota-bundle-secrets.js <ios|android> [distDir]',
    );
    process.exit(1);
  }

  let problems;
  try {
    const bundle = fs.readFileSync(resolveBundlePath(distDir, platform));
    problems = findBundleSecretProblems({
      names: REQUIRED_BUNDLE_SECRETS,
      env: process.env,
      bundle,
    });
  } catch (error) {
    problems = [`could not read the exported bundle: ${error.message}`];
  }

  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`::error title=OTA bundle check failed (${platform})::${problem}`);
    }
    console.error(
      'Refusing to publish: this bundle would ship without its app secrets.',
    );
    process.exit(1);
  }

  console.log(
    `✅ ${platform} OTA bundle contains all required secrets: ${REQUIRED_BUNDLE_SECRETS.join(', ')}`,
  );
}

if (require.main === module) {
  main();
}

module.exports = {
  REQUIRED_BUNDLE_SECRETS,
  findBundleSecretProblems,
  resolveBundlePath,
};
