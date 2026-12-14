import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { getConfigForEnvironment } = require('../../../../scripts/update-expo-channel.js');

test('disables Expo updates for e2e environment', () => {
  const config = getConfigForEnvironment('e2e', {
    EXPO_PROJECT_ID: 'real-project-id',
  });

  assert.equal(config.updatesEnabled, false);
  assert.equal(config.updateUrl, '');
  assert.equal(config.checkAutomatically, 'NEVER');
});

test('disables Expo updates when IS_PERFORMANCE_TEST is true even on rc/exp', () => {
  for (const envName of ['rc', 'exp']) {
    const config = getConfigForEnvironment(envName, {
      IS_PERFORMANCE_TEST: 'true',
      EXPO_PROJECT_ID: 'real-project-id',
    });

    assert.equal(config.updatesEnabled, false);
    assert.equal(config.updateUrl, '');
  }
});

test('disables Expo updates on non-production builds when EXPO_PROJECT_ID is empty', () => {
  const config = getConfigForEnvironment('exp', { EXPO_PROJECT_ID: '' });

  assert.equal(config.updatesEnabled, false);
  assert.equal(config.updateUrl, '');
});

test('keeps Expo updates enabled on production and rc/exp when EXPO_PROJECT_ID is set', () => {
  const prod = getConfigForEnvironment('production', {
    EXPO_PROJECT_ID: 'real-project-id',
  });
  const rc = getConfigForEnvironment('rc', {
    EXPO_PROJECT_ID: 'real-project-id',
  });

  assert.equal(prod.updatesEnabled, true);
  assert.equal(rc.updatesEnabled, true);
});
