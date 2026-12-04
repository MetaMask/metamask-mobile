import { expectSaga } from 'redux-saga-test-plan';
import { select } from 'redux-saga/effects';
import { AccountGroupId, AccountGroupType } from '@metamask/account-api';
import { InternalAccount } from '@metamask/keyring-internal-api';
import Engine from '../../core/Engine';
import Logger from '../../util/Logger';
import {
  bulkLinkStarted,
  bulkLinkAccountResult,
  bulkLinkCompleted,
  bulkLinkCancelled,
  BULK_LINK_START,
  BULK_LINK_CANCEL,
  BulkLinkState,
} from '../../reducers/rewards';
import { selectBulkLinkState } from '../../reducers/rewards/selectors';
import {
  startBulkLink,
  cancelBulkLink,
  watchBulkLink,
  rewardsBulkLinkSaga,
  BULK_LINK_UI_YIELD_TIMEOUT_MS,
} from './rewardsBulkLinkAccountGroups';
import { selectAccountGroups } from '../../selectors/multichainAccounts/accountTreeController';
import { selectInternalAccountsByGroupId } from '../../selectors/multichainAccounts/accounts';
import { AccountGroupObject } from '@metamask/account-tree-controller';
import { OptInStatusDto } from '../../core/Engine/controllers/rewards-controller/types';

// Mock dependencies
jest.mock('../../core/Engine', () => ({
  controllerMessenger: {
    call: jest.fn(),
  },
}));

