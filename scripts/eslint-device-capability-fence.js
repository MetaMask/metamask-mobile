// Device capability fence: RAM reads belong to `app/util/deviceCapability`.
// app/util/deviceCapability is the canonical owner of hardware tiers and
// platform RAM thresholds, so production code must use `getHardwareTier()`
// instead of reading `react-native-device-info` memory directly.
//
// A syntax selector (not an import ban) catches aliased imports, namespace
// access, destructured CommonJS requires, and computed member access alike.
// ESLint replaces `no-restricted-syntax` per override, so every later override
// that matches production app source and re-declares that rule must include
// `deviceCapabilityMemoryReadRule` (today: the confirmations network-selector
// override).
//
// Allowlist: test files never ship and mock the native module to drive
// hardware-tier fixtures; `app/__mocks__` is the package's Jest manual mock;
// `app/util/deviceCapability` is the canonical owner itself.
const DEVICE_CAPABILITY_DIR = 'app/util/deviceCapability';

const deviceCapabilityMemoryReadRule = {
  selector:
    "Identifier[name=/^getTotalMemory(Sync)?$/], MemberExpression[computed=true][property.type='Literal'][property.value=/^getTotalMemory(Sync)?$/]",
  message:
    'Read device RAM through getHardwareTier() from app/util/deviceCapability instead of react-native-device-info.',
};

const allowlisted = [
  `${DEVICE_CAPABILITY_DIR}/**`,
  'app/**/*.test.{js,ts,tsx,jsx}',
  'app/**/*.spec.{js,ts,tsx,jsx}',
  'app/__mocks__/**',
];

const deviceCapabilityFenceOverrides = [
  {
    files: ['app/**/*.{ts,tsx}'],
    excludedFiles: allowlisted,
    rules: {
      // Re-declare the base bans because this override replaces the rule.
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
        deviceCapabilityMemoryReadRule,
      ],
    },
  },
  {
    files: ['app/**/*.{js,jsx}'],
    excludedFiles: allowlisted,
    rules: {
      'no-restricted-syntax': ['error', deviceCapabilityMemoryReadRule],
    },
  },
];

module.exports = {
  deviceCapabilityFenceOverrides,
  deviceCapabilityMemoryReadRule,
};
