/* eslint-disable import-x/no-commonjs */

const {
  routeIsolationZones,
} = require('./scripts/eslint-route-isolation-zones');
// Predict boundary fence (PRED-1399): outside Predict, import only
// `app/components/UI/PredictNext/index.ts`. The zones carry both allowlists
// (permanent composition wiring and the shrink-only burn-down list) in their
// `target`, so every override below that sets `import-x/no-restricted-paths`
// spreads `predictBoundaryZones` verbatim. PRED-1340 migration PRs delete
// their files from `predictImportBurndownFiles` in
// scripts/eslint-predict-boundary-zones.js.
const {
  predictBoundaryZones,
} = require('./scripts/eslint-predict-boundary-zones');

// Existing BN.js migration zone, kept in a named const so it can be
// re-declared by the route-isolation overrides below without duplicating
// the message text.
const utilNumberDeprecationZone = {
  target: 'app',
  from: 'app/util/number/index.js',
  message:
    'app/util/number/index.js is deprecated. Import the BigInt-based replacement from app/util/number/bigint instead. See app/util/number/bigint-migration-reference.test.ts for migration patterns.',
};

/**
 * Files still allowed to import deprecated `app/util/number/index.js` during
 * the BN.js → BigInt migration. Kept in one array so the default import-fence
 * override can exclude them while the follow-up override below re-applies only
 * the expo-haptics / perps restrictions (see comments on those overrides).
 */
const utilNumberImportBurndownFiles = [
  'app/component-library/components-temp/CustomSpendCap/CustomInput/CustomInput.tsx',
  'app/component-library/components-temp/CustomSpendCap/CustomSpendCap.tsx',
  'app/components/UI/AccountInfoCard/index.js',
  'app/components/UI/Bridge/components/QuoteSelectorView/QuoteRow.tsx',
  'app/components/UI/Bridge/hooks/useFormattedBalanceWithThreshold/index.ts',
  'app/components/UI/Bridge/hooks/useHasSufficientGas/index.ts',
  'app/components/UI/Bridge/hooks/useInsufficientBalance/index.ts',
  'app/components/UI/Bridge/hooks/useTokenBalanceInUsd/index.ts',
  'app/components/UI/Bridge/hooks/useTokensWithBalance/index.ts',
  'app/components/UI/Bridge/utils/exchange-rates.ts',
  'app/components/UI/Bridge/utils/formatNetworkFee.test.ts',
  'app/components/UI/Bridge/utils/formatNetworkFee.ts',
  'app/components/UI/Bridge/utils/transaction-history.ts',
  'app/components/UI/Earn/Views/EarnInputView/EarnInputView.test.tsx',
  'app/components/UI/Earn/Views/EarnLendingDepositConfirmationView/components/Erc20TokenHero/index.tsx',
  'app/components/UI/Earn/Views/EarnLendingDepositConfirmationView/index.tsx',
  'app/components/UI/Earn/Views/EarnLendingWithdrawalConfirmationView/index.tsx',
  'app/components/UI/Earn/Views/EarnWithdrawInputView/EarnWithdrawInputView.tsx',
  'app/components/UI/Earn/components/EarnLendingBalance/index.tsx',
  'app/components/UI/Earn/components/Earnings/EarningsHistory/EarningsHistory.utils.ts',
  'app/components/UI/Earn/components/InputDisplay/InputDisplay.test.tsx',
  'app/components/UI/Earn/hooks/useEarnGasFee.ts',
  'app/components/UI/Earn/hooks/useEarnInput.ts',
  'app/components/UI/Earn/hooks/useEarnings.ts',
  'app/components/UI/Earn/hooks/useInput.ts',
  'app/components/UI/Earn/hooks/useMultichainInputHandlers.ts',
  'app/components/UI/Earn/hooks/useMusdBalance.ts',
  'app/components/UI/Earn/hooks/useMusdCtaVisibility.ts',
  'app/components/UI/Earn/utils/number.ts',
  'app/components/UI/Earn/utils/token/index.ts',
  'app/components/UI/Earn/utils/tron.ts',
  'app/components/UI/HardwareWallet/AccountDetails/index.tsx',
  'app/components/UI/Money/constants/activityStyles.ts',
  'app/components/UI/Money/hooks/useMoneyAccountBalance.ts',
  'app/components/UI/Money/utils/moneyActivityFiat.ts',
  'app/components/UI/Notification/TransactionNotification/index.js',
  'app/components/UI/Stake/components/StakingBalance/StakingBanners/ClaimBanner/ClaimBanner.tsx',
  'app/components/UI/Stake/components/StakingConfirmation/TokenValueStack/TokenValueStack.test.tsx',
  'app/components/UI/Stake/components/StakingConfirmation/TokenValueStack/TokenValueStack.tsx',
  'app/components/UI/Stake/hooks/useBalance.ts',
  'app/components/UI/UrlAutocomplete/Result.tsx',
  'app/components/Views/NetworksManagement/NetworkDetailsView/hooks/useNetworkValidation.ts',
  'app/components/Views/SocialLeaderboard/TraderPositionView/components/QuickBuyBottomSheet/useQuickBuyBottomSheet.ts',
  'app/components/Views/SocialLeaderboard/TraderPositionView/components/QuickBuyBottomSheet/useQuickBuyQuotes.ts',
  'app/components/Views/SocialLeaderboard/utils/formatters.ts',
  'app/components/Views/confirmations/components/gas/max-base-fee-input/max-base-fee-input.tsx',
  'app/components/Views/confirmations/components/gas/priority-fee-input/priority-fee-input.tsx',
  'app/components/Views/confirmations/components/info/typed-sign-v3v4/simulation/components/native-value-display/native-value-display.tsx',
  'app/components/Views/confirmations/components/info/typed-sign-v3v4/simulation/components/value-display/value-display.tsx',
  'app/components/Views/confirmations/components/transactions/custom-amount/custom-amount.tsx',
  'app/components/Views/confirmations/external/staking/hooks/useStakingDetails.ts',
  'app/components/Views/confirmations/hooks/gas/useCancelSpeedupGas/useCancelSpeedupGas.ts',
  'app/components/Views/confirmations/hooks/send/useBalance.ts',
  'app/components/Views/confirmations/hooks/send/useCurrencyConversions.ts',
  'app/components/Views/confirmations/hooks/send/usePercentageAmount.ts',
  'app/components/Views/confirmations/hooks/useTokenAmount.ts',
  'app/components/Views/confirmations/legacy/components/CustomNonceModal/index.js',
  'app/components/Views/confirmations/legacy/components/WatchAssetRequest/index.js',
  'app/components/Views/confirmations/utils/send.ts',
  'app/components/hooks/useAddressBalance/useAddressBalance.ts',
  'app/components/hooks/useGetFormattedTokensPerChain.tsx',
  'app/components/hooks/useGetTotalFiatBalanceCrossChains.tsx',
  'app/core/Engine/Engine.ts',
  'app/core/NotificationManager.js',
  'app/selectors/earnController/earn/index.ts',
  'app/selectors/multichain/evm.ts',
  // `app/util/**` importers of `./number` or `../number` (resolves to `index.js`);
  // same burndown contract as feature files — remove when migrated to
  // `../number/bigint` (or `./number/bigint` from `app/util/`).
  'app/util/confirm-tx.js',
  'app/util/conversions.js',

  'app/util/confirmation/transactions.ts',
  'app/util/custom-gas/index.js',
  'app/util/transactions/index.js',
  'app/util/transactions/index.test.ts',
];