jest.mock('../../util/Logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

interface IdleCallbackHost {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

const idleHost = globalThis as IdleCallbackHost;
const originalRequestIdleCallback = idleHost.requestIdleCallback;
const originalCancelIdleCallback = idleHost.cancelIdleCallback;

// Mock selectors
jest.mock('../../selectors/multichainAccounts/accountTreeController', () => ({
  selectAccountGroups: jest.fn(),
}));

jest.mock('../../selectors/multichainAccounts/accounts', () => ({
  selectInternalAccountsByGroupId: jest.fn(),
}));

jest.mock('../../reducers/rewards/selectors', () => ({
  selectBulkLinkState: jest.fn(),
}));

const MOCK_SUBSCRIPTION_ID = 'test-subscription-id-123';

const DEFAULT_BULK_LINK_STATE: BulkLinkState = {
  isRunning: false,
  totalAccounts: 0,
  linkedAccounts: 0,
  failedAccounts: 0,
  wasInterrupted: false,
  initialSubscriptionId: null,
};

describe('rewardsBulkLinkAccountGroups', () => {
  const mockControllerMessenger = Engine.controllerMessenger as jest.Mocked<
    typeof Engine.controllerMessenger
  >;
  const mockLogger = Logger as jest.Mocked<typeof Logger>;
  const mockSelectAccountGroups = selectAccountGroups as jest.MockedFunction<
    typeof selectAccountGroups
  >;
  const mockSelectInternalAccountsByGroupId =
    selectInternalAccountsByGroupId as jest.MockedFunction<
      typeof selectInternalAccountsByGroupId
    >;
  const mockSelectBulkLinkState = selectBulkLinkState as jest.MockedFunction<
    typeof selectBulkLinkState
  >;
  const mockRequestIdleCallback = jest.fn(
    (callback: () => void, _options?: { timeout?: number }) => {
      callback();
      return 1;
    },
  );
  const mockCancelIdleCallback = jest.fn();

  // Test data
  const mockAccount1: InternalAccount = {
    address: '0x1111111111111111111111111111111111111111',
    type: 'eip155:eoa',
    id: 'account-1',
    scopes: ['eip155:1'],
    options: {},
    methods: ['personal_sign'],
    metadata: {
      name: 'Account 1',
      keyring: { type: 'HD Key Tree' },
      importTime: Date.now(),
    },
  };

  const mockAccount2: InternalAccount = {
    address: '0x2222222222222222222222222222222222222222',
    type: 'eip155:eoa',
    id: 'account-2',
    scopes: ['eip155:1'],
    options: {},
    methods: ['personal_sign'],
    metadata: {
      name: 'Account 2',
      keyring: { type: 'HD Key Tree' },
      importTime: Date.now(),
    },
  };

  const mockAccount3: InternalAccount = {
    address: '0x3333333333333333333333333333333333333333',
    type: 'eip155:eoa',
    id: 'account-3',
    scopes: ['eip155:1'],
    options: {},
    methods: ['personal_sign'],
    metadata: {
      name: 'Account 3',
      keyring: { type: 'HD Key Tree' },
      importTime: Date.now(),
    },
  };

  const mockAccountGroup1: AccountGroupObject = {
    id: 'entropy:group-1/1' as AccountGroupId,
    type: AccountGroupType.SingleAccount,
    accounts: ['account-1'] as [string],
    metadata: {
      name: 'Group 1',
      pinned: false,
      hidden: false,
      lastSelected: 0,
    },
  };

  const mockAccountGroup2: AccountGroupObject = {
    id: 'entropy:group-2/1' as AccountGroupId,
    type: AccountGroupType.SingleAccount,
    accounts: ['account-2'] as [string],
    metadata: {
      name: 'Group 2',
      pinned: false,
      hidden: false,
      lastSelected: 0,
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockLogger.log.mockClear();
    mockLogger.error.mockClear();
    mockControllerMessenger.call.mockClear();
    mockSelectBulkLinkState.mockReturnValue(DEFAULT_BULK_LINK_STATE);
    mockRequestIdleCallback.mockImplementation((callback: () => void) => {
      callback();
      return 1;
    });
    idleHost.requestIdleCallback = (callback, options) =>
      mockRequestIdleCallback(callback, options);
    idleHost.cancelIdleCallback = (handle) => {
      mockCancelIdleCallback(handle);
    };
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  afterAll(() => {
    idleHost.requestIdleCallback = originalRequestIdleCallback;
    idleHost.cancelIdleCallback = originalCancelIdleCallback;
  });

  describe('Action Creators', () => {
    it('startBulkLink should return correct action', () => {
      const action = startBulkLink();
      expect(action).toEqual({ type: BULK_LINK_START });
    });

    it('cancelBulkLink should return correct action', () => {
      const action = cancelBulkLink();
      expect(action).toEqual({ type: BULK_LINK_CANCEL });
    });
  });

  describe('watchBulkLink', () => {
    it('listens for BULK_LINK_START and processes bulk link', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1]);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false], // Account not opted in
            sids: [null],
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true; // Link succeeds
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 1,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();
    });

    it('handles cancellation when BULK_LINK_CANCEL is dispatched', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1, mockAccount2]);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false, false], // Both accounts not opted in
            sids: [null, null],
          };
          return optInStatus;
        }
        return null;
      });

      // Act & Assert - Cancel should be dispatched before linking starts
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .dispatch({ type: BULK_LINK_CANCEL })
        .put(
          bulkLinkStarted({
            totalAccounts: 2,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkCancelled())
        .silentRun();
    });
  });

  describe('bulkLinkWorker', () => {
    it('returns early when no account groups exist', async () => {
      // Arrange
      mockSelectAccountGroups.mockReturnValue([]);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        jest.fn().mockReturnValue([]),
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), []],
          [
            select(selectInternalAccountsByGroupId),
            jest.fn().mockReturnValue([]),
          ],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .not.put(
          bulkLinkStarted({
            totalAccounts: expect.any(Number),
            subscriptionId: expect.any(String),
          }),
        )
        .silentRun();

      expect(mockLogger.log).toHaveBeenCalledWith(
        'Bulk link: No account groups to process',
      );
    });

    it('returns early when all accounts are already opted in', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1]);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [true], // Account already opted in
            sids: ['subscription-id'],
          };
          return optInStatus;
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 0,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkCompleted())
        .silentRun();

      expect(mockLogger.log).toHaveBeenCalledWith(
        'Bulk link: No accounts need linking (all already opted in)',
      );
    });

    it('links a single account', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1]);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false], // Account not opted in
            sids: [null],
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true; // Link succeeds
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 1,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();

      expect(mockControllerMessenger.call).toHaveBeenCalledWith(
        'RewardsController:linkAccountToSubscriptionCandidate',
        mockAccount1,
        true, // Should invalidate on last account
      );
    });

    it('links multiple accounts', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [
        mockAccountGroup1,
        mockAccountGroup2,
      ];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockImplementation((groupId: AccountGroupId) => {
          if (groupId === 'entropy:group-1/1') {
            return [mockAccount1];
          }
          if (groupId === 'entropy:group-2/1') {
            return [mockAccount2];
          }
          return [];
        });

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false, false], // Both accounts not opted in
            sids: [null, null],
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true; // Link succeeds
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 2,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();
    });

    it('handles account linking failures', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1, mockAccount2]);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      let linkCallCount = 0;
      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false, false], // Both accounts not opted in
            sids: [null, null],
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          linkCallCount++;
          // First account fails, second succeeds
          return linkCallCount !== 1;
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 2,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();
    });

    it('continues processing when accounts fail to link', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      // Create 10 accounts to test failure handling
      const accounts = Array.from({ length: 10 }, (_, i) => ({
        ...mockAccount1,
        address: `0x${String(i).padStart(40, '0')}`,
        id: `account-${i}`,
      }));

      const mockGetAccountsByGroupId = jest.fn().mockReturnValue(accounts);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: new Array(10).fill(false), // All accounts not opted in
            sids: new Array(10).fill(null),
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          // All accounts fail
          return false;
        }
        return null;
      });

      // Act & Assert - Saga continues processing all accounts even when they fail
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 10,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        // All 10 accounts are processed (all failing)
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkAccountResult({ success: false }))
        .put(bulkLinkCompleted())
        .silentRun();
    });

    it('filters out unsupported accounts', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1, mockAccount2]);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      let isOptInSupportedCallCount = 0;
      // Mock isOptInSupported - first account supported, second not supported
      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          isOptInSupportedCallCount++;
          return isOptInSupportedCallCount === 1; // Only first account supported
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false], // Only one account (the supported one) not opted in
            sids: [null],
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true;
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 1,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        ) // Only 1 account to link
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();
    });

    it('handles errors in bulkLinkWorker gracefully', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1]);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      // Mock getOptInStatus to throw an error (this happens in the saga generator)
      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          throw new Error('Test error in getOptInStatus');
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(bulkLinkCompleted()) // Should still complete even on error
        .silentRun();

      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('invalidates cache on last account and every CACHE_INVALIDATION_INTERVAL accounts', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      // Create 3 accounts to test cache invalidation
      const accounts = [mockAccount1, mockAccount2, mockAccount3];
      const mockGetAccountsByGroupId = jest.fn().mockReturnValue(accounts);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false, false, false], // All accounts not opted in
            sids: [null, null, null],
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true;
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 3,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();

      // Verify cache invalidation calls
      expect(mockControllerMessenger.call).toHaveBeenCalledWith(
        'RewardsController:linkAccountToSubscriptionCandidate',
        mockAccount1,
        false, // Not last account, not at interval
      );
      expect(mockControllerMessenger.call).toHaveBeenCalledWith(
        'RewardsController:linkAccountToSubscriptionCandidate',
        mockAccount2,
        false, // Not last account, not at interval
      );
      expect(mockControllerMessenger.call).toHaveBeenCalledWith(
        'RewardsController:linkAccountToSubscriptionCandidate',
        mockAccount3,
        true, // Last account, should invalidate
      );
    });

    it('yields to UI thread every UI_YIELD_INTERVAL accounts', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      // Create 3 accounts to test UI yielding
      const accounts = [mockAccount1, mockAccount2, mockAccount3];
      const mockGetAccountsByGroupId = jest.fn().mockReturnValue(accounts);

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false, false, false], // All accounts not opted in
            sids: [null, null, null],
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true;
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 3,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();

      expect(mockRequestIdleCallback).toHaveBeenCalledTimes(2);
      expect(mockRequestIdleCallback).toHaveBeenCalledWith(
        expect.any(Function),
        {
          timeout: BULK_LINK_UI_YIELD_TIMEOUT_MS,
        },
      );
    });

    it('stops before the next account when cancelled during the yield', async () => {
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1, mockAccount2]);
      let pendingIdle: (() => void) | undefined;
      mockRequestIdleCallback.mockImplementation((callback: () => void) => {
        pendingIdle = callback;
        return 11;
      });

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );
      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          return {
            ois: [false, false],
            sids: [null, null],
          } as OptInStatusDto;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true;
        }
        return null;
      });

      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .dispatch({ type: BULK_LINK_CANCEL })
        .put(
          bulkLinkStarted({
            totalAccounts: 2,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        )
        .put(bulkLinkCancelled())
        .silentRun();

      pendingIdle?.();

      expect(mockCancelIdleCallback).toHaveBeenCalledWith(11);
      expect(mockControllerMessenger.call).not.toHaveBeenCalledWith(
        'RewardsController:linkAccountToSubscriptionCandidate',
        expect.anything(),
        expect.anything(),
      );
    });

    async function flushSagaTurns(): Promise<void> {
      for (let turn = 0; turn < 30; turn += 1) {
        await Promise.resolve();
      }
    }

    function linkedAccountCalls() {
      return mockControllerMessenger.call.mock.calls.filter(
        (args) =>
          args[0] === 'RewardsController:linkAccountToSubscriptionCandidate',
      );
    }

    function arrangeSingleAccountLink() {
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1]);
      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );
      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          return {
            ois: [false],
            sids: [null],
          } as OptInStatusDto;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true;
        }
        return null;
      });
      return { mockAccountGroups, mockGetAccountsByGroupId };
    }

    it('links after the explicit bound when the idle callback is withheld', async () => {
      jest.useFakeTimers();
      mockRequestIdleCallback.mockImplementation(() => 11);
      const { mockAccountGroups, mockGetAccountsByGroupId } =
        arrangeSingleAccountLink();

      try {
        const done = expectSaga(watchBulkLink)
          .provide([
            [select(selectAccountGroups), mockAccountGroups],
            [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
            [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
          ])
          .dispatch({ type: BULK_LINK_START })
          .put(
            bulkLinkStarted({
              totalAccounts: 1,
              subscriptionId: MOCK_SUBSCRIPTION_ID,
            }),
          )
          .put(bulkLinkAccountResult({ success: true }))
          .put(bulkLinkCompleted())
          .silentRun(1_000);

        await flushSagaTurns();
        expect(linkedAccountCalls()).toHaveLength(0);
        expect(mockRequestIdleCallback).toHaveBeenCalledWith(
          expect.any(Function),
          { timeout: BULK_LINK_UI_YIELD_TIMEOUT_MS },
        );

        await jest.advanceTimersByTimeAsync(BULK_LINK_UI_YIELD_TIMEOUT_MS - 1);
        expect(linkedAccountCalls()).toHaveLength(0);

        await jest.advanceTimersByTimeAsync(1_000);
        await done;

        expect(mockControllerMessenger.call).toHaveBeenCalledWith(
          'RewardsController:linkAccountToSubscriptionCandidate',
          mockAccount1,
          true,
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('cancels the explicit bound before it resumes linking', async () => {
      jest.useFakeTimers();
      mockRequestIdleCallback.mockImplementation(() => 21);
      const { mockAccountGroups, mockGetAccountsByGroupId } =
        arrangeSingleAccountLink();

      try {
        const expectation = expectSaga(watchBulkLink)
          .provide([
            [select(selectAccountGroups), mockAccountGroups],
            [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
            [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
          ])
          .dispatch({ type: BULK_LINK_START })
          .put(
            bulkLinkStarted({
              totalAccounts: 1,
              subscriptionId: MOCK_SUBSCRIPTION_ID,
            }),
          )
          .put(bulkLinkCancelled());
        const done = expectation.silentRun(1_000);

        await flushSagaTurns();
        await jest.advanceTimersByTimeAsync(BULK_LINK_UI_YIELD_TIMEOUT_MS - 1);
        expect(linkedAccountCalls()).toHaveLength(0);

        expectation.dispatch({ type: BULK_LINK_CANCEL });
        await flushSagaTurns();
        await jest.advanceTimersByTimeAsync(1_000);
        await done;

        expect(mockCancelIdleCallback).toHaveBeenCalledWith(21);
        expect(linkedAccountCalls()).toHaveLength(0);
      } finally {
        jest.useRealTimers();
      }
    });

    it('links accounts after a macrotask when idle callbacks are absent', async () => {
      delete idleHost.requestIdleCallback;
      delete idleHost.cancelIdleCallback;
      const mockAccountGroups: AccountGroupObject[] = [mockAccountGroup1];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockReturnValue([mockAccount1]);
      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );
      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          return {
            ois: [false],
            sids: [null],
          } as OptInStatusDto;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true;
        }
        return null;
      });

      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();

      expect(mockControllerMessenger.call).toHaveBeenCalledWith(
        'RewardsController:linkAccountToSubscriptionCandidate',
        mockAccount1,
        true,
      );
    });

    it('filters out groups with no accounts', async () => {
      // Arrange
      const mockAccountGroups: AccountGroupObject[] = [
        mockAccountGroup1,
        mockAccountGroup2,
      ];
      const mockGetAccountsByGroupId = jest
        .fn()
        .mockImplementation((groupId: AccountGroupId) => {
          if (groupId === 'entropy:group-1/1') {
            return [mockAccount1]; // Has accounts
          }
          if (groupId === 'entropy:group-2/1') {
            return []; // No accounts
          }
          return [];
        });

      mockSelectAccountGroups.mockReturnValue(mockAccountGroups);
      mockSelectInternalAccountsByGroupId.mockReturnValue(
        mockGetAccountsByGroupId,
      );

      mockControllerMessenger.call.mockImplementation((...args: unknown[]) => {
        const method = args[0] as string;
        if (method === 'RewardsController:getCandidateSubscriptionId') {
          return MOCK_SUBSCRIPTION_ID;
        }
        if (method === 'RewardsController:isOptInSupported') {
          return true;
        }
        if (method === 'RewardsController:getOptInStatus') {
          const optInStatus: OptInStatusDto = {
            ois: [false], // Only one account (from group-1)
            sids: [null],
          };
          return optInStatus;
        }
        if (method === 'RewardsController:linkAccountToSubscriptionCandidate') {
          return true;
        }
        return null;
      });

      // Act & Assert
      await expectSaga(watchBulkLink)
        .provide([
          [select(selectAccountGroups), mockAccountGroups],
          [select(selectInternalAccountsByGroupId), mockGetAccountsByGroupId],
          [select(selectBulkLinkState), DEFAULT_BULK_LINK_STATE],
        ])
        .dispatch({ type: BULK_LINK_START })
        .put(
          bulkLinkStarted({
            totalAccounts: 1,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          }),
        ) // Only 1 account from group-1
        .put(bulkLinkAccountResult({ success: true }))
        .put(bulkLinkCompleted())
        .silentRun();
    });
  });

  describe('rewardsBulkLinkSaga', () => {
    it('should fork watchBulkLink', async () => {
      // This is a simple test to verify the root saga structure
      // The actual forking behavior is tested through watchBulkLink tests
      const generator = rewardsBulkLinkSaga();
      const result = generator.next();
      expect(result.value).toBeDefined();
    });
  });
});
