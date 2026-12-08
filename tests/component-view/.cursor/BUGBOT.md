# Component view framework

Changes here affect every component view test. Apply the
[component view test review rules](../../../.cursor/bugbot/component-view.md).

Also check that a preset or renderer change keeps existing callers working: presets
still produce valid baseline state for the feature, renderers still apply overrides and
`deterministicFiat`, and `mocks.ts` stays limited to Engine and the native modules the
ESLint allowlist names (`react-native-device-info`, `expo-web-browser`,
`generateDeviceAnalyticsMetaData`, `react-native/Libraries/Animated/Easing`).
