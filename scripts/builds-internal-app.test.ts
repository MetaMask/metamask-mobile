/* eslint-disable import-x/no-nodejs-modules */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

/**
 * MetaMask Internal is the side-by-side app testers install next to the
 * production app (io.metamask.MetaMask-Internal / io.metamask.internal). Each
 * `*-internal` build in `builds.yml` must ship the same app as the build it
 * mirrors, and the Xcode `Release-Internal` and `Debug-Internal` configurations
 * must match `Release` and `Debug`. Only the app identity (bundle id, name,
 * entitlements, signing) may differ, so testers on MetaMask Internal test what
 * production users get.
 */
const ROOT = path.resolve(__dirname, '..');
const BUILDS_PATH = path.join(ROOT, 'builds.yml');
const PBXPROJ_PATH = path.join(ROOT, 'ios/MetaMask.xcodeproj/project.pbxproj');
const MAIN_ENTITLEMENTS_PATH = path.join(ROOT, 'ios/MetaMask/MetaMask.entitlements');
const INTERNAL_ENTITLEMENTS_PATH = path.join(
  ROOT,
  'ios/MetaMask/MetaMaskInternal.entitlements',
);
const MAIN_DEBUG_ENTITLEMENTS_PATH = path.join(
  ROOT,
  'ios/MetaMask/MetaMaskDebug.entitlements',
);
const INTERNAL_DEBUG_ENTITLEMENTS_PATH = path.join(
  ROOT,
  'ios/MetaMask/MetaMaskInternalDebug.entitlements',
);
// Each MetaMask Internal Xcode configuration, the main one it mirrors and their Pods build type.
const INTERNAL_CONFIGURATIONS = [
  { internal: 'Release-Internal', main: 'Release', pods: 'release' },
  { internal: 'Debug-Internal', main: 'Debug', pods: 'debug' },
] as const;

// TestFlight rejects main-dev's ad-hoc signing, so main-dev-internal mirrors the RC-signed main-dev-testflight.
const MIRRORED_BUILD_OVERRIDES: Record<string, string> = {
  'main-dev-internal': 'main-dev-testflight',
};
// Apple Pay provisioning is approved for io.metamask.MetaMask only.
const MAIN_ONLY_ENTITLEMENTS = ['com.apple.developer.payment-pass-provisioning'];
const INTERNAL_ONLY_TARGET_SETTINGS = [
  'ASSETCATALOG_COMPILER_APPICON_NAME',
  'CODE_SIGN_ENTITLEMENTS',
  'MM_APP_DISPLAY_NAME',
  'PRODUCT_BUNDLE_IDENTIFIER',
  'PROVISIONING_PROFILE_SPECIFIER',
  '"PROVISIONING_PROFILE_SPECIFIER[sdk=iphoneos*]"',
];

interface BuildConfig {
  env?: Record<string, unknown>;
  signing?: Record<string, unknown>;
  [key: string]: unknown;
}

interface BuildsConfig {
  builds: Record<string, BuildConfig>;
  distribution: Record<string, string[]>;
}

const loadBuilds = (): BuildsConfig =>
  yaml.load(fs.readFileSync(BUILDS_PATH, 'utf8')) as BuildsConfig;

const internalBuildNames = (): string[] =>
  Object.keys(loadBuilds().builds).filter((name) => name.endsWith('-internal'));

const mirroredBuildName = (internalName: string): string =>
  MIRRORED_BUILD_OVERRIDES[internalName] ??
  internalName.replace(/-internal$/, '');

/** Top-level `<key>` → raw value XML of an entitlements plist. */
const parseEntitlements = (filePath: string): Record<string, string> => {
  const xml = fs.readFileSync(filePath, 'utf8');
  const body = xml.slice(xml.indexOf('<dict>') + '<dict>'.length, xml.lastIndexOf('</dict>'));
  const entries: Record<string, string> = {};
  const entryPattern = /<key>([^<]+)<\/key>\s*(<(\w+)\s*\/>|<(\w+)>[\s\S]*?<\/\4>)/g;
  for (const [, key, value] of body.matchAll(entryPattern)) {
    entries[key] = value.replace(/\s+/g, '');
  }
  return entries;
};

interface XcodeBuildConfiguration {
  baseConfigurationReference?: string;
  buildSettings: Record<string, string>;
}

/** Configuration list name → configuration name → parsed XCBuildConfiguration. */
const parseConfigurationLists = (): Record<
  string,
  Record<string, XcodeBuildConfiguration>
