import { Wallet } from '@metamask/wallet';
import { MOCK_ANY_NAMESPACE, Messenger } from '@metamask/messenger';
import { initializeWallet } from './initialization';
import { getKeyringControllerInstanceOptions } from './instance-options/keyring-controller';
import {
  getClientConfigApiServiceInstanceOptions,
  getRemoteFeatureFlagControllerInstanceOptions,
} from './instance-options/remote-feature-flag-controller';
import {
  getTransactionControllerInstanceOptions,
  setupTransactionControllerListeners,
} from './instance-options/transaction-controller';
import { getTransactionControllerInitMessenger } from './messengers/transaction-controller-messenger';
import {
  getAnalyticsControllerInstanceOptions,
  withMobileAnalyticsControllerState,
} from './instance-options/analytics-controller';
import { getAnalyticsControllerInitMessenger } from './messengers/analytics-controller-messenger';
import { setupAnalyticsControllerListeners } from './listeners/analytics-controller';
import { fetchInitialGeolocation } from './listeners/geolocation-controller';
import DomainProxyMap from '../../../lib/DomainProxyMap/DomainProxyMap';
import { unrestrictedMethods } from '../../Permissions/specifications';
import { getLedgerDmkMode, initializeLedgerDmkMode } from '../../Ledger/dmk';
import { FeatureFlagNames } from '../../../constants/featureFlags';

const mockWalletInit = jest.fn().mockResolvedValue([]);
const mockGeolocationController = { name: 'GeolocationController' };
const mockWalletGetInstance = jest.fn((name: string) =>
  name === 'GeolocationController' ? mockGeolocationController : undefined,
);
jest.mock('@metamask/wallet', () => ({
  Wallet: jest.fn().mockImplementation(() => ({
    init: mockWalletInit,
    getInstance: mockWalletGetInstance,
  })),
}));
jest.mock('./instance-options/analytics-controller', () => ({
  getAnalyticsControllerInstanceOptions: jest.fn(() => 'analytics-options'),
  withMobileAnalyticsControllerState: jest.fn(
    (state: Record<string, unknown>, analyticsId: string) => ({
      ...state,
      AnalyticsController: { analyticsId },
    }),
  ),
}));
jest.mock('./instance-options/geolocation-api-service', () => ({
  getGeolocationApiServiceInstanceOptions: jest.fn(
    () => 'geolocation-api-service-options',
  ),
}));
jest.mock('./messengers/analytics-controller-messenger', () => ({
  getAnalyticsControllerInitMessenger: jest.fn(
    () => 'analytics-init-messenger',
  ),
}));
jest.mock('./listeners/analytics-controller', () => ({
  setupAnalyticsControllerListeners: jest.fn(),
}));
jest.mock('./listeners/geolocation-controller', () => ({
  fetchInitialGeolocation: jest.fn(),
}));
jest.mock('./instance-options/approval-controller', () => ({
  getApprovalControllerInstanceOptions: jest.fn(() => 'approval-options'),
}));
jest.mock('./instance-options/keyring-controller', () => ({
  getKeyringControllerInstanceOptions: jest.fn(() => 'keyring-options'),
}));
jest.mock('./instance-options/remote-feature-flag-controller', () => ({
  getClientConfigApiServiceInstanceOptions: jest.fn(
    () => 'client-config-api-service-options',
  ),
  getRemoteFeatureFlagControllerInstanceOptions: jest.fn(() => 'rffc-options'),
}));
jest.mock('./instance-options/connectivity-controller', () => ({
  getConnectivityControllerInstanceOptions: jest.fn(
    () => 'connectivity-options',
  ),
}));
jest.mock('./instance-options/gas-fee-controller', () => ({
  getGasFeeControllerInstanceOptions: jest.fn(() => 'gas-fee-options'),
}));
jest.mock('./instance-options/seedless-onboarding-controller', () => ({
  getSeedlessOnboardingControllerInstanceOptions: jest.fn(
    () => 'seedless-options',
  ),
}));
jest.mock('./instance-options/signature-controller', () => ({
  getSignatureControllerInstanceOptions: jest.fn(() => 'signature-options'),
}));
jest.mock('./messengers/signature-controller-messenger', () => ({
  getSignatureControllerInitMessenger: jest.fn(
    () => 'signature-init-messenger',
  ),
}));
jest.mock('./instance-options/storage-service', () => ({
  getStorageServiceInstanceOptions: jest.fn(() => 'storage-options'),
}));
jest.mock('./instance-options/subscription-service', () => ({
  getSubscriptionServiceInstanceOptions: jest.fn(
    () => 'subscription-service-options',
  ),
}));
jest.mock('./instance-options/shield-api-service', () => ({
  getShieldApiServiceInstanceOptions: jest.fn(
    () => 'shield-api-service-options',
  ),
}));
jest.mock('./instance-options/claims-service', () => ({
  getClaimsServiceInstanceOptions: jest.fn(() => 'claims-service-options'),
}));
jest.mock('./instance-options/config-registry-api-service', () => ({
  getConfigRegistryApiServiceInstanceOptions: jest.fn(
    () => 'config-registry-api-service-options',
  ),
}));
jest.mock('./instance-options/network-controller', () => ({
  getNetworkControllerInstanceOptions: jest.fn(() => 'network-options'),
}));
jest.mock('./instance-options/transaction-controller', () => ({
  getTransactionControllerInstanceOptions: jest.fn(() => 'transaction-options'),
  setupTransactionControllerListeners: jest.fn(),
}));
jest.mock('./messengers/transaction-controller-messenger', () => ({
  getTransactionControllerInitMessenger: jest.fn(() => 'tx-init-messenger'),
}));