// Shared by the *.view.test.* and tests/component-view/** overrides so the
// fake-timer ban cannot drift. Covers the whole jest fake-timer API, `*Async`
// variants included.
// no-restricted-syntax is one severity per override, so the error bans stay
// here and the warn-level flake checks are a later block in eslint.config.mjs.
// A second override for the same files would replace this list.
const CV_SKILL_URL =
  'https://github.com/MetaMask/skills/blob/main/domains/testing/skills/mobile-testing/references/component-view.md';

const cvFakeTimerBan = {
  selector:
    "CallExpression[callee.object.name='jest'][callee.property.name=/^(useFakeTimers|useRealTimers|advanceTimersByTime(Async)?|advanceTimersToNextTimer(Async)?|runAllTimers(Async)?|runOnlyPendingTimers(Async)?|runAllTicks|setSystemTime|clearAllTimers)$/]",
  message:
    'Component-view tests must not use fake timers. Test countdowns, debounces, and expiry in a unit test, where fake timers are allowed, or serve fixtures already in the target state. See the mobile-testing skill: ' +
    CV_SKILL_URL,
};

const cvViewMockMessage =
  'Arbitrary jest.mock() is not allowed in a component-view test. Drive behaviour through Redux state, presets, and renderers, or intercept HTTP with tests/component-view/api-mocking (nock). Only Engine (core/Engine or core/Engine/Engine) and react-native-device-info may be mocked. See the mobile-testing skill: ' +
  CV_SKILL_URL;

const cvHelperMockMessage =
  'Arbitrary jest.mock() is not allowed in component-view helpers. Add a framework mock only in tests/component-view/mocks.ts, and only for Engine, react-native-device-info, expo-web-browser, generateDeviceAnalyticsMetaData, or react-native/Libraries/Animated/Easing. See the mobile-testing skill: ' +
  CV_SKILL_URL;

// Exact module specifiers already passed to jest.mock in tests/component-view/mocks.ts.
const cvHelperMockModules = [
  'expo-web-browser',
  '../../app/core/Engine',
  '../../app/core/Engine/Engine.ts',
  'react-native-device-info',
  '../../app/util/metrics/DeviceAnalyticsMetaData/generateDeviceAnalyticsMetaData',
  'react-native/Libraries/Animated/Easing',
];

const cvViewMockBan = {
  selector:
    "CallExpression[callee.object.name='jest'][callee.property.name='mock'][arguments.0.type='Literal'][arguments.0.value!='../../../core/Engine'][arguments.0.value!='../../../core/Engine/Engine'][arguments.0.value!='react-native-device-info']",
  message: cvViewMockMessage,
};

const cvHelperMockBan = {
  selector:
    "CallExpression[callee.object.name='jest'][callee.property.name='mock'][arguments.0.type='Literal']" +
    cvHelperMockModules.map((mod) => `[arguments.0.value!='${mod}']`).join(''),
  message: cvHelperMockMessage,
};

const cvDynamicMockBan = (message) => ({
  selector:
    "CallExpression[callee.object.name='jest'][callee.property.name='mock']:not([arguments.0.type='Literal'])",
  message,
});

// no-unnecessary-arbitrary-value across all app source; the rest of the
// tailwindcss rules stay scoped to the two trees they cover today. The
// detection options live on the rule, not as settings.tailwindcss: rule
// options win over settings (see the plugin's settings.js getOption), and
// shared settings would hand classRegex to every tailwindcss rule, widening
// classnames-order and enforces-shorthand to twClassName and className
// attributes (~1,400 autofixable findings; deferred from the spacing-grid
// lint PR). twClassName attributes are not read without a classRegex, and
// tw.style() needs an explicit callee entry because callees match
// `object.property` strings exactly.
const tailwindNoUnnecessaryArbitraryValue = [
  'error',
  {
    callees: ['twClassName', 'tw', 'tw.style'],
    classRegex: '^(class(Name)?|twClassName)$',
    config: './tailwind.config.js',
    tags: ['tw'],
  },
];

