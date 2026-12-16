#!/usr/bin/env node
/**
 * Rename build artifacts with standardized naming convention.
 * Called after Android/iOS builds complete to rename outputs.
 *
 * Usage:
 *   node scripts/rename-artifacts.js android
 *   node scripts/rename-artifacts.js ios
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const platform = process.argv[2];

if (!platform || !['android', 'ios'].includes(platform)) {
  console.error('Usage: node scripts/rename-artifacts.js <android|ios>');
  process.exit(1);
}

// Get version from package.json
const packageJson = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'),
);
const appVersion = packageJson.version;

/**
 * Read the native build number from the platform config files
 * (versionCode in build.gradle for Android, CURRENT_PROJECT_VERSION in
 * project.pbxproj for iOS) rather than using the GitHub Actions run number.
 */
function readNativeBuildNumber() {
  if (platform === 'android') {
    const gradle = fs.readFileSync(
      path.join(__dirname, '../android/app/build.gradle'),
      'utf8',
    );
    const match = gradle.match(/versionCode\s+(\d+)/);
    if (match) return match[1];
  } else {
    const pbxproj = fs.readFileSync(
      path.join(
        __dirname,
        '../ios/MetaMask.xcodeproj/project.pbxproj',
      ),
      'utf8',
    );
    const match = pbxproj.match(/CURRENT_PROJECT_VERSION\s*=\s*(\d+)/);
    if (match) return match[1];
  }
  console.warn('⚠️  Could not read native build number, falling back to 0');
  return '0';
}

const buildNumber = readNativeBuildNumber();

// Required env vars
const buildType = process.env.METAMASK_BUILD_TYPE;
const environment = process.env.METAMASK_ENVIRONMENT;
const configuration = process.env.CONFIGURATION;
// Set by builds.yml for the side-by-side MetaMask Internal app (*-internal builds); unset for every other build
const isInternalVariant = process.env.MM_APP_VARIANT === 'internal';
const artifactBuildType = isInternalVariant
  ? `${buildType}-internal`
  : buildType;

if (!buildType || !environment) {
  console.error(
    '❌ Required env vars not set: METAMASK_BUILD_TYPE, METAMASK_ENVIRONMENT',
  );
  process.exit(1);
}

/**
 * Find files matching a pattern
 */
function findFiles(dir, pattern) {
  try {
    const output = execSync(`find "${dir}" -name "${pattern}" -type f 2>/dev/null || true`, {
      encoding: 'utf8',
    }).trim();
    return output ? output.split('\n') : [];
  } catch {
    return [];
  }
}

/**
 * Find directories matching a pattern
 */
function findDirs(dir, pattern) {
  try {
    const output = execSync(`find "${dir}" -name "${pattern}" -type d 2>/dev/null || true`, {
      encoding: 'utf8',
    }).trim();
    return output ? output.split('\n') : [];
  } catch {
    return [];
  }
}

/**
 * Rename Android artifacts
 */
