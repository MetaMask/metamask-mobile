jest.mock('../../../store', () => ({
  store: {
    getState: jest.fn(),
  },
}));

jest.mock('../../Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AccountsController: {
        listAccounts: jest.fn().mockReturnValue([]),
      },
    },
  },
}));

jest.mock('../../Permissions', () => ({
  addPermittedAccounts: jest.fn(),
}));

jest.mock('../../SDKConnect/utils/DevLogger', () => ({
  log: jest.fn(),
}));

import { FeatureFlagNames } from '../../../constants/featureFlags';
import { store } from '../../../store';
import {
  getAdapter,
  getAllAdapters,
  getAllRegisteredNamespaces,
  getDisabledAdapterNamespaces,
  isAdapterRegistered,
} from './registry';
import { solanaAdapter } from './solana';
import { tronAdapter } from './tron';

describe('multichain/registry', () => {
  beforeEach(() => {
    (store.getState as jest.Mock).mockReturnValue({});
  });

  it('registers the tron adapter under the tron CAIP-2 namespace', () => {
    expect(getAdapter('tron')).toBe(tronAdapter);
  });

  it('returns undefined for namespaces that have no registered adapter', () => {
    expect(getAdapter('eip155')).toBeUndefined();
    expect(getAdapter('cosmos')).toBeUndefined();
  });

  it('exposes the tron namespace via getAllRegisteredNamespaces', () => {
    expect(getAllRegisteredNamespaces()).toContain('tron');
  });

  it('exposes the tron adapter via getAllAdapters', () => {
    const adapters = getAllAdapters();

    expect(adapters).toContain(tronAdapter);
  });

  it('keeps the solana adapter gated off by default when the feature flag is unset', () => {
    expect(getAdapter('solana')).toBeUndefined();
    expect(getAllRegisteredNamespaces()).not.toContain('solana');
    expect(getAllAdapters()).not.toContain(solanaAdapter);
  });

  it('exposes the solana adapter at runtime when the walletConnectSolanaEnabled feature flag is enabled', () => {
    (store.getState as jest.Mock).mockReturnValue({
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.walletConnectSolanaEnabled]: true,
            },
          },
        },
      },
    });

    expect(getAdapter('solana')).toBe(solanaAdapter);
    expect(getAllRegisteredNamespaces()).toContain('solana');
    expect(getAllAdapters()).toContain(solanaAdapter);
    expect(getDisabledAdapterNamespaces()).not.toContain('solana');
  });

  it('reports the solana adapter as registered but disabled while the flag is off', () => {
    expect(isAdapterRegistered('solana')).toBe(true);
    expect(isAdapterRegistered('cosmos')).toBe(false);
    expect(getDisabledAdapterNamespaces()).toStrictEqual(['solana']);
  });
});