module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  extends: [
    '@react-native',
    'eslint:recommended',
    // '@metamask/eslint-config', // TODO: Enable when ready
    'plugin:import-x/warnings',
    'plugin:react/recommended',
  ],
  // ESLint can find the plugin without the `eslint-plugin-` prefix. Ex. `eslint-plugin-react-compiler` -> `react-compiler`
  plugins: [
    '@typescript-eslint',
    '@metamask/design-tokens',
    'promise',
    'react-compiler',
    'tailwindcss',
  ],
  overrides: [
    {
      files: ['tests/**/*.{js,ts}'],
      extends: ['./tests/framework/.eslintrc.js'],
    },
    {
      // These files intentionally omit dependencies from a useEffect/useCallback
      // (documented inline at each call site). The React Compiler refuses to
      // optimize any file containing an inline `eslint-disable` for a React
      // rule, so the suppression is relocated here (invisible to the compiler)
      // instead of being a per-line comment. Runtime behavior is unchanged.
      files: [
        'app/components/hooks/useAsyncResult.ts',
        'app/components/hooks/useOTAUpdates.ts',
        'app/components/Nav/Main/index.js',
        'app/components/Nav/App/AppShellEffects/AppShellEffects.tsx',
        // Card: capabilities are re-read from Engine when providerId/location
        // change; Engine.context is a module singleton, not a reactive dep.
        'app/components/UI/Card/hooks/useCardCapabilities.ts',
      ],
      rules: {
        'react-hooks/exhaustive-deps': 'off',
      },
    },
    {
      files: ['*.{ts,tsx}'],
      extends: ['@metamask/eslint-config-typescript'],
      rules: {
        // TODO: re-enable
        'jsdoc/no-types': 'off',
        'react/display-name': 'off',
        'react/no-unused-prop-types': 'off',
        'react/prop-types': 'off',
        'react/self-closing-comp': 'off',
        // Temporarily overriding this rule to postpone this breaking change: https://github.com/MetaMask/eslint-config/pull/216
        // TODO: Remove this override and align on prefering type over interface.
        '@typescript-eslint/consistent-type-definitions': [
          'error',
          'interface',
        ],
        '@typescript-eslint/no-explicit-any': 'error',
        // Surface JSDoc @deprecated annotations at every use-site (warn for now;
        // ratchet to 'error' once the BN.js → BigInt migration is complete).
        // Pairs with the `import-x/no-restricted-paths` fence on
        // `app/util/number/index.js` in the app import-fence override below.
        // Oxlint owns this rule. It is a warning in .oxlintrc.json and runs
        // in type-aware mode (oxlint-tsgolint), so it is off here.
        '@typescript-eslint/no-deprecated': 'off',
        // Oxlint owns these five too, as errors. The shared config turns
        // them on and they need type information. ESLint no longer loads the
        // TypeScript project (no parserOptions.project), so a rule that needs
        // type information throws if it is turned on here.
        '@typescript-eslint/no-array-delete': 'off',
        '@typescript-eslint/no-for-in-array': 'off',
        '@typescript-eslint/no-meaningless-void-operator': 'off',
        '@typescript-eslint/no-unnecessary-qualifier': 'off',
        '@typescript-eslint/no-unsafe-unary-minus': 'off',
        // Under discussion
        '@typescript-eslint/no-duplicate-enum-values': 'off',
        '@typescript-eslint/no-shadow': [
          'warn',
          {
            builtinGlobals: true,
            allow: ['Text'],
          },
        ],

        // Fast check. Warn, rather than error, so new hits from main do not
        // fail CI. The options match the shared config. Oxlint 1.93 has no
        // equivalent, so this stays on ESLint.
        '@typescript-eslint/naming-convention': [
          'warn',
          {
            selector: 'default',
            format: ['camelCase'],
            leadingUnderscore: 'allow',
            trailingUnderscore: 'forbid',
          },
          {
            selector: 'enumMember',
            format: ['PascalCase'],
          },
          {
            selector: 'import',
            format: ['camelCase', 'PascalCase', 'snake_case', 'UPPER_CASE'],
          },
          {
            selector: 'interface',
            format: ['PascalCase'],
            custom: {
              regex: '^I[A-Z]',
              match: false,
            },
          },
          {
            selector: 'objectLiteralMethod',
            format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
          },
          {
            selector: 'objectLiteralProperty',
            format: null,
          },
          {
            selector: 'typeLike',
            format: ['PascalCase'],
          },
          {
            selector: 'typeParameter',
            format: ['PascalCase'],
            custom: { regex: '^.{3,}', match: true },
          },
          {
            selector: 'variable',
            format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
            leadingUnderscore: 'allow',
          },
          {
            selector: 'parameter',
            format: ['camelCase', 'PascalCase'],
            leadingUnderscore: 'allow',
          },
          {
            selector: [
              'classProperty',
              'objectLiteralProperty',
              'typeProperty',
              'classMethod',
              'objectLiteralMethod',
              'typeMethod',
              'accessor',
              'enumMember',
            ],
            format: null,
            modifiers: ['requiresQuotes'],
          },
        ],
        // Oxlint owns these. explicit-function-return-type, no-empty-object-type,
        // and no-unused-vars are warnings there. no-wrapper-object-types and
        // prefer-enum-initializers are errors there, and their existing hits
        // are in oxlint-suppressions.json. The shared config turns all five
        // on, so they are set to off here.
        '@typescript-eslint/explicit-function-return-type': 'off',
        '@typescript-eslint/no-empty-object-type': 'off',
        '@typescript-eslint/no-unused-vars': 'off',
        '@typescript-eslint/no-wrapper-object-types': 'off',
        '@typescript-eslint/prefer-enum-initializers': 'off',
        // Slow type checks. The shared config turns these on and they need type
        // information. Oxlint owns them, as errors, for TypeScript files, with
        // the shared config's options. Existing hits are in
        // oxlint-suppressions.json. unbound-method is off in *.test and *.spec
        // files, where asserting on a method reference is the usual pattern.
        '@typescript-eslint/await-thenable': 'off',
        '@typescript-eslint/consistent-type-exports': 'off',
        '@typescript-eslint/no-base-to-string': 'off',
        '@typescript-eslint/no-floating-promises': 'off',
        '@typescript-eslint/no-implied-eval': 'off',
        '@typescript-eslint/no-misused-promises': 'off',
        '@typescript-eslint/no-unnecessary-boolean-literal-compare': 'off',
        '@typescript-eslint/no-unnecessary-type-assertion': 'off',
        '@typescript-eslint/only-throw-error': 'off',
        '@typescript-eslint/prefer-includes': 'off',
        '@typescript-eslint/prefer-nullish-coalescing': 'off',
        '@typescript-eslint/prefer-optional-chain': 'off',
        '@typescript-eslint/prefer-promise-reject-errors': 'off',
        '@typescript-eslint/prefer-readonly': 'off',
        '@typescript-eslint/prefer-reduce-type-parameter': 'off',
        '@typescript-eslint/prefer-string-starts-ends-with': 'off',
        '@typescript-eslint/promise-function-async': 'off',
        '@typescript-eslint/restrict-plus-operands': 'off',
        '@typescript-eslint/restrict-template-expressions': 'off',
        '@typescript-eslint/switch-exhaustiveness-check': 'off',
        '@typescript-eslint/unbound-method': 'off',
        // The shared config leaves these off, so they are off in Oxlint too.
        '@typescript-eslint/consistent-type-imports': 'off',
        '@typescript-eslint/no-duplicate-type-constituents': 'off',
        '@typescript-eslint/no-redundant-type-constituents': 'off',
        '@typescript-eslint/no-throw-literal': 'off',
        '@typescript-eslint/no-unnecessary-type-arguments': 'off',
        '@typescript-eslint/no-unsafe-enum-comparison': 'off',
        'no-restricted-syntax': [
          'error',
          {
            selector: 'WithStatement',
            message: 'With statements are not allowed',
          },
          {
            selector: 'SequenceExpression',
            message: 'Sequence expressions are not allowed',
          },
          // {
          //   selector: "BinaryExpression[operator='in']",
          //   message: 'The "in" operator is not allowed',
          // },
          // {
          //   selector:
          //     "PropertyDefinition[accessibility='private'], MethodDefinition[accessibility='private'], TSParameterProperty[accessibility='private']",
          //   message: 'Use a hash name instead.',
          // },
        ],
      },
    },
    // MMQA-2174 / MMQA-2173: re-apply after *.{ts,tsx} override which replaces no-restricted-syntax
    {
      files: ['tests/page-objects/**/*.{js,ts}', 'tests/flows/**/*.{js,ts}'],
      excludedFiles: [
        'tests/page-objects/**/*.test.ts',
        'tests/page-objects/**/*.test.js',
        'tests/flows/**/*.test.ts',
        'tests/flows/**/*.test.js',
      ],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector: 'WithStatement',
            message: 'With statements are not allowed',
          },
          {
            selector: 'SequenceExpression',
            message: 'Sequence expressions are not allowed',
          },
          {
            selector: "Identifier[name='FrameworkDetector']",
            message:
              'Do not use FrameworkDetector in POs/flows. Use Gestures/Assertions/Matchers.',
          },
        ],
      },
    },
    {
      files: ['tests/smoke-appium/**/*.{js,ts}'],
      excludedFiles: ['tests/smoke-appium/**/*.test.ts'],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector: 'WithStatement',
            message: 'With statements are not allowed',
          },
          {
            selector: 'SequenceExpression',
            message: 'Sequence expressions are not allowed',
          },
          {
            selector: "Identifier[name='FrameworkDetector']",
            message:
              'Do not use FrameworkDetector in specs. Use Gestures/Assertions/Matchers.',
          },
        ],
      },
    },
    {
      files: ['*.js', '*.jsx'],
      parser: '@babel/eslint-parser',
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          presets: ['@babel/preset-env'],
        },
      },
      rules: {
        // under discussion
        'no-unused-vars': 'off',
        'react/no-unstable-nested-components': [
          'warn',
          {
            allowAsProps: true,
          },
        ],
      },
    },
    {
      files: ['scripts/**/*.mjs'],
      parser: '@babel/eslint-parser',
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          presets: ['@babel/preset-env'],
        },
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      rules: {
        'no-console': 'off',
        'import-x/no-commonjs': 'off',
        'import-x/no-nodejs-modules': 'off',
      },
    },
    {
      files: [
        'scripts/**/*.{js,ts}',
        '.yarn/plugins/**/*.test.ts',
        'tests/tools/**/*.{js,ts}',
        'app.config.js',
      ],
      rules: {
        'no-console': 'off',
        'import-x/no-commonjs': 'off',
        'import-x/no-nodejs-modules': 'off',
      },
    },
    {
      files: ['tests/module-mocking/**/*.{js,ts}'],
      rules: {
        'no-console': 'off',
      },
    },
    {
      files: [
        'app/components/**/*.{js,jsx,ts,tsx}',
        'app/component-library/**/*.{js,jsx,ts,tsx}',
      ],
      rules: {
        '@metamask/design-tokens/color-no-hex': 'error',
      },
    },

    {
      files: [
        'app/components/UI/Name/**/*.{js,ts,tsx}',
        'app/components/UI/SimulationDetails/**/*.{js,ts,tsx}',
        'app/components/hooks/DisplayName/**/*.{js,ts,tsx}',
        'app/components/Views/confirmations/**/*.{js,ts,tsx}',
      ],
      excludedFiles: [
        'app/components/Views/confirmations/components/WatchAssetRequest/**/*.{js,ts,tsx}',
      ],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector: `ImportSpecifier[imported.name=/${[
              'selectChainId',
              'selectContractExchangeRates',
              'selectConversionRate',
              'selectNetworkClientId',
              'selectNetworkStatus',
              'selectNickname',
              'selectProviderConfig',
              'selectProviderType',
              'selectRpcUrl',
              'selectSelectedNetworkClientId',
              'selectEvmTicker',
            ]
              .map((method) => `^${method}$`)
              .join('|')}/]`,
            message: 'Avoid using global network selectors in confirmations',
          },
        ],
      },
    },
    {
      files: [
        'app/component-library/**/*.{js,ts,tsx}',
        'app/components/**/*.{js,ts,tsx}',
      ],
      plugins: ['tailwindcss'],
      rules: {
        'tailwindcss/classnames-order': 'error',
        'tailwindcss/enforces-negative-arbitrary-values': 'error',
        'tailwindcss/enforces-shorthand': 'error',
        'tailwindcss/no-arbitrary-value': 'off', // There are legitimate reasons to use arbitrary values but we should specifically error on static colors
        'tailwindcss/no-custom-classname': 'error',
        'tailwindcss/no-contradicting-classname': 'error',
        'tailwindcss/no-unnecessary-arbitrary-value': 'error',
      },
      settings: {
        tailwindcss: {
          callees: ['twClassName', 'tw'],
          config: './tailwind.config.js',
          // React Native has no CSS files. Without this, no-custom-classname
          // searches the whole repo for *.css every 5 seconds.
          cssFiles: [],
          tags: ['tw'], // Enable template literal support for tw`classnames`
        },
      },
    },
    {
      // Tests, stories and __mocks__ stay linted only where the tailwindcss
      // override above already lints them (components and component-library
      // have no such exclusion); the rule entry from this later override
      // replaces the plain 'error' there so the wider detection applies
      // without touching the other tailwindcss rules.
      files: ['app/**/*.{js,jsx,ts,tsx}'],
      excludedFiles: [
        'app/component-library/**',
        'app/components/**',
        '**/*.test.{js,jsx,ts,tsx}',
        '**/*.stories.{js,jsx,ts,tsx}',
        '**/__mocks__/**',
      ],
      rules: {
        'tailwindcss/no-unnecessary-arbitrary-value':
          tailwindNoUnnecessaryArbitraryValue,
      },
    },
    {
      // Same rule inside the two trees the tailwindcss override above covers,
      // including their test, story and __mocks__ files.
      files: [
        'app/component-library/**/*.{js,ts,tsx}',
        'app/components/**/*.{js,ts,tsx}',
      ],
      rules: {
        'tailwindcss/no-unnecessary-arbitrary-value':
          tailwindNoUnnecessaryArbitraryValue,
      },
    },
    {
      // The React Compiler does not run under Jest (see
      // scripts/react-compiler.js), so it never compiles these files.
      files: [
        '**/*.test.{js,jsx,ts,tsx}',
        '**/__mocks__/**',
        '**/*.mock.{js,ts,tsx}',
        'tests/**',
      ],
      rules: {
        'react-compiler/react-compiler': 'off',
      },
    },
    {
      files: ['**/*.view.test.{js,ts,tsx,jsx}'],
      rules: {
        'no-restricted-syntax': [
          'error',
          cvViewMockBan,
          cvDynamicMockBan(cvViewMockMessage),
          cvFakeTimerBan,
        ],
      },
    },
    {
      // Helpers keep the base bans and the fake-timer ban. jest.mock is
      // limited to the modules tests/component-view/mocks.ts already mocks.
      files: ['tests/component-view/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector: 'WithStatement',
            message: 'With statements are not allowed',
          },
          {
            selector: 'SequenceExpression',
            message: 'Sequence expressions are not allowed',
          },
          cvFakeTimerBan,
          cvHelperMockBan,
          cvDynamicMockBan(cvHelperMockMessage),
        ],
      },
    },
    {
      files: ['**/*.test.{js,ts,tsx,jsx}', '**/*.spec.{js,ts,tsx,jsx}'],
      plugins: ['jest'],
      rules: {
        // Prevent new file-based snapshots. Inline snapshots (toMatchInlineSnapshot)
        // are still allowed as they keep assertions co-located with the test.
        'jest/no-restricted-matchers': [
          'error',
          {
            toMatchSnapshot:
              'Use toMatchInlineSnapshot() or an explicit assertion instead. File-based snapshots are being phased out.',
          },
        ],
      },
    },
    {
      // Matches CODEOWNERS `**/snaps/**` and `**/Snaps/**` (@MetaMask/core-platform).
      // ESLint cannot read CODEOWNERS.
      files: [
        '**/snaps/**/*.{test,spec}.{js,ts,tsx,jsx}',
        '**/Snaps/**/*.{test,spec}.{js,ts,tsx,jsx}',
      ],
      plugins: ['jest'],
      rules: {
        'jest/no-restricted-matchers': 'off',
      },
    },
    // ── Perps controller Core-alignment override ──
    // Enforces the same ESLint rules that Core's @metamask/eslint-config
    // applies to packages/perps-controller so that code written in mobile
    // passes Core's linter after a straight copy.
    //
    // Plugin differences from Core:
    //   - mobile uses `import` (eslint-plugin-import); Core uses `import-x`
    //     (eslint-plugin-import-x). Rules are identical; `--fix` in Core
    //     handles any formatting delta.
    {
      files: ['app/**/*-method-action-types*.ts'],
      excludedFiles: ['**/*.test.ts', '**/*.test.tsx'],
      rules: {
        // === Existing rule ===
        '@typescript-eslint/consistent-type-definitions': ['error', 'type'],

        // === Core base rules (from @metamask/eslint-config) ===
        'no-restricted-syntax': [
          'error',
          {
            selector: 'TSParameterProperty',
            message:
              'Prefer explicit property declaration and assignment in constructor.',
          },
          {
            selector: "MethodDefinition[accessibility='private']",
            message:
              'Use ES private class fields (#field) instead of TypeScript private keyword.',
          },
          {
            selector: "PropertyDefinition[accessibility='private']",
            message:
              'Use ES private class fields (#field) instead of TypeScript private keyword.',
          },
          // Mirror @metamask/eslint-config base rule — prevents `'x' in obj`
          // type-guards that would land in core as new `no-restricted-syntax`
          // suppressions. Use `hasProperty()` from `@metamask/utils` instead.
          {
            selector: "BinaryExpression[operator='in']",
            message:
              'The "in" operator is not allowed. Use `hasProperty()` from `@metamask/utils` instead.',
          },
          {
            selector: 'WithStatement',
            message: 'With statements are not allowed',
          },
          {
            selector: 'SequenceExpression',
            message: 'Sequence expressions are not allowed',
          },
        ],
        'id-denylist': [
          'error',
          'buf',
          'cat',
          'err',
          'cb',
          'cfg',
          'hex',
          'int',
          'msg',
          'num',
          'opt',
          'sig',
        ],
        'id-length': [
          'error',
          {
            min: 2,
            exceptionPatterns: ['_', 'a', 'b', 'i', 'j', 'k'],
            properties: 'never',
          },
        ],
        'no-negated-condition': 'error',
        'no-eq-null': 'error',
        'no-nested-ternary': 'error',
        'no-plusplus': ['error', { allowForLoopAfterthoughts: true }],
        'require-unicode-regexp': 'error',
        'consistent-return': 'error',
        'prefer-template': 'error',
        'prefer-destructuring': [
          'error',
          {
            VariableDeclarator: { array: false, object: true },
            AssignmentExpression: { array: false, object: false },
          },
          { enforceForRenamedProperties: false },
        ],
        'no-implicit-coercion': 'error',
        'no-param-reassign': 'error',
        'no-duplicate-imports': 'off',
        curly: ['error', 'all'],
        'no-void': 'error',

        // === TypeScript type-aware rules ===
        'no-shadow': 'off',
        '@typescript-eslint/no-shadow': ['error', { builtinGlobals: true }],
        '@typescript-eslint/prefer-nullish-coalescing': 'error',
        '@typescript-eslint/prefer-readonly': 'error',
        // Oxlint ignores these generated files, so this stays an error here.
        '@typescript-eslint/explicit-function-return-type': 'error',
        '@typescript-eslint/naming-convention': [
          'error',
          {
            selector: 'default',
            format: ['camelCase'],
            leadingUnderscore: 'allow',
            trailingUnderscore: 'forbid',
          },
          {
            selector: 'enumMember',
            format: ['PascalCase'],
          },
          {
            selector: 'import',
            format: ['camelCase', 'PascalCase', 'snake_case', 'UPPER_CASE'],
          },
          {
            selector: 'interface',
            format: ['PascalCase'],
            custom: {
              regex: '^I[A-Z]',
              match: false,
            },
          },
          {
            selector: 'objectLiteralMethod',
            format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
          },
          {
            selector: 'objectLiteralProperty',
            format: null,
          },
          {
            selector: 'typeLike',
            format: ['PascalCase'],
          },
          {
            selector: 'typeParameter',
            format: ['PascalCase'],
            custom: { regex: '^.{3,}', match: true },
          },
          {
            selector: 'variable',
            format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
            leadingUnderscore: 'allow',
          },
          {
            selector: 'parameter',
            format: ['camelCase', 'PascalCase'],
            leadingUnderscore: 'allow',
          },
          {
            selector: [
              'classProperty',
              'objectLiteralProperty',
              'typeProperty',
              'classMethod',
              'objectLiteralMethod',
              'typeMethod',
              'accessor',
              'enumMember',
            ],
            format: null,
            modifiers: ['requiresQuotes'],
          },
        ],
        '@typescript-eslint/consistent-type-exports': 'error',
        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/restrict-template-expressions': 'error',

        // === Import rules ===
        'import-x/consistent-type-specifier-style': [
          'error',
          'prefer-top-level',
        ],
        'import-x/no-named-as-default': 'error',
        'import-x/order': [
          'error',
          {
            groups: [
              ['builtin', 'external'],
              ['internal', 'parent', 'sibling', 'index'],
            ],
            pathGroups: [
              {
                pattern: '#*/**',
                group: 'internal',
              },
            ],
            alphabetize: { order: 'asc', caseInsensitive: true },
            'newlines-between': 'always',
          },
        ],

        // === JSDoc rules ===
        'jsdoc/check-alignment': 'error',
        'jsdoc/tag-lines': ['error', 'any', { startLines: 1 }],
        'jsdoc/check-param-names': 'error',
        'jsdoc/require-param': 'error',
        'jsdoc/require-param-description': 'error',
        'jsdoc/require-returns': 'error',
        'jsdoc/require-returns-description': 'error',

        // === Promise rules (eslint-plugin-promise) ===
        'promise/always-return': 'error',
        'promise/no-nesting': 'error',
        'promise/no-callback-in-promise': 'error',
        'promise/param-names': 'error',
      },
    },
    {
      // Default app import fences (expo-haptics, perps, deprecated util/number/index.js).
      // `excludedFiles` applies to the whole override — listing burn-down paths
      // here would incorrectly skip expo/perps for those files, so burn-down is
      // excluded from *this* block only and picked up by the next override.
      files: ['app/**/*.{ts,tsx,js,jsx}'],
      excludedFiles: [
        // Designated expo-haptics wrapper — only this tree may import expo-haptics.
        'app/util/haptics/**/*.{ts,tsx,js,jsx}',
        // Legacy number utils + parity tests.
        'app/util/number/**',
        // BN.js → BigInt burn-down: still allowed util/number imports; see next override.
        ...utilNumberImportBurndownFiles,
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'expo-haptics',
                message:
                  'Import from app/util/haptics instead of expo-haptics directly.',
              },
            ],
            patterns: [
              {
                group: ['expo-haptics/*'],
                message:
                  'Import from app/util/haptics instead of expo-haptics directly.',
              },
            ],
          },
        ],
        // Fences the deprecated `app/util/number/index.js` module. We use
        // `import-x/no-restricted-paths` (not `no-restricted-imports`) because
        // it resolves each import to its absolute file, which means a single
        // entry catches every spelling that lands on `index.js` — bare
        // (`from '../util/number'`), explicit (`'../util/number/index'`),
        // and explicit-with-extension. Sibling modules like `bigint`,
        // `bignumber`, and `subscriptNotation` resolve to different files
        // and are unaffected, so no negation list is needed. Inherits the
        // burn-down allowlist from this override's `excludedFiles`; the
        // burn-down override below intentionally does not re-declare this
        // rule, so allow-listed files remain exempt.
        //
        // ESLint replaces this rule per override instead of merging it, so
        // every override that sets it must spread `predictBoundaryZones`
        // (scripts/eslint-predict-boundary-zones.test.ts checks that).
        'import-x/no-restricted-paths': [
          'error',
          { zones: [utilNumberDeprecationZone, ...predictBoundaryZones] },
        ],
      },
    },
    {
      // Re-apply expo-haptics + perps only for burn-down files. A second
      // override is required because ESLint replaces `no-restricted-imports`
      // when the same rule is set again — we cannot use one override with only
      // `excludedFiles` for util/number without silently dropping other fences.
      files: utilNumberImportBurndownFiles,
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'expo-haptics',
                message:
                  'Import from app/util/haptics instead of expo-haptics directly.',
              },
            ],
            patterns: [
              {
                group: ['expo-haptics/*'],
                message:
                  'Import from app/util/haptics instead of expo-haptics directly.',
              },
            ],
          },
        ],
      },
    },
    {
      // Route-module isolation per ADR 0020 (modularize-routes), scoped to
      // `app/components/Views/**`. Declared in its own override because the
      // BN.js migration override above excludes `excludedFiles`, which would
      // otherwise silently exempt every Views file on the burn-down list
      // from route isolation. Re-declares the BN.js zone here so that
      // non-burn-down Views files keep their BN.js fence (ESLint replaces
      // `import-x/no-restricted-paths` per override rather than merging).
      // See scripts/eslint-route-isolation-zones.js for zone generation.
      files: ['app/components/Views/**/*.{ts,tsx,js,jsx}'],
      excludedFiles: utilNumberImportBurndownFiles,
      rules: {
        'import-x/no-restricted-paths': [
          'error',
          {
            zones: [
              utilNumberDeprecationZone,
              ...routeIsolationZones,
              ...predictBoundaryZones,
            ],
          },
        ],
      },
    },
    {
      // Burn-down Views files (and all other burn-down files): apply only
      // the route-isolation zones. The BN.js fence stays disabled while
      // those files complete their BigInt migration; route isolation must
      // still apply so new cross-route imports added to a burn-down file
      // are caught. Route-isolation zones target only `Views/<route>`
      // paths, so they are a no-op for non-Views burn-down files; the
      // Predict boundary zones apply to every burn-down file.
      files: utilNumberImportBurndownFiles,
      rules: {
        'import-x/no-restricted-paths': [
          'error',
          { zones: [...routeIsolationZones, ...predictBoundaryZones] },
        ],
      },
    },
    {
      // The default import-fence override excludes these trees (for
      // expo-haptics and the legacy number utils), which also drops its
      // `import-x/no-restricted-paths` zones. Give them the Predict boundary
      // so no file under `app/` falls outside it.
      files: [
        'app/util/haptics/**/*.{ts,tsx,js,jsx}',
        'app/util/number/**/*.{ts,tsx,js,jsx}',
      ],
      rules: {
        'import-x/no-restricted-paths': [
          'error',
          { zones: predictBoundaryZones },
        ],
      },
    },
  ],

  globals: {
    process: true,
    beforeAll: true,
    afterAll: true,
    afterEach: true,
    describe: true,
    expect: true,
    it: true,
    jasmine: true,
    jest: true,
    spyOn: true,
    element: true,
    by: true,
    beforeEach: true,
    device: true,
    __DEV__: true,
    driver: true,
    $: true,
    $$: true,
  },

  settings: {
    'import-x/resolver': {
      typescript: {}, // this loads <rootdir>/tsconfig.json to eslint
    },
    'import-x/internal-regex': '^@metamask/perps-controller',
  },

  rules: {
    // Set to error once all warnings reported by React Compiler are resolved
    'react-compiler/react-compiler': 'warn',
    'no-catch-shadow': 'off',
    'no-console': ['error', { allow: ['warn', 'error'] }],
    // Code fencing was removed: nothing strips fence-marker blocks any more, so
    // fenced code would ship in every build. Gate features at runtime instead.
    'no-warning-comments': [
      'error',
      {
        terms: ['BEGIN:ONLY_INCLUDE_IF', 'END:ONLY_INCLUDE_IF'],
        location: 'anywhere',
      },
    ],
    quotes: [
      'error',
      'single',
      {
        avoidEscape: true,
        allowTemplateLiterals: true,
      },
    ],
    'comma-dangle': 'off',
    curly: 'off',
    'no-shadow': 'off',
    'no-bitwise': 'off',
    'class-methods-use-this': 'off',
    'eol-last': 'warn',
    'import-x/no-named-as-default': 'off',
    'no-invalid-this': 'off',
    'no-new': 'off',
    'react/jsx-handler-names': 'off',
    'react/no-did-mount-set-state': 'off',
    'react/prefer-stateless-function': 'off',
    'require-atomic-updates': 'off',
    'array-callback-return': 'error',
    'arrow-body-style': 'error',
    'dot-notation': 'error',
    eqeqeq: 'error',
    'import-x/no-amd': 'error',
    'import-x/no-commonjs': 'error',
    'import-x/no-duplicates': 'error',
    'import-x/no-extraneous-dependencies': ['error', { packageDir: ['./'] }],
    'import-x/no-mutable-exports': 'error',
    'import-x/no-namespace': 'error',
    'import-x/no-nodejs-modules': 'error',
    'import-x/prefer-default-export': 'off',
    'no-alert': 'error',
    'no-constant-condition': [
      'error',
      {
        checkLoops: false,
      },
    ],
    'no-duplicate-imports': 'error',
    'no-empty-function': 'error',
    'no-else-return': 'error',
    'no-eval': 'error',
    'no-extend-native': 'error',
    'no-extra-bind': 'error',
    'no-global-assign': 'error',
    'no-implicit-globals': 'error',
    'no-implied-eval': 'error',
    'no-lonely-if': 'error',
    'no-loop-func': 'error',
    'no-new-func': 'error',
    'no-new-wrappers': 'error',
    'no-proto': 'error',
    'no-script-url': 'error',
    'no-self-compare': 'error',
    'no-throw-literal': 'error',
    'no-unmodified-loop-condition': 'error',
    'no-unneeded-ternary': [
      'error',
      {
        defaultAssignment: false,
      },
    ],
    'no-unsafe-negation': 'error',
    'no-unused-expressions': 'off',
    'no-use-before-define': ['error', 'nofunc'],
    'no-useless-call': 'error',
    'no-useless-computed-key': 'error',
    'no-useless-concat': 'error',
    'no-useless-constructor': 'error',
    'no-useless-rename': 'error',
    'no-var': 'error',
    'no-with': 'error',
    'object-shorthand': 'error',
    'operator-assignment': 'error',
    'prefer-arrow-callback': 'error',
    'prefer-const': 'error',
    'prefer-rest-params': 'error',
    'prefer-spread': 'error',
    'import-x/no-unresolved': 'error',
    'eslint-comments/no-unlimited-disable': 'off',
    'eslint-comments/no-unused-disable': 'off',
    'react-native/no-color-literals': 'error',
    'react-native/no-inline-styles': 'error',
    'react-native/no-unused-styles': 'off',
    'react-native/split-platform-components': 'error',
    'react/jsx-boolean-value': 'error',
    'react/jsx-key': 'warn',
    'react/jsx-no-bind': 'off',
    'react/jsx-pascal-case': 'error',
    'react/jsx-wrap-multilines': 'error',
    'react/no-danger': 'error',
    'react/no-did-update-set-state': 'error',
    'react/no-find-dom-node': 'error',
    'react/no-multi-comp': [
      'error',
      {
        ignoreStateless: true,
      },
    ],
    'react/no-render-return-value': 'error',
    'react/no-string-refs': 'error',
    'react/no-unused-prop-types': 'error',
    'react/prefer-es6-class': 'error',
    '@metamask/design-tokens/color-no-hex': 'off',
    radix: 'off',

    // Oxlint owns these. Existing hits are in oxlint-suppressions.json.
    'react-hooks/rules-of-hooks': 'off',
    'no-loss-of-precision': 'off',
  },

  ignorePatterns: [
    'app/util/termsOfUse/termsOfUseContent.ts',
    // ESLint's eslintrc default ignores `.*`. The plugin tests live under
    // .yarn/plugins, and the lint globs name that path on purpose.
    '!.yarn',
    '!.yarn/plugins',
    '!.yarn/plugins/**',
    '!.yarn/plugins/**/*.test.ts',
  ],
};