function renameAndroid() {
  console.log('📦 Renaming Android artifacts...');

  // Determine flavor based on build type
  let appFlavor;
  switch (buildType) {
    case 'main':
      appFlavor = isInternalVariant ? 'internal' : 'prod';
      break;
    case 'flask':
      appFlavor = 'flask';
      break;
    default:
      console.error(`❌ Unknown build type: ${buildType}`);
      process.exit(1);
  }

  // Determine if Debug or Release
  const buildConfig = configuration === 'Debug' ? 'debug' : 'release';

  // Set paths
  const apkDir = path.join(
    __dirname,
    `../android/app/build/outputs/apk/${appFlavor}/${buildConfig}`,
  );
  const bundleDir = path.join(
    __dirname,
    `../android/app/build/outputs/bundle/${appFlavor}Release`,
  );

  // Create new base name: metamask-{environment}-{buildType}-{version}-{buildNumber}
  const newBaseName = `metamask-${environment}-${artifactBuildType}-${appVersion}-${buildNumber}`;
  console.log(`📝 Renaming artifacts to: ${newBaseName}`);

  // Rename APK (Gradle appends -unsigned when SKIP_SIGNING=true)
  const signedApk = path.join(apkDir, `app-${appFlavor}-${buildConfig}.apk`);
  const unsignedApk = path.join(
    apkDir,
    `app-${appFlavor}-${buildConfig}-unsigned.apk`,
  );
  const oldApk = fs.existsSync(signedApk) ? signedApk : unsignedApk;
  if (fs.existsSync(oldApk)) {
    const newApk = path.join(apkDir, `${newBaseName}.apk`);
    fs.copyFileSync(oldApk, newApk);
    console.log(`✅ Renamed APK: ${newApk}`);
    setGithubOutput('android_apk_path', newApk);
  } else {
    console.log(`⚠️  APK not found: ${oldApk}`);
  }

  // Instrumentation / Detox test APK (assemble*AndroidTest — see scripts/build.sh)
  const testApkDir = path.join(
    __dirname,
    `../android/app/build/outputs/apk/androidTest/${appFlavor}/${buildConfig}`,
  );
  const signedTestApk = path.join(
    testApkDir,
    `app-${appFlavor}-${buildConfig}-androidTest.apk`,
  );
  const unsignedTestApk = path.join(
    testApkDir,
    `app-${appFlavor}-${buildConfig}-androidTest-unsigned.apk`,
  );
  const oldTestApk = fs.existsSync(signedTestApk)
    ? signedTestApk
    : unsignedTestApk;
  if (fs.existsSync(oldTestApk)) {
    const newTestApk = path.join(testApkDir, `${newBaseName}-androidTest.apk`);
    fs.copyFileSync(oldTestApk, newTestApk);
    console.log(`✅ Renamed Android test APK: ${newTestApk}`);
    setGithubOutput('android_test_apk_path', newTestApk);
  } else {
    console.log(`⚠️  Android test APK not found: ${oldTestApk}`);
  }

  // Rename AAB (only for Release builds)
  if (buildConfig === 'release') {
    const oldAab = path.join(bundleDir, `app-${appFlavor}-release.aab`);
    if (fs.existsSync(oldAab)) {
      const newAab = path.join(bundleDir, `${newBaseName}.aab`);
      fs.copyFileSync(oldAab, newAab);
      console.log(`✅ Renamed AAB: ${newAab}`);
      setGithubOutput('android_aab_path', newAab);
    } else {
      console.log(`⚠️  AAB not found: ${oldAab}`);
    }
  }

  // Expose sourcemap directory for all non-Debug builds (prod, RC, beta, test, e2e, exp)
  if (buildConfig === 'release') {
    const sourcemapDir = path.join(
      __dirname,
      `../android/app/build/generated/sourcemaps/react/${appFlavor}Release`,
    );
    setGithubOutput('android_sourcemap_dir', sourcemapDir);
    console.log(`✅ Sourcemap dir: ${sourcemapDir}`);
  }

  // List final artifacts
  console.log('📦 Final artifacts:');
  const outputDir = path.join(__dirname, '../android/app/build/outputs');
  const apks = findFiles(outputDir, '*.apk');
  const aabs = findFiles(outputDir, '*.aab');
  [...apks, ...aabs].forEach((file) => {
    try {
      const stats = fs.statSync(file);
      const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
      console.log(`  ${file} (${sizeMB} MB)`);
    } catch {
      console.log(`  ${file}`);
    }
  });
}

/**
 * Write key=value pairs to $GITHUB_OUTPUT.
 * No-ops outside of GitHub Actions.
 */
function setGithubOutput(key, value) {
  const githubOutput = process.env.GITHUB_OUTPUT;
  if (githubOutput) {
    fs.appendFileSync(githubOutput, `${key}=${value}\n`);
  }
}

/**
 * Rename iOS artifacts
 *
 * Simulator-only: ios_simulator_path (zipped .app).
 * Device-only: ios_ipa_path, ios_archive_path, ios_sourcemap_path.
 * Dual (IS_SIM_BUILD + IS_DEVICE_BUILD, e.g. main-dev): all of the above.
 */