describe('initializeWallet', () => {
  const messenger = new Messenger({ namespace: MOCK_ANY_NAMESPACE });
  const state = { KeyringController: { vault: 'encrypted-vault-blob' } };
  const analyticsId = 'mmkv-analytics-id';
  const expectedState = {
    ...state,
    AnalyticsController: { analyticsId },
  };
  beforeEach(() => {
    jest.clearAllMocks();
    initializeLedgerDmkMode({});
  });

  it('constructs a Wallet, wiring each builder output to its instanceOptions slot', () => {
    initializeWallet({ messenger, state, analyticsId });

    expect(Wallet).toHaveBeenCalledWith({
      messenger,
      state: expectedState,
      instanceOptions: {
        analyticsController: 'analytics-options',
        approvalController: 'approval-options',
        keyringController: 'keyring-options',
        remoteFeatureFlagController: 'rffc-options',
        connectivityController: 'connectivity-options',
        gasFeeController: 'gas-fee-options',
        geolocationApiService: 'geolocation-api-service-options',
        seedlessOnboardingController: 'seedless-options',
        signatureController: 'signature-options',
        storageService: 'storage-options',
        subscriptionService: 'subscription-service-options',
        shieldApiService: 'shield-api-service-options',
        claimsService: 'claims-service-options',
        clientConfigApiService: 'client-config-api-service-options',
        configRegistryApiService: 'config-registry-api-service-options',
        networkController: 'network-options',
        permissionController: {
          caveatSpecifications: expect.any(Object),
          permissionSpecifications: expect.any(Object),
          unrestrictedMethods,
          isNonEvmScopeSupported: expect.any(Function),
          getNonEvmAccountAddresses: expect.any(Function),
        },
        selectedNetworkController: {
          domainProxyMap: new DomainProxyMap(),
        },
        transactionController: 'transaction-options',
      },
    });
  });

  it('threads the messenger and state through to the builders that need them', () => {
    initializeWallet({ messenger, state, analyticsId });

    expect(getKeyringControllerInstanceOptions).toHaveBeenCalledWith(
      messenger,
      false,
    );
    expect(getClientConfigApiServiceInstanceOptions).toHaveBeenCalledWith();
    expect(getRemoteFeatureFlagControllerInstanceOptions).toHaveBeenCalledWith({
      messenger,
      state: expectedState,
    });
  });

  it('normalizes the persisted AnalyticsController state and options with the MMKV analytics ID', () => {
    initializeWallet({ messenger, state, analyticsId });

    expect(withMobileAnalyticsControllerState).toHaveBeenCalledWith(
      state,
      analyticsId,
    );
    expect(getAnalyticsControllerInstanceOptions).toHaveBeenCalledWith(
      analyticsId,
    );
  });

  it('sets up the AnalyticsController listeners with its init messenger', () => {
    initializeWallet({ messenger, state, analyticsId });

    expect(getAnalyticsControllerInitMessenger).toHaveBeenCalledWith(messenger);
    expect(setupAnalyticsControllerListeners).toHaveBeenCalledWith(
      'analytics-init-messenger',
    );
  });

  it('eagerly fetches geolocation from the wallet-owned GeolocationController', () => {
    initializeWallet({ messenger, state, analyticsId });

    expect(mockWalletGetInstance).toHaveBeenCalledWith('GeolocationController');
    expect(fetchInitialGeolocation).toHaveBeenCalledWith(
      mockGeolocationController,
    );
  });

  it('builds the TransactionController options and listeners with the init messenger', () => {
    initializeWallet({ messenger, state, analyticsId });

    expect(getTransactionControllerInitMessenger).toHaveBeenCalledWith(
      messenger,
    );
    expect(getTransactionControllerInstanceOptions).toHaveBeenCalledWith({
      initMessenger: 'tx-init-messenger',
    });
    expect(setupTransactionControllerListeners).toHaveBeenCalledWith({
      messenger: 'tx-init-messenger',
    });
  });

  it('sets up TransactionController listeners before constructing the Wallet, so the TransactionController can emit events to the wallet messenger during initialization', () => {
    initializeWallet({ messenger, state, analyticsId });

    const setupListenersCallOrder = jest.mocked(
      setupTransactionControllerListeners,
    ).mock.invocationCallOrder[0];
    const walletConstructorCallOrder =
      jest.mocked(Wallet).mock.invocationCallOrder[0];

    expect(setupListenersCallOrder).toBeLessThan(walletConstructorCallOrder);
  });

  it('seeds the process-lifetime Ledger transport mode from the persisted ledgerDmk flag and threads it to the keyring builders', () => {
    const stateWithDmkEnabled = {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: { [FeatureFlagNames.ledgerDmk]: true },
      },
    };

    initializeWallet({ messenger, state: stateWithDmkEnabled, analyticsId });

    expect(getKeyringControllerInstanceOptions).toHaveBeenCalledWith(
      messenger,
      true,
    );
    // Adapter creation reads this same value.
    expect(getLedgerDmkMode()).toBe(true);
  });

  it('lets localOverrides win over remoteFeatureFlags when seeding the Ledger transport mode', () => {
    const stateWithConflictingFlags = {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: { [FeatureFlagNames.ledgerDmk]: true },
        localOverrides: { [FeatureFlagNames.ledgerDmk]: false },
      },
    };

    initializeWallet({
      messenger,
      state: stateWithConflictingFlags,
      analyticsId,
    });

    expect(getLedgerDmkMode()).toBe(false);
    expect(getKeyringControllerInstanceOptions).toHaveBeenCalledWith(
      messenger,
      false,
    );
  });

  it('re-seeds the Ledger transport mode from fresh persisted state on a subsequent Engine initialization', () => {
    const stateWithDmkEnabled = {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: { [FeatureFlagNames.ledgerDmk]: true },
      },
    };
    const stateWithDmkDisabled = {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: { [FeatureFlagNames.ledgerDmk]: false },
      },
    };

    initializeWallet({ messenger, state: stateWithDmkEnabled, analyticsId });
    expect(getLedgerDmkMode()).toBe(true);

    initializeWallet({ messenger, state: stateWithDmkDisabled, analyticsId });
    expect(getLedgerDmkMode()).toBe(false);
  });
});
