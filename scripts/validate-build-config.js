#!/usr/bin/env node
/**
 * Validates builds.yml structure. Runs in CI before builds.
 */

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { checkValue } = require('./lib/validate-value');

const BUILDS_PATH = path.join(__dirname, '../builds.yml');

// Env keys in builds.yml that may legitimately be the empty string. Every
// other declared env key must have a non-empty value, so an accidental
// `PORTFOLIO_API_URL: ''` (or a botched YAML anchor merge) fails validation
// instead of shipping with a blank value. Adding to this list should be
// deliberate: the review on that PR is the gate for "yes, this key is
// intentionally optional."
const ENV_KEYS_ALLOWED_EMPTY = new Set([
  'MM_PERPS_HIP3_ALLOWLIST_MARKETS',
  'MM_PERPS_HIP3_BLOCKLIST_MARKETS',
  // Optional override for the Bridge API base URL (see app/constants/bridge.ts).
  // Empty by default: the URL is derived from METAMASK_ENVIRONMENT.
  'BRIDGE_USE_CUSTOM_BASE_URL',
]);

// MM_APP_VARIANT values build.sh and rename-artifacts.js know how to package.
const APP_VARIANTS = new Set(['internal']);
// build.yml selects the MetaMask Internal Firebase iOS app by this build-name suffix.
const INTERNAL_BUILD_SUFFIX = '-internal';

// Environments in the `distribution` section and the apps they can upload to.
const DISTRIBUTION_ENVIRONMENTS = ['rc', 'exp', 'dev', 'beta'];
const DISTRIBUTION_APPS = new Set(['main', 'internal']);

function validateAppVariant(name, build, errors) {
  const variant = build.env?.MM_APP_VARIANT;
  const isInternalName = name.endsWith(INTERNAL_BUILD_SUFFIX);

  if (variant === undefined) {
    if (isInternalName) {
      errors.push(`${name}: builds named *${INTERNAL_BUILD_SUFFIX} must set env.MM_APP_VARIANT: 'internal'`);
    }
    return;
  }
  if (!APP_VARIANTS.has(variant)) {
    errors.push(`${name}: unknown env.MM_APP_VARIANT '${variant}' (expected: ${[...APP_VARIANTS].join(', ')})`);
  }
  if (!isInternalName) {
    errors.push(`${name}: builds that set env.MM_APP_VARIANT must be named *${INTERNAL_BUILD_SUFFIX}`);
  }
  if (build.env?.METAMASK_BUILD_TYPE !== 'main') {
    errors.push(`${name}: env.MM_APP_VARIANT is only supported for METAMASK_BUILD_TYPE 'main'`);
  }
}

// GitHub Environment iOS signing is only for the MetaMask Internal app, so production signing can't be overridden.
function validateIosSigningFromEnvironment(name, build, errors) {
  const value = build.signing?.ios_signing_from_environment;
  if (value === undefined) {
    return;
  }
  if (value !== true) {
    errors.push(`${name}: signing.ios_signing_from_environment must be true or omitted`);
  }
  if (!name.endsWith(INTERNAL_BUILD_SUFFIX)) {
    errors.push(`${name}: signing.ios_signing_from_environment is only allowed on *${INTERNAL_BUILD_SUFFIX} builds`);
  }
}

function validateDistribution(config, errors) {
  const { distribution } = config;
  if (!distribution || typeof distribution !== 'object' || Array.isArray(distribution)) {
    errors.push('distribution: must map each environment to the apps it uploads to');
    return;
  }

  for (const environment of Object.keys(distribution)) {
    if (!DISTRIBUTION_ENVIRONMENTS.includes(environment)) {
      errors.push(`distribution.${environment}: unknown environment (expected: ${DISTRIBUTION_ENVIRONMENTS.join(', ')})`);
    }
  }

  for (const environment of DISTRIBUTION_ENVIRONMENTS) {
    const apps = distribution[environment];
    const key = `distribution.${environment}`;
    if (!Array.isArray(apps) || apps.length === 0) {
      errors.push(`${key}: must list at least one app (${[...DISTRIBUTION_APPS].join(', ')})`);
      continue;
    }
    apps
      .filter((app) => !DISTRIBUTION_APPS.has(app))
      .forEach((app) => errors.push(`${key}: unknown app '${app}'`));
    if (new Set(apps).size !== apps.length) {
      errors.push(`${key}: lists an app more than once`);
    }
    // Callers always build and upload the main app; skipping it is Phase 1 of the rollout.
    if (!apps.includes('main')) {
      errors.push(`${key}: must include main until CI supports skipping main uploads`);
    }
    const internalBuild = `main-${environment}${INTERNAL_BUILD_SUFFIX}`;
    if (apps.includes('internal') && !config.builds[internalBuild]) {
      errors.push(`${key}: uploads to internal but builds.${internalBuild} does not exist`);
    }
  }
}

function validate() {
  if (!fs.existsSync(BUILDS_PATH)) {
    console.error('❌ builds.yml not found');
    process.exit(1);
  }

  let config;
  try {
    config = yaml.load(fs.readFileSync(BUILDS_PATH, 'utf8'));
  } catch (e) {
    console.error(`❌ Invalid YAML: ${e.message}`);
    process.exit(1);
  }

  if (!config.builds || typeof config.builds !== 'object') {
    console.error('❌ builds.yml must have a "builds" section');
    process.exit(1);
  }

  const errors = [];
  const buildNames = Object.keys(config.builds);

  buildNames.forEach((name) => {
    const build = config.builds[name];

    // Required: env with METAMASK_ENVIRONMENT and METAMASK_BUILD_TYPE
    if (!build.env?.METAMASK_ENVIRONMENT) {
      errors.push(`${name}: missing env.METAMASK_ENVIRONMENT`);
    }
    if (!build.env?.METAMASK_BUILD_TYPE) {
      errors.push(`${name}: missing env.METAMASK_BUILD_TYPE`);
    }

    // Required: github_environment
    if (!build.github_environment) {
      errors.push(`${name}: missing github_environment`);
    }

    // Hygiene checks on env values: catch trailing whitespace, stray \r,
    // invisible characters, accidental empties, etc. so operator typos fail
    // CI before the build fans out. Strict by default; only the keys in
    // ENV_KEYS_ALLOWED_EMPTY may be the empty string. Whitespace-only values
    // always fail, since "intentionally empty" should be `''` not `'   '`.
    if (build.env && typeof build.env === 'object') {
      for (const [envKey, envVal] of Object.entries(build.env)) {
        const issues = checkValue(`${name}.env.${envKey}`, envVal, {
          allowEmpty: ENV_KEYS_ALLOWED_EMPTY.has(envKey),
        });
        issues.forEach((issue) => errors.push(issue.message));
      }
    }

    validateAppVariant(name, build, errors);
    validateIosSigningFromEnvironment(name, build, errors);
  });

  validateDistribution(config, errors);

  if (errors.length > 0) {
    console.error('❌ Validation errors:');
    errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }

  console.log(`✅ Valid: ${buildNames.length} builds configured`);
  console.log(`   ${buildNames.join(', ')}`);
}

if (require.main === module) {
  validate();
}

module.exports = { validate };
