/* eslint-disable import-x/no-nodejs-modules */
import fs from 'fs';
import path from 'path';
import { defaultOptions } from './anvil-manager.ts';

jest.mock('../framework/logger.ts', () => ({
  createLogger: () => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }),
}));

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const ANVIL_STATE_FILES = [
  'tests/seeder/network-states/7702/withDelegatorContracts.json',
  'tests/smoke-appium/confirmations/transactions/7702/withDelegatorContracts.json',
  'tests/smoke-appium/swap/withTokens.json',
];

// Fields the pinned Anvil requires when parsing a `--load-state` file.
const REQUIRED_STATE_FIELDS = [
  'block',
  'accounts',
  'best_block_number',
  'blocks',
  'transactions',
];

describe('AnvilManager defaults', () => {
  it('runs the local node on the Amsterdam hardfork by default', () => {
    expect(defaultOptions.hardfork).toBe('amsterdam');
  });
});

describe('Anvil load-state files', () => {
  it.each(ANVIL_STATE_FILES)(
    '%s contains every field required by the pinned Anvil',
    (relativePath) => {
      const state = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8'),
      );

      expect(Object.keys(state)).toEqual(
        expect.arrayContaining(REQUIRED_STATE_FIELDS),
      );
    },
  );
});
