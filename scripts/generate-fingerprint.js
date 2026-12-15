// eslint-disable-next-line import-x/no-nodejs-modules
const { execFileSync } = require('child_process');
// eslint-disable-next-line import-x/no-nodejs-modules
const path = require('path');
const { createFingerprintAsync } = require('@expo/fingerprint');
const fingerprintConfig = require('../fingerprint.config.js');
const { version } = require('../package.json');

// TEMPORARY, release OTA branches only. Never merge into main.
// The OTA secrets fix (#42150) edits these OTA publishing files. They are
// fingerprinted but cannot change the native binary, so they are hashed as they are at
// the store release tag, which the OTA fingerprint guard compares against. Every other
// file is still hashed as it is on this branch.
const RELEASE_TAG = `v${version}`;
const FILES_HASHED_AT_RELEASE_TAG = [
  '.github/workflows/eas-update-platform.yml',
  'scripts/build.sh',
];

function git(...args) {
  return execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'] });
}

function readFilesAtReleaseTag() {
  try {
    git('rev-parse', '--verify', '--quiet', `refs/tags/${RELEASE_TAG}`);
  } catch {
    git(
      'fetch',
      '--depth=1',
      '--no-tags',
      'origin',
      `refs/tags/${RELEASE_TAG}:refs/tags/${RELEASE_TAG}`,
    );
  }
  return new Map(
    FILES_HASHED_AT_RELEASE_TAG.map((filePath) => [
      filePath,
      git('show', `${RELEASE_TAG}:${filePath}`),
    ]),
  );
}

async function generateFingerprint() {
  try {
    const filesAtReleaseTag = readFilesAtReleaseTag();
    const { hash } = await createFingerprintAsync(process.cwd(), {
      fileHookTransform: (source, chunk, isEndOfFile, encoding) => {
        const contentAtReleaseTag =
          source.type === 'file' &&
          filesAtReleaseTag.get(path.normalize(source.filePath));
        if (contentAtReleaseTag) {
          return isEndOfFile ? contentAtReleaseTag : '';
        }
        return fingerprintConfig.fileHookTransform(
          source,
          chunk,
          isEndOfFile,
          encoding,
        );
      },
    });
    // Only output the hash to stdout, with no extra output, to ensure that scripts or tools consuming this output receive only the hash value and are not affected by additional text.
    process.stdout.write(hash);
  } catch (error) {
    // Write error to stderr instead of stdout to avoid corrupting the hash output
    process.stderr.write(`Error generating fingerprint: ${error.message}\n`);
    process.exit(1);
  }
}

generateFingerprint();
