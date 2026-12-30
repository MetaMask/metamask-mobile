import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  MockAnyNamespace,
} from '@metamask/messenger';
import { BridgeStatusControllerGetStateAction } from '@metamask/bridge-status-controller';
import { toHex } from '@metamask/controller-utils';
import { DelegationControllerSignDelegationAction } from '@metamask/delegation-controller';
import {
  RemoteFeatureFlagControllerGetStateAction,
  type FeatureFlags,
} from '@metamask/remote-feature-flag-controller';
import {
  KeyringControllerGetStateAction,
  KeyringControllerSignEip7702AuthorizationAction,
  KeyringControllerSignTypedMessageAction,
  KeyringTypes,
} from '@metamask/keyring-controller';
import {
  GasFeeToken,
  TransactionController,
  TransactionControllerState,
  TransactionMeta,
  TransactionType,
  TransactionControllerGetStateAction,
  TransactionControllerUpdateTransactionAction,
} from '@metamask/transaction-controller';
import { getDeleGatorEnvironment } from '../../../core/Delegation';
import { TransactionControllerInitMessenger } from '../../../core/Engine/wallet-init/messengers/transaction-controller-messenger';
import {
  submitRelayTransaction,
  waitForRelaySuccess,
} from '../transaction-relay';
import { getSentinelSigners } from '../sentinel-api';
import { Delegation7702PublishHook } from './delegation-7702-publish';
import { NetworkClientId } from '@metamask/network-controller';
import { Hex } from '@metamask/byte-utils';
import { recoverAuthorizationAddress } from 'viem/utils';

jest.mock('../transaction-relay');
jest.mock('../sentinel-api');
jest.mock('viem/utils', () => ({
  ...jest.requireActual('viem/utils'),
  recoverAuthorizationAddress: jest.fn(),
}));
jest.mock('../../../core/Delegation/delegation', () => ({
  ...jest.requireActual('../../../core/Delegation/delegation'),
  encodeRedeemDelegations: jest.fn(() => '0xdeadbeef'),
  signDelegation: jest.fn(async () => '0xsignature'),
}));

const SIGNED_TX_MOCK = '0x1234';
const DELEGATION_SIGNATURE_MOCK = '0xabcd';
const TRANSACTION_HASH_MOCK = '0xefab';
const UUID_MOCK = '0x123';
const AUTHORIZATION_SIGNATURE_MOCK =
  '0xf85c827a6994663f3ad617193148711d28f5334ee4ed070166028080a040e292da533253143f134643a03405f1af1de1d305526f44ed27e62061368d4ea051cfb0af34e491aa4d6796dececf95569088322e116c4b2f312bb23f20699269';
const UPGRADE_CONTRACT_ADDRESS_MOCK =
  '0x12345678901234567890123456789012345678a4';
const SENTINEL_SIGNER_1_MOCK = '0xB01caEa8c6C47bbf4F4b4c5080Ca642043359C2E';
const SENTINEL_SIGNER_2_MOCK = '0xB42F812A44c22cc6b861478900401ee759EbEAD6';
const CONFIRMATIONS_DELEGATIONS_FEATURE_FLAG_NAME = 'confirmations_delegations';

const TRANSACTION_META_MOCK = {
  chainId: '0x1',
  txParams: {
    from: '0x12345678901234567890123456789012345678ab',
    maxFeePerGas: '0x2',
    maxPriorityFeePerGas: '0x1',
    nonce: '0x3',
    to: '0x12345678901234567890123456789012345678a3',
  },
} as unknown as TransactionMeta;

const GAS_FEE_TOKEN_MOCK: GasFeeToken = {
  amount: toHex(1000),
  balance: toHex(2345),
  decimals: 3,
  gas: '0x3',
  gasTransfer: '0x3a',
  maxFeePerGas: '0x4',
  maxPriorityFeePerGas: '0x5',
  rateWei: toHex('1798170000000000000'),
  recipient: '0x1234567890123456789012345678901234567890',
  symbol: 'TEST',
  tokenAddress: '0x1234567890123456789012345678901234567890',
};

