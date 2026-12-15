import type { TransactionMeta } from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import type { RootState } from '../../../../../reducers';
import Logger from '../../../../../util/Logger';
import type { PredictAmount, PredictVenueId } from '../../types';
import {
  createEngineDepositDeps,
  createEngineDepositFunding,
  DEFAULT_DEPOSIT_ADDRESS_POLL,
  findDepositNetworkClientId,
  logDepositError,
  readDepositTransactions,
  readDepositWalletAddresses,
} from './depositEngine';
import {
  DEPOSIT_TEST_AUDIENCE,
  DEPOSIT_TEST_KEY,
  depositTestFeatureFlags,
} from './depositSignature.testUtils';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: { state: {} },
    NetworkController: { findNetworkClientIdByChainId: jest.fn() },
  },
  controllerMessenger: { call: jest.fn() },
}));
jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));
jest.mock('../../../../../selectors/accountsController', () => ({
  selectInternalAccounts: (): { address: string }[] => [
    { address: '0x1111111111111111111111111111111111111111' },
    { address: '0x2222222222222222222222222222222222222222' },
  ],
}));

const VENUE = 'kalshi' as PredictVenueId;
const TEST_STATE = {
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        cacheTimestamp: 1,
        remoteFeatureFlags: depositTestFeatureFlags,
      },
    },
  },
} as unknown as RootState;

describe('depositEngine', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(Engine.context.TransactionController, {
      state: { transactions: [] },
    });
  });

  describe('createEngineDepositFunding', () => {
    it('signs prepareDeposit with user approval and routes every deposit method to PredictFundingService', async () => {
      const funding = createEngineDepositFunding(VENUE);
      const prepareParams = {
        amount: '25.50' as PredictAmount,
        clientOperationId: 'client-op-1',
      };
      const transferParams = {
        txHash: `0x${'ab'.repeat(32)}` as const,
        chainId: 8453,
      };

      await funding.prepareDeposit(prepareParams);
      await funding.getDeposit('op-1');
      await funding.listOpenDeposits();
      await funding.reportDepositTransfer('op-1', transferParams);
      await funding.cancelDeposit('op-1');

      expect(Engine.controllerMessenger.call).toHaveBeenNthCalledWith(
        1,
        'PredictFundingService:prepareDeposit',
        VENUE,
        prepareParams,
        { kind: 'user-approved' },
      );
      expect(Engine.controllerMessenger.call).toHaveBeenNthCalledWith(
        2,
        'PredictFundingService:getDeposit',
        VENUE,
        'op-1',
      );
      expect(Engine.controllerMessenger.call).toHaveBeenNthCalledWith(
        3,
        'PredictFundingService:listOpenDeposits',
        VENUE,
      );
      expect(Engine.controllerMessenger.call).toHaveBeenNthCalledWith(
        4,
        'PredictFundingService:reportDepositTransfer',
        VENUE,
        'op-1',
        transferParams,
      );
      expect(Engine.controllerMessenger.call).toHaveBeenNthCalledWith(
        5,
        'PredictFundingService:cancelDeposit',
        VENUE,
        'op-1',
      );
    });
  });

  describe('findDepositNetworkClientId', () => {
    const findMock = jest.mocked(
      Engine.context.NetworkController.findNetworkClientIdByChainId,
    );

    it('returns the network client ID for the chain', () => {
      findMock.mockReturnValue('base-sepolia');

      expect(findDepositNetworkClientId(84532)).toBe('base-sepolia');
      expect(findMock).toHaveBeenCalledWith('0x14a34');
    });

    it.each<[string, () => void]>([
      [
        'has none',
        (): void => {
          findMock.mockReturnValue('');
        },
      ],
      [
        'throws',
        (): void => {
          findMock.mockImplementation(() => {
            throw new Error('No network client');
          });
        },
      ],
    ])('returns undefined when the wallet %s', (_, arrange) => {
      arrange();

      expect(findDepositNetworkClientId(84532)).toBeUndefined();
    });
  });

  describe('createEngineDepositDeps', () => {
    it('wires funding, signature verification, transactions, and default poll settings', async () => {
      const tx = { id: 'tx-1' } as TransactionMeta;
      Object.assign(Engine.context.TransactionController, {
        state: { transactions: [tx] },
      });
      jest
        .mocked(Engine.controllerMessenger.call)
        .mockResolvedValue({ canonicalProfileId: 'user-123' });

      const deps = createEngineDepositDeps(VENUE, {
        getState: () => TEST_STATE,
      });

      expect(deps.addressPoll).toStrictEqual(DEFAULT_DEPOSIT_ADDRESS_POLL);
      expect(deps.getTransactions()).toStrictEqual([tx]);
      expect(deps.getSigningKeySet()).toStrictEqual({
        status: 'ready',
        aud: DEPOSIT_TEST_AUDIENCE,
        keys: [DEPOSIT_TEST_KEY],
      });
      await expect(deps.getExpectedSubject()).resolves.toBe('user-123');
      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AuthenticationController:getSessionProfile',
      );
    });

    it('applies a custom address poll interval while preserving the attempt count', () => {
      const deps = createEngineDepositDeps(VENUE, {
        getState: () => TEST_STATE,
        addressPollIntervalMs: 4_000,
      });

      expect(deps.addressPoll).toStrictEqual({
        intervalMs: 4_000,
        attempts: DEFAULT_DEPOSIT_ADDRESS_POLL.attempts,
      });
    });
  });

  describe('readDepositTransactions', () => {
    it('returns an empty list when transaction state has no array', () => {
      Object.assign(Engine.context.TransactionController, { state: {} });

      expect(readDepositTransactions()).toStrictEqual([]);
    });
  });

  describe('readDepositWalletAddresses', () => {
    it('returns every internal account address from state', () => {
      expect(readDepositWalletAddresses(TEST_STATE)).toStrictEqual([
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
      ]);
    });
  });

  describe('logDepositError', () => {
    it('normalizes unknown errors under the PredictNext.deposit domain', () => {
      logDepositError('boom', 'PredictNext: deposit failed');

      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        'PredictNext: deposit failed',
      );
    });
  });
});