function renameIos() {
  console.log('📦 Renaming iOS artifacts...');

  const isSimBuild = process.env.IS_SIM_BUILD === 'true';
  const isDeviceBuild = process.env.IS_DEVICE_BUILD === 'true';
  const hasDeviceArtifacts = !isSimBuild || isDeviceBuild;

  // Determine app name based on build type
  let appName;
  switch (buildType) {
    case 'main':
      appName = 'MetaMask';
      break;
    case 'flask':
      appName = 'MetaMask-Flask';
      break;
    default:
      console.error(`❌ Unknown build type: ${buildType}`);
      process.exit(1);
  }

  // The internal variant is the MetaMask target archived through the MetaMask-Internal scheme
  // with the Release-Internal configuration (see scripts/build.sh buildIos).
  const archiveName = isInternalVariant ? 'MetaMask-Internal' : appName;
  const iosConfiguration =
    isInternalVariant && configuration !== 'Debug'
      ? 'Release-Internal'
      : configuration || 'Release';

  const baseSuffix = `-${environment}-${artifactBuildType}-${appVersion}-${buildNumber}`;
  const newSimBaseName = `metamask-simulator${baseSuffix}`;
  const newDeviceBaseName = `metamask-device${baseSuffix}`;

  const simProductsDir = path.join(
    __dirname,
    `../ios/build/Build/Products/${iosConfiguration}-iphonesimulator`,
  );
  const deviceOutputDir = path.join(__dirname, '../ios/build/output');

  if (isSimBuild) {
    console.log(`📝 Simulator artifact base name: ${newSimBaseName}`);
    const oldApp = path.join(simProductsDir, `${appName}.app`);
    if (fs.existsSync(oldApp)) {
      const newApp = path.join(simProductsDir, `${newSimBaseName}.app`);
      execSync(`cp -r "${oldApp}" "${newApp}"`);
      console.log(`✅ Renamed simulator .app: ${newApp}`);

      const zipPath = path.join(simProductsDir, `${newSimBaseName}.zip`);
      execSync(
        `ditto -c -k --sequesterRsrc --keepParent "${newApp}" "${zipPath}"`,
      );
      console.log(`✅ Zipped: ${zipPath}`);
      setGithubOutput('ios_simulator_path', zipPath);
    } else {
      console.log(`⚠️  Simulator .app not found: ${oldApp}`);
    }
  }

  if (hasDeviceArtifacts) {
    console.log(`📝 Device artifact base name: ${newDeviceBaseName}`);
    const expectedIpa = path.join(deviceOutputDir, `${appName}.ipa`);
    let oldIpa = expectedIpa;
    if (!fs.existsSync(oldIpa) && fs.existsSync(deviceOutputDir)) {
      // Xcode/exportArchive may name the IPA differently than `${appName}.ipa`; find any IPA.
      const scanned = execSync(
        `find "${deviceOutputDir}" -iname "*.ipa" -type f 2>/dev/null | head -1`,
        { encoding: 'utf8' },
      ).trim();
      if (scanned) {
        console.log(
          `⚠️  IPA not at expected path (${expectedIpa}); using exported file: ${scanned}`,
        );
        oldIpa = scanned;
      }
    }
    if (fs.existsSync(oldIpa)) {
      const newIpa = path.join(deviceOutputDir, `${newDeviceBaseName}.ipa`);
      fs.copyFileSync(oldIpa, newIpa);
      console.log(`✅ Renamed IPA: ${newIpa}`);
      setGithubOutput('ios_ipa_path', newIpa);
    } else {
      console.log(`⚠️  IPA not found under ${deviceOutputDir} (expected ${expectedIpa})`);
    }

    const sourcemapPath = path.join(__dirname, '../sourcemaps/ios/index.js.map');
    setGithubOutput('ios_sourcemap_path', sourcemapPath);
    console.log(`✅ Sourcemap path: ${sourcemapPath}`);

    const oldArchive = path.join(
      __dirname,
      `../ios/build/${archiveName}.xcarchive`,
    );
    if (fs.existsSync(oldArchive)) {
      const archiveZip = path.join(
        __dirname,
        `../ios/build/${newDeviceBaseName}.xcarchive.zip`,
      );
      execSync(
        `ditto -c -k --sequesterRsrc --keepParent "${oldArchive}" "${archiveZip}"`,
      );
      console.log(`✅ Zipped archive: ${archiveZip}`);
      setGithubOutput('ios_archive_path', archiveZip);
    } else {
      console.log(`⚠️  Archive not found: ${oldArchive}`);
    }
  }

  // List final artifacts
  console.log('📦 Final artifacts:');
  if (isSimBuild) {
    const zips = findFiles(simProductsDir, '*.zip');
    zips.forEach((zip) => {
      try {
        const stats = fs.statSync(zip);
        const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
        console.log(`  ${zip} (${sizeMB} MB)`);
      } catch {
        console.log(`  ${zip}`);
      }
    });
  }
  if (hasDeviceArtifacts) {
    const ipas = findFiles(deviceOutputDir, '*.ipa');
    const archives = findDirs(path.join(__dirname, '../ios/build'), '*.xcarchive');
    [...ipas, ...archives].forEach((file) => {
      try {
        const stats = fs.statSync(file);
        const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
        console.log(`  ${file} (${sizeMB} MB)`);
      } catch {
        console.log(`  ${file}`);
      }
    });
  }
}

// Execute
if (platform === 'android') {
  renameAndroid();
} else if (platform === 'ios') {
  renameIos();
}

console.log('✅ Artifact renaming complete');