type RootMessenger = Messenger<
  MockAnyNamespace,
  | BridgeStatusControllerGetStateAction
  | DelegationControllerSignDelegationAction
  | KeyringControllerGetStateAction
  | KeyringControllerSignEip7702AuthorizationAction
  | KeyringControllerSignTypedMessageAction
  | RemoteFeatureFlagControllerGetStateAction
  | TransactionControllerGetStateAction
  | TransactionControllerUpdateTransactionAction,
  never
>;

const getRootMessenger = (): RootMessenger =>
  new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });

describe('Delegation 7702 Publish Hook', () => {
  const submitRelayTransactionMock = jest.mocked(submitRelayTransaction);
  const waitForRelaySuccessMock = jest.mocked(waitForRelaySuccess);
  const getSentinelSignersMock = jest.mocked(getSentinelSigners);
  const recoverAuthorizationAddressMock = jest.mocked(
    recoverAuthorizationAddress,
  );
  let messenger: TransactionControllerInitMessenger;
  let hookClass: Delegation7702PublishHook;
  let remoteFeatureFlags: FeatureFlags;

  const signTypedMessageMock: jest.MockedFn<
    KeyringControllerSignTypedMessageAction['handler']
  > = jest.fn();
  const getKeyringStateMock: jest.MockedFn<
    KeyringControllerGetStateAction['handler']
  > = jest.fn();
  const signEip7702AuthorizationMock: jest.MockedFn<
    KeyringControllerSignEip7702AuthorizationAction['handler']
  > = jest.fn();
  const isAtomicBatchSupportedMock: jest.MockedFn<
    TransactionController['isAtomicBatchSupported']
  > = jest.fn();
  const signDelegationControllerMock: jest.MockedFn<
    DelegationControllerSignDelegationAction['handler']
  > = jest.fn();
  const getNextNonceMock: jest.MockedFn<
    (address: string, networkClientId: NetworkClientId) => Promise<Hex>
  > = jest.fn();
  const getStateMock: jest.MockedFn<
    TransactionControllerGetStateAction['handler']
  > = jest.fn();
  const updateTransactionMock: jest.MockedFn<
    TransactionControllerUpdateTransactionAction['handler']
  > = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();
    remoteFeatureFlags = {
      [CONFIRMATIONS_DELEGATIONS_FEATURE_FLAG_NAME]: {
        deadlineSeconds: 1800,
      },
    };
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

    const rootMessenger = getRootMessenger();

    messenger = new Messenger<
      'TransactionController',
      | BridgeStatusControllerGetStateAction
      | DelegationControllerSignDelegationAction
      | KeyringControllerGetStateAction
      | KeyringControllerSignEip7702AuthorizationAction
      | KeyringControllerSignTypedMessageAction
      | TransactionControllerGetStateAction
      | TransactionControllerUpdateTransactionAction,
      never,
      RootMessenger
    >({
      namespace: 'TransactionController',
      parent: rootMessenger,
    });

    rootMessenger.delegate({
      actions: [
        'KeyringController:getState',
        'KeyringController:signEip7702Authorization',
        'KeyringController:signTypedMessage',
        'BridgeStatusController:getState',
        'DelegationController:signDelegation',
        'RemoteFeatureFlagController:getState',
        'TransactionController:getState',
        'TransactionController:updateTransaction',
      ],
      events: [],
      messenger,
    });

    rootMessenger.registerActionHandler(
      'KeyringController:getState',
      getKeyringStateMock,
    );
    rootMessenger.registerActionHandler(
      'KeyringController:signEip7702Authorization',
      signEip7702AuthorizationMock,
    );
    rootMessenger.registerActionHandler(
      'KeyringController:signTypedMessage',
      signTypedMessageMock,
    );
    rootMessenger.registerActionHandler(
      'DelegationController:signDelegation',
      signDelegationControllerMock,
    );
    rootMessenger.registerActionHandler(
      'RemoteFeatureFlagController:getState',
      () => ({ cacheTimestamp: 0, remoteFeatureFlags }),
    );
    rootMessenger.registerActionHandler(
      'TransactionController:getState',
      getStateMock,
    );
    rootMessenger.registerActionHandler(
      'TransactionController:updateTransaction',
      updateTransactionMock,
    );

    hookClass = new Delegation7702PublishHook({
      isAtomicBatchSupported: isAtomicBatchSupportedMock,
      messenger,
      getNextNonce: getNextNonceMock,
    });

    isAtomicBatchSupportedMock.mockResolvedValue([]);
    getSentinelSignersMock.mockResolvedValue([SENTINEL_SIGNER_1_MOCK]);
    signTypedMessageMock.mockResolvedValue(DELEGATION_SIGNATURE_MOCK);
    signDelegationControllerMock.mockResolvedValue(DELEGATION_SIGNATURE_MOCK);
    submitRelayTransactionMock.mockResolvedValue({
      uuid: UUID_MOCK,
    });
    signEip7702AuthorizationMock.mockResolvedValue(
      AUTHORIZATION_SIGNATURE_MOCK,
    );
    waitForRelaySuccessMock.mockResolvedValue({
      status: 'VALIDATED',
      transactionHash: TRANSACTION_HASH_MOCK,
    });
    getStateMock.mockReturnValue({
      transactions: [],
    } as unknown as TransactionControllerState);
    getKeyringStateMock.mockReturnValue({
      isUnlocked: true,
      keyrings: [
        {
          type: KeyringTypes.hd,
          accounts: [TRANSACTION_META_MOCK.txParams.from.toLowerCase()],
          metadata: { id: '1', name: '' },
        },
      ],
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('returns empty result if', () => {
    it('transaction type is revokeDelegation', async () => {
      const result = await hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          type: TransactionType.revokeDelegation,
          isGasFeeSponsored: true,
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      );

      expect(result).toEqual({
        transactionHash: undefined,
      });
      expect(isAtomicBatchSupportedMock).not.toHaveBeenCalled();
      expect(submitRelayTransactionMock).not.toHaveBeenCalled();
    });

    it('atomic batch is not supported', async () => {
      const result = await hookClass.getHook()(
        TRANSACTION_META_MOCK,
        SIGNED_TX_MOCK,
      );
      expect(result).toEqual({
        transactionHash: undefined,
      });
    });

    it('throws when atomic batch is not supported for a gas-sponsored transaction', async () => {
      await expect(
        hookClass.getHook()(
          {
            ...TRANSACTION_META_MOCK,
            isGasFeeSponsored: true,
          },
          SIGNED_TX_MOCK,
        ),
      ).rejects.toThrow(
        'Gas Station 7702: Chain must support EIP-7702 for sponsored or gas included transaction',
      );
    });

    it('throws when atomic batch is not supported for a gas-included transaction', async () => {
      await expect(
        hookClass.getHook()(
          {
            ...TRANSACTION_META_MOCK,
            isGasFeeIncluded: true,
          },
          SIGNED_TX_MOCK,
        ),
      ).rejects.toThrow(
        'Gas Station 7702: Chain must support EIP-7702 for sponsored or gas included transaction',
      );
    });

    it('no selected gas fee token', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: undefined,
          isSupported: false,
        },
      ]);

      const result = await hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        },
        SIGNED_TX_MOCK,
      );

      expect(result).toEqual({
        transactionHash: undefined,
      });
    });

    it('no gas fee tokens', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: undefined,
          isSupported: false,
        },
      ]);

      const result = await hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      );

      expect(result).toEqual({
        transactionHash: undefined,
      });
    });
  });

  describe('error handling', () => {
    it('throws error when selected gas fee token not found in gasFeeTokens array', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      const differentToken: GasFeeToken = {
        ...GAS_FEE_TOKEN_MOCK,
        tokenAddress: '0x9999999999999999999999999999999999999999',
      };

      await expect(
        hookClass.getHook()(
          {
            ...TRANSACTION_META_MOCK,
            gasFeeTokens: [differentToken],
            selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
          },
          SIGNED_TX_MOCK,
        ),
      ).rejects.toThrow('Gas Station 7702: Selected gas fee token not found');
    });

    it('throws error when upgrade contract address not found for non-upgraded accounts', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: undefined,
          isSupported: false,
        },
      ]);

      await expect(
        hookClass.getHook()(
          {
            ...TRANSACTION_META_MOCK,
            gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
            selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
          },
          SIGNED_TX_MOCK,
        ),
      ).rejects.toThrow('Gas Station 7702: Upgrade contract address not found');
    });

    it('throws error when gas fee token is undefined in buildExecutions for includeTransfer', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      const differentTokenAddress =
        '0x9999999999999999999999999999999999999999';

      await expect(
        hookClass.getHook()(
          {
            ...TRANSACTION_META_MOCK,
            gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
            selectedGasFeeToken: differentTokenAddress,
            isGasFeeIncluded: false,
            isGasFeeSponsored: false,
          },
          SIGNED_TX_MOCK,
        ),
      ).rejects.toThrow('Gas Station 7702: Selected gas fee token not found');
    });
  });

  describe('normalizeCallData edge cases', () => {
    it('handles transaction with empty data', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      await hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          txParams: {
            ...TRANSACTION_META_MOCK.txParams,
            data: '',
          },
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      );

      expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
    });

    it('handles transaction with undefined data', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      await hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          txParams: {
            ...TRANSACTION_META_MOCK.txParams,
            data: undefined,
          },
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      );

      expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
    });

    it('handles transaction with data without 0x prefix', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      await hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          txParams: {
            ...TRANSACTION_META_MOCK.txParams,
            data: 'abcdef1234',
          },
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      );

      expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
    });

    it('handles transaction with odd-length hex data (needs padding)', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      await hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          txParams: {
            ...TRANSACTION_META_MOCK.txParams,
            data: '0xabc',
          },
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      );

      expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
    });

    it('handles transaction with "0x" only data', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      await hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          txParams: {
            ...TRANSACTION_META_MOCK.txParams,
            data: '0x',
          },
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      );

      expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('contract deployment scenarios', () => {
    it('handles contract deployment (no "to" address) for non-gasless flow', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      await expect(
        hookClass.getHook()(
          {
            ...TRANSACTION_META_MOCK,
            txParams: {
              ...TRANSACTION_META_MOCK.txParams,
              to: undefined,
            },
            gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
            selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
          },
          SIGNED_TX_MOCK,
        ),
      ).rejects.toThrow('Invalid to');

      expect(signDelegationControllerMock).not.toHaveBeenCalled();
    });

    it('handles contract deployment (no "to" address) for gasless flow', async () => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);

      const gaslessTxMeta = {
        ...TRANSACTION_META_MOCK,
        txParams: {
          ...TRANSACTION_META_MOCK.txParams,
          to: undefined,
        },
        isGasFeeIncluded: true,
      } as unknown as TransactionMeta;

      await expect(
        hookClass.getHook()(gaslessTxMeta, SIGNED_TX_MOCK),
      ).rejects.toThrow('Invalid to');

      expect(signDelegationControllerMock).not.toHaveBeenCalled();
    });
  });

  it('submits request to transaction relay', async () => {
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await hookClass.getHook()(
      {
        ...TRANSACTION_META_MOCK,
        gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
      },
      SIGNED_TX_MOCK,
    );

    expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
    const expectedDelegationManager = getDeleGatorEnvironment(
      parseInt(TRANSACTION_META_MOCK.chainId, 16),
    ).DelegationManager;
    expect(submitRelayTransactionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        chainId: TRANSACTION_META_MOCK.chainId,
        to: expectedDelegationManager,
      }),
    );
  });

  it('returns transaction hash from transaction relay result', async () => {
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    const txMeta = {
      ...TRANSACTION_META_MOCK,
      id: 'test-tx-id',
      gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
      selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
    };

    getStateMock.mockReturnValue({
      transactions: [txMeta],
    } as unknown as TransactionControllerState);

    const result = await hookClass.getHook()(txMeta, SIGNED_TX_MOCK);

    expect(result).toStrictEqual({
      transactionHash: TRANSACTION_HASH_MOCK,
    });

    expect(updateTransactionMock).toHaveBeenCalledTimes(2);

    expect(updateTransactionMock).toHaveBeenNthCalledWith(
      1,
      {
        ...txMeta,
        txParams: {
          ...txMeta.txParams,
          nonce: undefined,
        },
      },
      'Delegation7702PublishHook - Remove nonce from transaction before relay',
    );

    expect(updateTransactionMock).toHaveBeenNthCalledWith(
      2,
      {
        ...txMeta,
        isIntentComplete: true,
      },
      'Delegation7702PublishHook - Set isIntentComplete after relay confirmed',
    );
  });

  it('overwrites a non-MetaMask delegation with a MetaMask authorization', async () => {
    const foreignDelegationAddress =
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: foreignDelegationAddress,
        isSupported: false,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await hookClass.getHook()(
      {
        ...TRANSACTION_META_MOCK,
        isGasFeeSponsored: true,
        gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
      },
      SIGNED_TX_MOCK,
    );

    expect(submitRelayTransactionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        authorizationList: [
          {
            address: UPGRADE_CONTRACT_ADDRESS_MOCK,
            chainId: TRANSACTION_META_MOCK.chainId,
            nonce: TRANSACTION_META_MOCK.txParams.nonce,
            r: expect.any(String),
            s: expect.any(String),
            yParity: expect.any(String),
          },
        ],
      }),
    );
  });

  it('includes authorization list if not upgraded', async () => {
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: undefined,
        isSupported: false,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await hookClass.getHook()(
      {
        ...TRANSACTION_META_MOCK,
        gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
      },
      SIGNED_TX_MOCK,
    );

    expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
    expect(submitRelayTransactionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        authorizationList: [
          {
            address: UPGRADE_CONTRACT_ADDRESS_MOCK,
            chainId: TRANSACTION_META_MOCK.chainId,
            nonce: TRANSACTION_META_MOCK.txParams.nonce,
            r: expect.any(String),
            s: expect.any(String),
            yParity: expect.any(String),
          },
        ],
      }),
    );
  });

  it('sends the signer hardware type on sentinel relay metadata', async () => {
    getKeyringStateMock.mockReturnValue({
      isUnlocked: true,
      keyrings: [
        {
          type: KeyringTypes.ledger,
          accounts: [TRANSACTION_META_MOCK.txParams.from.toLowerCase()],
          metadata: { id: '1', name: '' },
        },
      ],
    });
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await hookClass.getHook()(
      {
        ...TRANSACTION_META_MOCK,
        gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
      },
      SIGNED_TX_MOCK,
    );

    expect(getKeyringStateMock).toHaveBeenCalled();
    expect(submitRelayTransactionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          accountHardwareType: 'Ledger',
        }),
      }),
    );
  });

  it('omits account hardware type for non-hardware keyrings', async () => {
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await hookClass.getHook()(
      {
        ...TRANSACTION_META_MOCK,
        gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
      },
      SIGNED_TX_MOCK,
    );

    const { metadata } = submitRelayTransactionMock.mock.calls[0][0];
    expect(metadata).not.toHaveProperty('accountHardwareType');
  });

  it('still relays when the hardware type lookup fails', async () => {
    getKeyringStateMock.mockImplementation(() => {
      throw new Error('keyring down');
    });
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    const result = await hookClass.getHook()(
      {
        ...TRANSACTION_META_MOCK,
        gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
      },
      SIGNED_TX_MOCK,
    );

    expect(result).toStrictEqual({
      transactionHash: TRANSACTION_HASH_MOCK,
    });
    const { metadata } = submitRelayTransactionMock.mock.calls[0][0];
    expect(metadata).not.toHaveProperty('accountHardwareType');
  });

  it('merges foreign Money Account authorization with EOA upgrade authorization', async () => {
    const moneyAccountAuthorization = {
      address: UPGRADE_CONTRACT_ADDRESS_MOCK as Hex,
      chainId: TRANSACTION_META_MOCK.chainId as Hex,
      nonce: '0x9' as Hex,
      r: '0xaaa' as Hex,
      s: '0xbbb' as Hex,
      yParity: '0x1' as Hex,
    };
    const moneyAccountAddress =
      '0x9999999999999999999999999999999999999999' as Hex;

    recoverAuthorizationAddressMock.mockResolvedValueOnce(moneyAccountAddress);

    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: undefined,
        isSupported: false,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await hookClass.getHook()(
      {
        ...TRANSACTION_META_MOCK,
        gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        txParams: {
          ...TRANSACTION_META_MOCK.txParams,
          authorizationList: [moneyAccountAuthorization],
        },
      },
      SIGNED_TX_MOCK,
    );

    expect(submitRelayTransactionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        authorizationList: [
          moneyAccountAuthorization,
          {
            address: UPGRADE_CONTRACT_ADDRESS_MOCK,
            chainId: TRANSACTION_META_MOCK.chainId,
            nonce: TRANSACTION_META_MOCK.txParams.nonce,
            r: expect.any(String),
            s: expect.any(String),
            yParity: expect.any(String),
          },
        ],
      }),
    );
  });

  it('includes foreign authorization when from is already upgraded', async () => {
    const moneyAccountAuthorization = {
      address: UPGRADE_CONTRACT_ADDRESS_MOCK as Hex,
      chainId: TRANSACTION_META_MOCK.chainId as Hex,
      nonce: '0x9' as Hex,
      r: '0xaaa' as Hex,
      s: '0xbbb' as Hex,
      yParity: '0x1' as Hex,
    };
    const moneyAccountAddress =
      '0x9999999999999999999999999999999999999999' as Hex;

    recoverAuthorizationAddressMock.mockResolvedValueOnce(moneyAccountAddress);

    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await hookClass.getHook()(
      {
        ...TRANSACTION_META_MOCK,
        gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
        selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        txParams: {
          ...TRANSACTION_META_MOCK.txParams,
          authorizationList: [moneyAccountAuthorization],
        },
      },
      SIGNED_TX_MOCK,
    );

    expect(submitRelayTransactionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        authorizationList: [moneyAccountAuthorization],
      }),
    );
  });

  it('throws if relay result is not success', async () => {
    waitForRelaySuccessMock.mockRejectedValueOnce(
      new Error(
        'Sentinel: Relay: Transaction failed - TEST_STATUS - Unknown error',
      ),
    );
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await expect(
      hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      ),
    ).rejects.toThrow(
      'Gas Station 7702: Sentinel: Relay: Transaction failed - TEST_STATUS - Unknown error',
    );
  });

  it('prefixes relay submit errors', async () => {
    submitRelayTransactionMock.mockRejectedValueOnce(
      new Error('Sentinel: Relay: submission failed'),
    );
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    await expect(
      hookClass.getHook()(
        {
          ...TRANSACTION_META_MOCK,
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
        },
        SIGNED_TX_MOCK,
      ),
    ).rejects.toThrow('Gas Station 7702: Sentinel: Relay: submission failed');
  });

  it('submits request to relay for gasless 7702 swap without gas fee tokens', async () => {
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);
    const GASLESS_TX_ID = 'tx-123';
    const gaslessTxMeta = {
      ...TRANSACTION_META_MOCK,
      id: GASLESS_TX_ID,
      type: TransactionType.batch,
      nestedTransactions: [{ type: TransactionType.swap }],
      isGasFeeIncluded: true,
    } as unknown as TransactionMeta;

    await hookClass.getHook()(gaslessTxMeta, SIGNED_TX_MOCK);

    expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
  });

  it('submits request to relay for sponsored flow without gas fee tokens', async () => {
    isAtomicBatchSupportedMock.mockResolvedValueOnce([
      {
        chainId: TRANSACTION_META_MOCK.chainId,
        delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        isSupported: true,
        upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
      },
    ]);

    const SPONSORED_TX_ID = 'tx-456';
    const sponsoredTxMeta = {
      ...TRANSACTION_META_MOCK,
      id: SPONSORED_TX_ID,
      type: TransactionType.batch,
      nestedTransactions: [{ type: TransactionType.swap }],
      isGasFeeSponsored: true,
    } as unknown as TransactionMeta;

    await hookClass.getHook()(sponsoredTxMeta, SIGNED_TX_MOCK);

    expect(submitRelayTransactionMock).toHaveBeenCalledTimes(1);
  });

  describe('redeemer caveat', () => {
    const SPONSORED_TX_META_MOCK = {
      ...TRANSACTION_META_MOCK,
      isGasFeeSponsored: true,
    } as TransactionMeta;

    beforeEach(() => {
      isAtomicBatchSupportedMock.mockResolvedValueOnce([
        {
          chainId: TRANSACTION_META_MOCK.chainId,
          delegationAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
          isSupported: true,
          upgradeContractAddress: UPGRADE_CONTRACT_ADDRESS_MOCK,
        },
      ]);
    });

    it('restricts redemption to the Sentinel signers', async () => {
      getSentinelSignersMock.mockResolvedValueOnce([
        SENTINEL_SIGNER_1_MOCK,
        SENTINEL_SIGNER_2_MOCK,
      ]);

      await hookClass.getHook()(SPONSORED_TX_META_MOCK, SIGNED_TX_MOCK);

      const { caveatEnforcers } = getDeleGatorEnvironment(
        parseInt(TRANSACTION_META_MOCK.chainId, 16),
      );

      expect(getSentinelSignersMock).toHaveBeenCalledWith(
        TRANSACTION_META_MOCK.chainId,
      );

      const signArgs = signDelegationControllerMock.mock.calls[0][0];

      expect(signArgs.delegation.caveats).toContainEqual({
        enforcer: caveatEnforcers.RedeemerEnforcer,
        terms:
          `0x${SENTINEL_SIGNER_1_MOCK.slice(2)}${SENTINEL_SIGNER_2_MOCK.slice(2)}`.toLowerCase(),
        args: '0x',
      });
    });

    it('signed delegation includes a timestamp caveat', async () => {
      await hookClass.getHook()(SPONSORED_TX_META_MOCK, SIGNED_TX_MOCK);

      const { caveatEnforcers } = getDeleGatorEnvironment(
        parseInt(TRANSACTION_META_MOCK.chainId, 16),
      );

      const signArgs = signDelegationControllerMock.mock.calls[0][0];
      const hasTimestamp = signArgs.delegation.caveats.some(
        (c: { enforcer: string }) =>
          c.enforcer === caveatEnforcers.TimestampEnforcer,
      );
      expect(hasTimestamp).toBe(true);
    });

    it('throws if no Sentinel signers are available', async () => {
      getSentinelSignersMock.mockResolvedValueOnce([]);

      await expect(
        hookClass.getHook()(SPONSORED_TX_META_MOCK, SIGNED_TX_MOCK),
      ).rejects.toThrow(
        `No relay signers found for chain ${TRANSACTION_META_MOCK.chainId}`,
      );

      expect(signDelegationControllerMock).not.toHaveBeenCalled();
      expect(submitRelayTransactionMock).not.toHaveBeenCalled();
    });
  });
});
