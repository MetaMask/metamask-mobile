import {
  type Config,
  type HashSource,
  type NormalizedOptions,
  SourceSkips,
} from '@expo/fingerprint';
import { loadConfigAsync } from '@expo/fingerprint/build/Config';
import { createFingerprintFromSourcesAsync } from '@expo/fingerprint/build/hash/Hash';
import {
  mkdir,
  mkdtemp,
  rename,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

jest.mock('node:child_process', () => ({
  ...jest.requireActual<typeof import('node:child_process')>(
    'node:child_process',
  ),
  execSync: jest.fn(),
}));

const workspaceRoot = process.cwd();
const fixturesRoot = path.join(workspaceRoot, 'temp');
const patchesDirectory = '.yarn/patches';
const patchSourceReason = 'Detect native dependency patch changes.';
const patchDirectorySource: HashSource = {
  type: 'dir',
  filePath: patchesDirectory,
  reasons: [patchSourceReason],
};

const nativePatchesByPackage = {
  '@acme/native-file-module': [
    '.yarn/patches/@acme-native-file-module-npm-1.0.0-1234567890.patch',
  ],
  '@segment/analytics-react-native': [
    '.yarn/patches/@segment-analytics-react-native-npm-2.23.0-a3dc0190a1.patch',
  ],
  'expo-screen-capture': [
    '.yarn/patches/expo-screen-capture-npm-57.0.3-d0c787506f.patch',
  ],
  'react-native-aes-crypto-forked': [
    '.yarn/patches/react-native-aes-crypto-forked-https-9ebec3d485.patch',
  ],
  'react-native': ['.yarn/patches/react-native-npm-0.86.3-2292697f2f.patch'],
  '@react-native/gradle-plugin': [
    '.yarn/patches/@react-native-gradle-plugin-npm-0.86.3.patch',
  ],
  '@react-native/codegen': ['.yarn/patches/@react-native-codegen-npm-0.86.3.patch'],
  'expo-modules-autolinking': [
    '.yarn/patches/expo-modules-autolinking-npm-57.0.18.patch',
  ],
  'expo-modules-core': ['.yarn/patches/expo-modules-core-npm-57.0.18.patch'],
  '@rive-app/react-native': [
    '.yarn/patches/@rive-app-react-native-git+https-b7e4a91c02.patch',
  ],
  'react-native-os': [
    '.yarn/patches/react-native-os-npm-1.2.6-65c52ed3dc.patch',
    '.yarn/patches/react-native-os-git-65c52ed3dc.patch',
    '.yarn/patches/react-native-os-http-e5f12c09bd.patch',
    '.yarn/patches/react-native-os-git+ssh-c3d8f01a67.patch',
    '.yarn/patches/react-native-os-git+http-d4e90b18ac.patch',
    '.yarn/patches/react-native-os-github-f6a23d10ce.patch',
    '.yarn/patches/react-native-os-file-07b34e21df.patch',
    '.yarn/patches/react-native-os-workspace-18c45f32e0.patch',
    '.yarn/patches/react-native-os-portal-29d56043f1.patch',
    '.yarn/patches/react-native-os-link-3ae6715402.patch',
  ],
};

const nativePatchPaths = Object.values(nativePatchesByPackage).flat();

const javaScriptGitPatchPath =
  '.yarn/patches/depcheck-git+https-aabbccddee.patch';

const javaScriptPatchPath =
  '.yarn/patches/@ethereumjs-tx-npm-5.4.0-0c4a0f973e.patch';
const renamedJavaScriptPatchPath =
  '.yarn/patches/@ethereumjs-tx-npm-5.4.0-0c4a0f973e-renamed.patch';
const javaScriptPatchWithNativePrefix =
  '.yarn/patches/react-native-git-upgrade-npm-1.0.0-1234567890.patch';
const javaScriptPatchesByPackage = {
  '@ethereumjs/tx': [javaScriptPatchPath],
  depcheck: [javaScriptGitPatchPath],
  'react-native-git-upgrade': [javaScriptPatchWithNativePrefix],
};

const iosExpoResolution = {
  extraDependencies: [],
  coreFeatures: [],
  modules: [
    {
      packageName: 'expo-screen-capture',
      pods: [
        {
          podName: 'ExpoScreenCapture',
          podspecDir: '/project/node_modules/expo-screen-capture/ios',
        },
      ],
      swiftModuleNames: ['ExpoScreenCapture'],
      modules: [{ name: null, class: 'ScreenCaptureModule' }],
      appDelegateSubscribers: [],
      reactDelegateHandlers: [],
      debugOnly: false,
      packageVersion: '57.0.3',
    },
  ],
};

const androidExpoResolution = {
  extraDependencies: [],
  coreFeatures: [],
  modules: [
    {
      packageName: 'expo-screen-capture',
      projects: [
        {
          name: 'expo-screen-capture',
          sourceDir: '/project/node_modules/expo-screen-capture/android',
          modules: [
            {
              classifier: 'expo.modules.screencapture.ScreenCaptureModule',
              name: null,
            },
          ],
          services: [],
          packages: [],
          publication: {
            groupId: 'host.exp.exponent',
            artifactId: 'expo.modules.screencapture',
            version: '57.0.3',
            repository: 'local-maven-repo',
          },
        },
      ],
      packageVersion: '57.0.3',
    },
  ],
};

const iosReactNativeConfiguration = {
  root: '/project',
  reactNativePath: '/project/node_modules/react-native',
  dependencies: {
    '@acme/native-file-module': {
      root: '/project/node_modules/@acme/native-file-module',
      name: '@acme/native-file-module',
      platforms: {
        ios: {
          podspecPath:
            '/project/node_modules/@acme/native-file-module/FileModule.podspec',
        },
      },
    },
    '@rive-app/react-native': {
      root: '/project/node_modules/@rive-app/react-native',
      name: '@rive-app/react-native',
      platforms: {
        ios: {
          podspecPath:
            '/project/node_modules/@rive-app/react-native/RNRive.podspec',
          version: '0.4.19',
          configurations: [],
          scriptPhases: [],
        },
      },
    },
    '@segment/analytics-react-native': {
      root: '/project/node_modules/@segment/analytics-react-native',
      name: '@segment/analytics-react-native',
      platforms: {
        ios: {
          podspecPath:
            '/project/node_modules/@segment/analytics-react-native/segment-analytics-react-native.podspec',
          version: '2.23.0',
          configurations: [],
          scriptPhases: [],
        },
      },
    },
    'react-native-os': {
      root: '/project/node_modules/react-native-os',
      name: 'react-native-os',
      platforms: {
        ios: {
          podspecPath: '/project/node_modules/react-native-os/RNOS.podspec',
          version: '1.2.6',
          configurations: [],
          scriptPhases: [],
        },
      },
    },
  },
  project: {
    ios: {
      sourceDir: '/project/ios',
    },
  },
};

const androidReactNativeConfiguration = {
  root: '/project',
  reactNativePath: '/project/node_modules/react-native',
  dependencies: {
    '@segment/analytics-react-native': {
      root: '/project/node_modules/@segment/analytics-react-native',
      name: '@segment/analytics-react-native',
      platforms: {
        android: {
          sourceDir:
            '/project/node_modules/@segment/analytics-react-native/android',
          packageImportPath:
            'import com.segmentanalyticsreactnative.AnalyticsReactNativePackage;',
          packageInstance: 'new AnalyticsReactNativePackage()',
          buildTypes: [],
          componentDescriptors: [],
          cmakeListsPath:
            '/project/node_modules/@segment/analytics-react-native/android/build/generated/source/codegen/jni/CMakeLists.txt',
          cxxModuleCMakeListsModuleName: null,
          cxxModuleCMakeListsPath: null,
          cxxModuleHeaderName: null,
          isPureCxxDependency: false,
        },
      },
    },
    'react-native-aes-crypto-forked': {
      root: '/project/node_modules/react-native-aes-crypto-forked',
      name: 'react-native-aes-crypto-forked',
      platforms: {
        android: {
          sourceDir:
            '/project/node_modules/react-native-aes-crypto-forked/android',
          packageImportPath:
            'import com.tectiv3.aesforked.RCTAesForkedPackage;',
          packageInstance: 'new RCTAesForkedPackage()',
          buildTypes: [],
          componentDescriptors: [],
          cmakeListsPath:
            '/project/node_modules/react-native-aes-crypto-forked/android/build/generated/source/codegen/jni/CMakeLists.txt',
          cxxModuleCMakeListsModuleName: null,
          cxxModuleCMakeListsPath: null,
          cxxModuleHeaderName: null,
          isPureCxxDependency: false,
        },
      },
    },
    'react-native-os': {
      root: '/project/node_modules/react-native-os',
      name: 'react-native-os',
      platforms: {
        android: {
          sourceDir: '/project/node_modules/react-native-os/android',
          packageImportPath: 'import com.peel.react.rnos.RNOSModule;',
          packageInstance: 'new RNOSModule()',
          buildTypes: [],
          componentDescriptors: [],
          cmakeListsPath:
            '/project/node_modules/react-native-os/android/build/generated/source/codegen/jni/CMakeLists.txt',
          cxxModuleCMakeListsModuleName: null,
          cxxModuleCMakeListsPath: null,
          cxxModuleHeaderName: null,
          isPureCxxDependency: false,
        },
      },
    },
  },
  project: {
    android: {
      packageName: 'io.metamask',
      sourceDir: '/project/android',
    },
  },
};

const discoveryOutputByCommand: Record<string, unknown> = {
  'yarn expo-modules-autolinking resolve -p ios --json': iosExpoResolution,
  'yarn expo-modules-autolinking resolve -p android --json':
    androidExpoResolution,
  'yarn expo-modules-autolinking react-native-config --platform ios --json':
    iosReactNativeConfiguration,
  'yarn expo-modules-autolinking react-native-config --platform android --json':
    androidReactNativeConfiguration,
};

interface DiscoveryResult {
  config: Config;
  commands: string[];
}

let fixtureRoot: string;

const toFixturePath = (filePath: string): string =>
  path.join(fixtureRoot, filePath);

const writePatch = async (
  filePath: string,
  contents = 'original patch contents',
): Promise<void> => {
  await writeFile(toFixturePath(filePath), contents);
};

const writePatchLockfile = async (
  javaScriptPatches: Record<string, string[]> = javaScriptPatchesByPackage,
): Promise<void> => {
  const entries = Object.entries({
    ...nativePatchesByPackage,
    ...javaScriptPatches,
  }).map(([packageName, paths]) => {
    const selector = paths.map((filePath) => `~/${filePath}`).join('&');
    const descriptor = `${packageName}@patch:${packageName}@npm%3A1.0.0#${selector}`;

    return `${JSON.stringify(descriptor)}:\n  resolution: ${JSON.stringify(`${descriptor}::version=1.0.0&hash=abc123`)}`;
  });

  await writeFile(
    toFixturePath('yarn.lock'),
    ['__metadata:\n  version: 8', ...entries].join('\n\n'),
  );
};

const resetPatchFixture = async (
  includeJavaScriptPatch = true,
): Promise<void> => {
  await rm(toFixturePath(patchesDirectory), {
    force: true,
    recursive: true,
  });
  await mkdir(toFixturePath(patchesDirectory), { recursive: true });
  await Promise.all(
    nativePatchPaths.map(async (filePath) => {
      await writePatch(filePath);
    }),
  );

  if (includeJavaScriptPatch) {
    await Promise.all(
      Object.values(javaScriptPatchesByPackage)
        .flat()
        .map(async (filePath) => {
          await writePatch(filePath);
        }),
    );
  }

  await writePatchLockfile(
    includeJavaScriptPatch ? javaScriptPatchesByPackage : {},
  );
};

const loadFingerprintConfig = async (
  discoverySucceeds = true,
): Promise<DiscoveryResult> => {
  jest.resetModules();
  const { execSync } = await import('node:child_process');
  const mockExecSync = jest.mocked(execSync);

  if (discoverySucceeds) {
    mockExecSync.mockImplementation((command) => {
      const commandText = String(command);
      const output = discoveryOutputByCommand[commandText];

      if (!output) {
        throw new Error(`Unexpected native discovery command: ${commandText}`);
      }

      return Buffer.from(JSON.stringify(output));
    });
  } else {
    mockExecSync.mockImplementation(() => {
      throw new Error('Native package discovery failed');
    });
  }

  const previousWorkingDirectory = process.cwd();
  process.chdir(fixtureRoot);

  try {
    const config = await loadConfigAsync(workspaceRoot);
    if (!config) {
      throw new Error('Expected Expo to locate fingerprint.config.js');
    }

    return {
      config,
      commands: mockExecSync.mock.calls.map(([command]) => command),
    };
  } finally {
    process.chdir(previousWorkingDirectory);
  }
};

const getPatchSources = (config: Config): HashSource[] =>
  (config.extraSources ?? []).filter(
    (source) =>
      (source.type === 'file' || source.type === 'dir') &&
      (source.filePath === patchesDirectory ||
        source.filePath.startsWith(`${patchesDirectory}/`)),
  );

const createPatchFingerprint = async (config: Config): Promise<string> => {
  const options: NormalizedOptions = {
    concurrentIoLimit: 4,
    enableReactImportsPatcher: false,
    fileHookTransform: config.fileHookTransform,
    hashAlgorithm: 'sha1',
    ignoreDirMatchObjects: [],
    ignorePathMatchObjects: [],
    platforms: [],
    sourceSkips: SourceSkips.None,
    useCNGForPlatforms: { android: false, ios: false },
  };
  const { hash } = await createFingerprintFromSourcesAsync(
    getPatchSources(config),
    fixtureRoot,
    options,
  );

  return hash;
};

beforeAll(async () => {
  await mkdir(fixturesRoot, { recursive: true });
  fixtureRoot = await mkdtemp(path.join(fixturesRoot, 'fingerprint-config-'));
  await writeFile(
    path.join(fixtureRoot, 'package.json'),
    JSON.stringify({ name: 'fingerprint-config-fixture', version: '1.0.0' }),
  );
});

beforeEach(async () => {
  await resetPatchFixture();
});

afterEach(() => {
  process.chdir(workspaceRoot);
});

afterAll(async () => {
  await rm(fixtureRoot, { force: true, recursive: true });
});

describe('fingerprint config', () => {
  it('uses a positive I/O limit', async () => {
    const { config } = await loadFingerprintConfig();

    expect(config.concurrentIoLimit).toBeGreaterThan(0);
  });

  it('includes patches for autolinked libraries and native build tools', async () => {
    const { commands, config } = await loadFingerprintConfig();

    const patchSources = getPatchSources(config);

    expect(commands).toEqual([
      'yarn expo-modules-autolinking resolve -p ios --json',
      'yarn expo-modules-autolinking resolve -p android --json',
      'yarn expo-modules-autolinking react-native-config --platform ios --json',
      'yarn expo-modules-autolinking react-native-config --platform android --json',
    ]);
    expect(patchSources).toEqual(
      [...nativePatchPaths].sort().map((filePath) => ({
        type: 'file',
        filePath,
        reasons: [patchSourceReason],
      })),
    );
  });

  it.each(nativePatchPaths)(
    'changes the fingerprint when native patch contents change for %s',
    async (filePath) => {
      const { config: originalConfig } = await loadFingerprintConfig();
      const originalFingerprint = await createPatchFingerprint(originalConfig);

      await writePatch(filePath, 'updated native patch contents');
      const { config: updatedConfig } = await loadFingerprintConfig();
      const updatedFingerprint = await createPatchFingerprint(updatedConfig);

      expect(updatedFingerprint).not.toBe(originalFingerprint);
    },
  );

  it('preserves the fingerprint when JavaScript patch contents change', async () => {
    const { config: originalConfig } = await loadFingerprintConfig();
    const originalFingerprint = await createPatchFingerprint(originalConfig);

    await writePatch(javaScriptPatchPath, 'updated JavaScript patch contents');
    const { config: updatedConfig } = await loadFingerprintConfig();
    const updatedFingerprint = await createPatchFingerprint(updatedConfig);

    expect(updatedFingerprint).toBe(originalFingerprint);
  });

  it.each([javaScriptGitPatchPath, javaScriptPatchWithNativePrefix])(
    'preserves the fingerprint when the JavaScript patch %s changes',
    async (filePath) => {
      const { config: originalConfig } = await loadFingerprintConfig();
      const originalFingerprint = await createPatchFingerprint(originalConfig);

      await writePatch(filePath, 'updated JavaScript patch contents');
      const { config: updatedConfig } = await loadFingerprintConfig();
      const updatedFingerprint = await createPatchFingerprint(updatedConfig);

      expect(updatedFingerprint).toBe(originalFingerprint);
    },
  );

  it('hashes a patch shared by native and JavaScript packages', async () => {
    const [sharedPatchPath] = nativePatchesByPackage['react-native'];
    await writePatchLockfile({
      ...javaScriptPatchesByPackage,
      'js-only': [sharedPatchPath],
    });

    const { config } = await loadFingerprintConfig();

    expect(getPatchSources(config)).toContainEqual({
      type: 'file',
      filePath: sharedPatchPath,
      reasons: [patchSourceReason],
    });
  });

  it('preserves the fingerprint when a JavaScript patch is added', async () => {
    await resetPatchFixture(false);
    const { config: originalConfig } = await loadFingerprintConfig();
    const originalFingerprint = await createPatchFingerprint(originalConfig);

    await writePatch(javaScriptPatchPath);
    await writePatchLockfile({ '@ethereumjs/tx': [javaScriptPatchPath] });
    const { config: updatedConfig } = await loadFingerprintConfig();
    const updatedFingerprint = await createPatchFingerprint(updatedConfig);

    expect(updatedFingerprint).toBe(originalFingerprint);
  });

  it('preserves the fingerprint when a JavaScript patch is removed', async () => {
    const { config: originalConfig } = await loadFingerprintConfig();
    const originalFingerprint = await createPatchFingerprint(originalConfig);

    await unlink(toFixturePath(javaScriptPatchPath));
    await writePatchLockfile({
      depcheck: [javaScriptGitPatchPath],
      'react-native-git-upgrade': [javaScriptPatchWithNativePrefix],
    });
    const { config: updatedConfig } = await loadFingerprintConfig();
    const updatedFingerprint = await createPatchFingerprint(updatedConfig);

    expect(updatedFingerprint).toBe(originalFingerprint);
  });

  it('preserves the fingerprint when a JavaScript patch is renamed', async () => {
    const { config: originalConfig } = await loadFingerprintConfig();
    const originalFingerprint = await createPatchFingerprint(originalConfig);

    await rename(
      toFixturePath(javaScriptPatchPath),
      toFixturePath(renamedJavaScriptPatchPath),
    );
    await writePatchLockfile({
      ...javaScriptPatchesByPackage,
      '@ethereumjs/tx': [renamedJavaScriptPatchPath],
    });
    const { config: updatedConfig } = await loadFingerprintConfig();
    const updatedFingerprint = await createPatchFingerprint(updatedConfig);

    expect(updatedFingerprint).toBe(originalFingerprint);
  });

  it('falls back to a single dir source for .yarn/patches when native package discovery fails', async () => {
    const { config } = await loadFingerprintConfig(false);

    expect(getPatchSources(config)).toEqual([patchDirectorySource]);
  });

  it('changes the fingerprint when a patch is edited without native package discovery', async () => {
    const { config: originalConfig } = await loadFingerprintConfig(false);
    const originalFingerprint = await createPatchFingerprint(originalConfig);

    await writePatch(nativePatchPaths[0], 'updated native patch contents');
    const { config: updatedConfig } = await loadFingerprintConfig(false);
    const updatedFingerprint = await createPatchFingerprint(updatedConfig);

    expect(updatedFingerprint).not.toBe(originalFingerprint);
  });

  it('keeps the Expo config and tracks the patch directory when loading js-yaml throws', async () => {
    jest.doMock('js-yaml', () => {
      throw new Error('Failed to load js-yaml');
    });

    try {
      const { config } = await loadFingerprintConfig();
      const directories = config.extraSources
        ?.filter((source) => source.type === 'dir')
        .map(({ filePath }) => filePath);

      expect(getPatchSources(config)).toEqual([patchDirectorySource]);
      expect(directories).toEqual(
        expect.arrayContaining([
          '.github/workflows',
          '.github/scripts',
          './scripts/inpage-bridge',
        ]),
      );
      expect(config.ignorePaths).toContain('.gitignore');
      expect(typeof config.fileHookTransform).toBe('function');
      expect(config.concurrentIoLimit).toBe(4);
    } finally {
      jest.dontMock('js-yaml');
    }
  });

  it('hashes every patch when the lockfile cannot be read', async () => {
    await unlink(toFixturePath('yarn.lock'));

    const { config } = await loadFingerprintConfig();

    expect(getPatchSources(config)).toEqual([patchDirectorySource]);
  });

  it('hashes a patch when the lockfile cannot identify its package', async () => {
    const untrackedPatchPath = '.yarn/patches/custom-name.patch';
    await writePatch(untrackedPatchPath);
    const { config: originalConfig } = await loadFingerprintConfig();
    const originalFingerprint = await createPatchFingerprint(originalConfig);

    await writePatch(untrackedPatchPath, 'updated untracked patch contents');
    const { config: updatedConfig } = await loadFingerprintConfig();
    const updatedFingerprint = await createPatchFingerprint(updatedConfig);

    expect(updatedFingerprint).not.toBe(originalFingerprint);
  });
});