> => {
  const pbxproj = fs.readFileSync(PBXPROJ_PATH, 'utf8');

  const configurations: Record<string, XcodeBuildConfiguration> = {};
  const configurationPattern =
    /^\t\t(\w{24}) \/\* [^*]+ \*\/ = \{\n\t\t\tisa = XCBuildConfiguration;\n([\s\S]*?)^\t\t\};$/gm;
  for (const [, id, body] of pbxproj.matchAll(configurationPattern)) {
    const settingsBody =
      body.match(/^\t\t\tbuildSettings = \{\n([\s\S]*?)^\t\t\t\};$/m)?.[1] ?? '';
    const buildSettings: Record<string, string> = {};
    for (const [, key, value] of settingsBody.matchAll(
      /^\t{4}(\S+) = ([\s\S]*?);$/gm,
    )) {
      buildSettings[key] = value;
    }
    configurations[id] = {
      baseConfigurationReference: body.match(
        /baseConfigurationReference = \w+ \/\* (.+?) \*\/;/,
      )?.[1],
      buildSettings,
    };
  }

  const lists: Record<string, Record<string, XcodeBuildConfiguration>> = {};
  const listPattern =
    /\/\* Build configuration list for (.+?) \*\/ = \{\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = \(\n([\s\S]*?)\t\t\t\);/g;
  for (const [, listName, entries] of pbxproj.matchAll(listPattern)) {
    lists[listName] = {};
    for (const [, id, configurationName] of entries.matchAll(
      /(\w{24}) \/\* (.+?) \*\//g,
    )) {
      lists[listName][configurationName] = configurations[id];
    }
  }
  return lists;
};

const settingsDiff = (
  release: Record<string, string>,
  internal: Record<string, string>,
): string[] =>
  [...new Set([...Object.keys(release), ...Object.keys(internal)])]
    .filter((key) => release[key] !== internal[key])
    .sort();

describe('MetaMask Internal app', () => {
  describe('builds.yml', () => {
    it('defines an internal build for every distribution environment', () => {
      const { builds, distribution } = loadBuilds();

      const missing = Object.keys(distribution).filter(
        (environment) => !builds[`main-${environment}-internal`],
      );

      expect(missing).toEqual([]);
    });

    it.each(internalBuildNames())(
      '%s matches the build it mirrors except for the app variant and iOS signing',
      (internalName) => {
        const { builds } = loadBuilds();
        const mirroredName = mirroredBuildName(internalName);
        // build.yml runs `build:<platform>:<script_name>`, which defaults to the build name.
        const internalBuild = {
          ...builds[internalName],
          script_name: builds[internalName].script_name ?? internalName,
        };
        const mirroredBuild = {
          ...builds[mirroredName],
          script_name: builds[mirroredName].script_name ?? mirroredName,
        };
        const { MM_APP_VARIANT, ...internalEnv } = internalBuild.env ?? {};
        const { aws_secret: internalSecret, ...internalSigning } =
          internalBuild.signing ?? {};
        const { aws_secret: mirroredSecret, ...mirroredSigning } =
          mirroredBuild.signing ?? {};

        expect(MM_APP_VARIANT).toBe('internal');
        expect(internalEnv).toEqual(mirroredBuild.env);
        expect(internalSigning).toEqual(mirroredSigning);
        // metamask-mobile-internal-<signer>-signer holds the internal iOS profile and
        // otherwise the same values as metamask-mobile-main-<signer>-signer.
        expect(mirroredSecret).toMatch(/^metamask-mobile-main-\w+-signer$/);
        expect(internalSecret).toBe(
          String(mirroredSecret).replace('-main-', '-internal-'),
        );
        expect({ ...internalBuild, env: undefined, signing: undefined }).toEqual(
          { ...mirroredBuild, env: undefined, signing: undefined },
        );
      },
    );
  });

  describe('iOS', () => {
    it.each([
      ['production', MAIN_ENTITLEMENTS_PATH, INTERNAL_ENTITLEMENTS_PATH],
      ['debug', MAIN_DEBUG_ENTITLEMENTS_PATH, INTERNAL_DEBUG_ENTITLEMENTS_PATH],
    ])(
      'grants the %s entitlements except the main-only ones',
      (_, mainPath, internalPath) => {
        const mainEntitlements = parseEntitlements(mainPath);
        const expected = Object.fromEntries(
          Object.entries(mainEntitlements).filter(
            ([key]) => !MAIN_ONLY_ENTITLEMENTS.includes(key),
          ),
        );

        expect(Object.keys(mainEntitlements)).toEqual(
          expect.arrayContaining(MAIN_ONLY_ENTITLEMENTS),
        );
        expect(parseEntitlements(internalPath)).toEqual(expected);
      },
    );

    it.each(INTERNAL_CONFIGURATIONS)(
      'defines $internal on every configuration list',
      ({ main, internal }) => {
        const lists = parseConfigurationLists();

        expect(Object.keys(lists).length).toBeGreaterThan(0);
        for (const configurations of Object.values(lists)) {
          expect(Object.keys(configurations)).toEqual(
            expect.arrayContaining([main, internal]),
          );
        }
      },
    );

    it.each(INTERNAL_CONFIGURATIONS)(
      'builds $internal like $main apart from the MetaMask target app identity',
      ({ main, internal }) => {
        const lists = parseConfigurationLists();

        const differences = Object.fromEntries(
          Object.entries(lists).map(([listName, configurations]) => [
            listName,
            settingsDiff(
              configurations[main].buildSettings,
              configurations[internal].buildSettings,
            ).filter(
              // Local Debug-Internal builds can't pass the icon suffix, so it is set on the configuration.
              (key) =>
                !(internal === 'Debug-Internal' && key === 'MM_INTERNAL_APP_ICON_SUFFIX'),
            ),
          ]),
        );

        expect(differences).toEqual(
          Object.fromEntries(
            Object.keys(lists).map((listName) => [
              listName,
              listName === 'PBXNativeTarget "MetaMask"'
                ? [...INTERNAL_ONLY_TARGET_SETTINGS].sort()
                : [],
            ]),
          ),
        );
      },
    );

    it.each(INTERNAL_CONFIGURATIONS)(
      'uses the $pods-internal Pods xcconfig wherever $main uses the $pods one',
      ({ main, internal, pods }) => {
        const lists = parseConfigurationLists();

        for (const configurations of Object.values(lists)) {
          expect(configurations[internal].baseConfigurationReference).toBe(
            configurations[main].baseConfigurationReference?.replace(
              new RegExp(`\\.${pods}\\.xcconfig$`),
              `.${pods}-internal.xcconfig`,
            ),
          );
        }
      },
    );

    it('maps every Internal configuration to its Pods build type in the Podfile', () => {
      const podfile = fs.readFileSync(path.join(ROOT, 'ios/Podfile'), 'utf8');

      for (const { internal, pods } of INTERNAL_CONFIGURATIONS) {
        expect(podfile).toContain(`'${internal}' => :${pods}`);
      }
    });
  });

  describe('local development', () => {
    it('loads the internalDebug JS from Metro like the other debug variants', () => {
      const buildGradle = fs.readFileSync(
        path.join(ROOT, 'android/app/build.gradle'),
        'utf8',
      );

      expect(buildGradle).toMatch(
        /debuggableVariants = \[[^\]]*"internalDebug"[^\]]*\]/,
      );
    });
  });

  describe('app icon', () => {
    const ANDROID_ICONS_PATH = path.join(ROOT, 'android/app/src/internal/icons');
    const ANDROID_DENSITIES = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
    const ANDROID_MIPMAPS = [
      'ic_launcher.png',
      'ic_launcher_background.png',
      'ic_launcher_foreground.png',
      'ic_launcher_round.png',
    ];
    const iosIconSetPath = (name: string): string =>
      path.join(ROOT, `ios/MetaMask/Images.xcassets/${name}.appiconset/1024.png`);
    const androidMipmapPaths = (iconDir: string): string[] =>
      ANDROID_DENSITIES.flatMap((density) =>
        ANDROID_MIPMAPS.map((mipmap) =>
          path.join(ANDROID_ICONS_PATH, iconDir, 'res', `mipmap-${density}`, mipmap),
        ),
      );
    const internalEnvironments = (): string[] => {
      const { builds } = loadBuilds();
      return internalBuildNames().map((name) =>
        String(builds[name].env?.METAMASK_ENVIRONMENT),
      );
    };

    it('picks the icon set from MM_INTERNAL_APP_ICON_SUFFIX in Release-Internal', () => {
      const target = parseConfigurationLists()['PBXNativeTarget "MetaMask"'];

      expect(
        target['Release-Internal'].buildSettings.ASSETCATALOG_COMPILER_APPICON_NAME,
      ).toBe('"AppIcon-Internal$(MM_INTERNAL_APP_ICON_SUFFIX)"');
    });

    it('has a plain fallback icon on both platforms', () => {
      const missing = [
        iosIconSetPath('AppIcon-Internal'),
        ...androidMipmapPaths('default'),
      ].filter((filePath) => !fs.existsSync(filePath));

      expect(missing).toEqual([]);
    });

    it('keeps Android launcher icons out of src/internal/res', () => {
      // Gradle adds one icons/<name>/res to the internal flavor; mipmaps in res would duplicate them.
      const internalRes = path.join(ROOT, 'android/app/src/internal/res');

      expect(
        fs.readdirSync(internalRes).filter((dir) => dir.startsWith('mipmap')),
      ).toEqual([]);
    });

    it('has internal builds for rc, exp, beta and dev', () => {
      const environments = internalEnvironments();

      expect(environments).toEqual(
        expect.arrayContaining(['rc', 'exp', 'beta', 'dev']),
      );
    });

    it('has an environment icon for every internal build on both platforms', () => {
      const environments = internalEnvironments();

      const missing = environments
        .flatMap((environment) => [
          iosIconSetPath(`AppIcon-Internal-${environment}`),
          ...androidMipmapPaths(environment),
        ])
        .filter((filePath) => !fs.existsSync(filePath));

      expect(missing).toEqual([]);
    });
  });
});
