import {
  IsAtomicBatchSupportedRequest,
  TransactionController,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { SignMessenger, getDelegationTransaction } from './delegation';
import { MOCK_ANY_NAMESPACE, Messenger } from '@metamask/messenger';
import { Hex } from '@metamask/byte-utils';
import { type FeatureFlags } from '@metamask/remote-feature-flag-controller';
import { getDeleGatorEnvironment, type Caveat } from '../../core/Delegation';
import { timestampBuilder } from '../../core/Delegation/caveatBuilder/timestampBuilder';
import { CONFIRMATIONS_DELEGATIONS_FEATURE_FLAG_NAME } from './caveats';
import type { KeyringControllerGetStateAction } from '@metamask/keyring-controller';

const mockGetNonceLock = jest.fn();

const mockIsAtomicBatchSupported: jest.MockedFn<
  TransactionController['isAtomicBatchSupported']
> = jest.fn();

jest.spyOn(Math, 'random').mockReturnValue(0);

jest.mock('../../core/Engine', () => ({
  context: {
    TransactionController: {
      getNonceLock: () => mockGetNonceLock(),
      isAtomicBatchSupported: (request: IsAtomicBatchSupportedRequest) =>
        mockIsAtomicBatchSupported(request),
    },
  },
}));

const DELEGATION_SIGNATURE_MOCK = '0x111222333';
const UPGRADE_CONTRACT_ADDRESS_MOCK = '0x456' as Hex;
const NONCE_MOCK = 123;

const AUTHORIZATION_SIGNATURE_MOCK =
  '0xf85c827a6994663f3ad617193148711d28f5334ee4ed070166028080a040e292da533253143f134643a03405f1af1de1d305526f44ed27e62061368d4ea051cfb0af34e491aa4d6796dececf95569088322e116c4b2f312bb23f20699269';

const FIXED_NOW = 1_700_000_000_000;
const NETWORK_CLIENT_ID_MOCK = 'mainnet';

let remoteFeatureFlags: FeatureFlags = {};
let isKeyringUnlocked = true;

const buildExpectedTimestampTerms = (beforeThreshold: number) =>
  timestampBuilder(getDeleGatorEnvironment(1), 0, beforeThreshold).terms;

const TRANSACTION_META_MOCK = {
  chainId: '0x1' as Hex,
  networkClientId: NETWORK_CLIENT_ID_MOCK,
  nestedTransactions: [
    {
      data: '0x123456781234' as Hex,
      to: '0x1234567890abcdef1234567890abcdef12345678' as Hex,
    },
  ],
  txParams: {
    from: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd',
  },
} as TransactionMeta;

describe('Transaction Delegation Utils', () => {
  const signDelegationMock = jest.fn();
  const sign7702Mock = jest.fn();
  let messengerMock: SignMessenger;

  beforeEach(() => {
    jest.clearAllMocks();
    remoteFeatureFlags = {};
    isKeyringUnlocked = true;

    jest.spyOn(Date, 'now').mockReturnValue(FIXED_NOW);

    messengerMock = new Messenger({
      namespace: MOCK_ANY_NAMESPACE,
    });

    messengerMock.registerActionHandler(
      'DelegationController:signDelegation',
      signDelegationMock,
    );

    messengerMock.registerActionHandler(
      'KeyringController:signEip7702Authorization',
      sign7702Mock,
    );

    messengerMock.registerActionHandler(
      'RemoteFeatureFlagController:getState',
      () => ({ cacheTimestamp: 0, remoteFeatureFlags }),
    );

    messengerMock.registerActionHandler(
      'KeyringController:getState',
      () =>
        ({ isUnlocked: isKeyringUnlocked }) as ReturnType<
          KeyringControllerGetStateAction['handler']
        >,
    );

    signDelegationMock.mockResolvedValue(DELEGATION_SIGNATURE_MOCK);
    sign7702Mock.mockResolvedValue(AUTHORIZATION_SIGNATURE_MOCK);

    mockIsAtomicBatchSupported.mockResolvedValue([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        isSupported: false,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    mockGetNonceLock.mockResolvedValue({
      nonceDetails: { params: { nextNetworkNonce: NONCE_MOCK } },
      releaseLock: jest.fn(),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const getTimestampCaveat = (caveats: Caveat[], terms: string) =>
    caveats.find((caveat) => caveat.terms === terms);

  describe('getDelegationTransaction', () => {
    describe('when keyring is locked', () => {
      it('waits for unlock before signing', async () => {
        isKeyringUnlocked = false;
        let settled = false;

        const resultPromise = getDelegationTransaction(
          messengerMock,
          TRANSACTION_META_MOCK,
        ).then((result) => {
          settled = true;
          return result;
        });

        await new Promise(process.nextTick);

        expect(settled).toBe(false);
        expect(signDelegationMock).not.toHaveBeenCalled();
        expect(sign7702Mock).not.toHaveBeenCalled();

        isKeyringUnlocked = true;
        messengerMock.publish('KeyringController:unlock');

        const result = await resultPromise;

        expect(signDelegationMock).toHaveBeenCalledTimes(1);
        expect(sign7702Mock).toHaveBeenCalledTimes(1);
        expect(result.data).toBeDefined();
      });

      it('signs immediately when already unlocked', async () => {
        isKeyringUnlocked = true;

        await getDelegationTransaction(messengerMock, TRANSACTION_META_MOCK);

        expect(signDelegationMock).toHaveBeenCalledTimes(1);
      });
    });

    it('returns delegation data', async () => {
      const result = await getDelegationTransaction(
        messengerMock,
        TRANSACTION_META_MOCK,
      );

      expect(result).toBeDefined();
      expect(result.to).toBeDefined();
      expect(result.data).toBeDefined();
      expect(result.value).toBe('0x0');
      expect(result.authorizationList).toHaveLength(1);
      expect(result.authorizationList?.[0].address).toBe(
        UPGRADE_CONTRACT_ADDRESS_MOCK,
      );
    });

    it('does not include authorization if already upgraded', async () => {
      mockIsAtomicBatchSupported.mockResolvedValue([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      const result = await getDelegationTransaction(messengerMock, {
        ...TRANSACTION_META_MOCK,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      });

      expect(result.authorizationList).toBeUndefined();
    });

    it('includes authorization if upgraded to different contract', async () => {
      mockIsAtomicBatchSupported.mockResolvedValue([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: false,
          upgradeContractAddress: '0x789' as Hex,
        },
      ]);

      const result = await getDelegationTransaction(messengerMock, {
        ...TRANSACTION_META_MOCK,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      });

      expect(result.authorizationList).toHaveLength(1);
    });

    it('calls DelegationController to sign delegation', async () => {
      await getDelegationTransaction(messengerMock, TRANSACTION_META_MOCK);

      expect(signDelegationMock).toHaveBeenCalledWith({
        chainId: TRANSACTION_META_MOCK.chainId,
        delegation: expect.any(Object),
      });

      const expectedTimestampTerms = buildExpectedTimestampTerms(
        Math.floor(FIXED_NOW / 1000) + 30 * 60,
      );

      const delegation = signDelegationMock.mock.calls[0][0].delegation as {
        caveats: Caveat[];
      };

      expect(
        getTimestampCaveat(delegation.caveats, expectedTimestampTerms),
      ).toEqual(
        expect.objectContaining({
          terms: expectedTimestampTerms,
        }),
      );
    });

    it('calls KeyringController to sign authorization', async () => {
      await getDelegationTransaction(messengerMock, TRANSACTION_META_MOCK);

      expect(sign7702Mock).toHaveBeenCalledWith({
        chainId: 1,
        contractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        from: TRANSACTION_META_MOCK.txParams.from,
        nonce: NONCE_MOCK,
      });
    });

    it('throws if chain does not support EIP-7702', async () => {
      mockIsAtomicBatchSupported.mockResolvedValue([]);

      await expect(
        getDelegationTransaction(messengerMock, TRANSACTION_META_MOCK),
      ).rejects.toThrow('Chain does not support EIP-7702');
    });

    it('throws if upgrade contract address is not found', async () => {
      mockIsAtomicBatchSupported.mockResolvedValue([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          isSupported: false,
          upgradeContractAddress: undefined,
        },
      ]);

      await expect(
        getDelegationTransaction(messengerMock, TRANSACTION_META_MOCK),
      ).rejects.toThrow('Upgrade contract address not found');
    });

    describe('subsidized', () => {
      const SELF_TARGET = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex;

      const buildSubsidizedTransaction = (data: Hex): TransactionMeta =>
        ({
          ...TRANSACTION_META_MOCK,
          txParams: {
            ...TRANSACTION_META_MOCK.txParams,
            to: SELF_TARGET,
            data,
            value: '0x0',
          },
        }) as TransactionMeta;

      it('redeems the batch as a single execution in single mode', async () => {
        const data = '0xabcd1234' as Hex;

        const result = await getDelegationTransaction(
          messengerMock,
          buildSubsidizedTransaction(data),
          true,
        );

        expect(result.data).toBeDefined();
        expect(result.to).toBeDefined();
      });

      it('throws with the subsidized prefix when batch calldata is missing', async () => {
        const transaction = {
          ...TRANSACTION_META_MOCK,
          txParams: {
            ...TRANSACTION_META_MOCK.txParams,
            to: SELF_TARGET,
            data: undefined as unknown as Hex,
          },
        } as TransactionMeta;

        await expect(
          getDelegationTransaction(messengerMock, transaction, true),
        ).rejects.toThrow(
          'Subsidized Caveats: Missing batch target or calldata',
        );
      });

      it.each([
        ['uppercase', '0xABCD1234', 'abcd1234'],
        ['missing prefix', 'abcd1234', 'abcd1234'],
        ['odd length', '0xabc', '0abc'],
      ])(
        'normalizes the batch calldata with %s',
        async (_name, data, expected) => {
          const { caveatEnforcers } = getDeleGatorEnvironment(1);

          await getDelegationTransaction(
            messengerMock,
            buildSubsidizedTransaction(data as Hex),
            true,
          );

          const { caveats } = signDelegationMock.mock.calls[0][0]
            .delegation as { caveats: Caveat[] };

          const allowedCalldata = caveats.filter(
            (caveat) =>
              caveat.enforcer === caveatEnforcers.AllowedCalldataEnforcer,
          );

          expect(allowedCalldata).toHaveLength(1);
          expect(allowedCalldata[0].terms.slice(2 + 64)).toBe(expected);
        },
      );
    });

    it('normalizes nested transaction calldata', async () => {
      const { caveatEnforcers } = getDeleGatorEnvironment(1);

      await getDelegationTransaction(messengerMock, {
        ...TRANSACTION_META_MOCK,
        nestedTransactions: [
          {
            ...TRANSACTION_META_MOCK.nestedTransactions?.[0],
            data: '0xABC' as Hex,
          },
        ],
      });

      const { caveats } = signDelegationMock.mock.calls[0][0].delegation as {
        caveats: Caveat[];
      };

      const exactExecution = caveats.find(
        (caveat) => caveat.enforcer === caveatEnforcers.ExactExecutionEnforcer,
      );

      expect(exactExecution?.terms.endsWith('0abc')).toBe(true);
    });
  });
});
