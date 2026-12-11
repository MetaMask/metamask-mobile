import { renderHook, act } from '@testing-library/react-hooks';
import { useNavigation } from '@react-navigation/native';
import { providerErrors, rpcErrors } from '@metamask/rpc-errors';
import { TransactionType } from '@metamask/transaction-controller';
import { isUserRejectedError } from '../../../../util/errorHandling/isUserRejectedError';
import { useSelector } from 'react-redux';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import type { Hex } from '@metamask/utils';
import { addTransactionBatch } from '../../../../util/transaction-controller';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import Logger from '../../../../util/Logger';
import Engine from '../../../../core/Engine';
import NavigationService from '../../../../core/NavigationService/NavigationService';
import Routes from '../../../../constants/navigation/Routes';
import {
  ConfirmationLoader,
  type ConfirmationLaunchSource,
} from '../../../Views/confirmations/components/confirm/confirm-component';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../selectors/multichainAccounts/accountTreeController';
import {
  buildMoneyAccountDepositBatch,
  buildMoneyAccountWithdrawBatch,
  getMoneyAccountDepositAssetAddress,
} from '../utils/moneyAccountTransactions';
import {
  getMoneyAccountDepositIntent,
  clearMoneyAccountDepositIntent,
  type MoneyAccountDepositIntent,
  DEPOSIT_CONFIRMATION_LOAD_TIMEOUT_MS,
  useMoneyAccountDeposit,
  useMoneyAccountWithdrawal,
} from './useMoneyAccount';
import { useMoneyAccountAvailability } from './useMoneyAccountAvailability';
import { showDevErrorAlert } from '../utils/devErrorAlert';
import useMoneyToasts from './useMoneyToasts';
import { useMoneyAccountDepositPrefillEnabled } from '../../../Views/confirmations/hooks/transactions/useMoneyAccountDepositPrefillEnabled';

jest.mock('react-redux');
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));
jest.mock('../../../../util/errorHandling/isUserRejectedError', () => ({
  __esModule: true,
  isUserRejectedError: jest.fn(),
}));
jest.mock('../../../../util/transaction-controller', () => ({
  __esModule: true,
  addTransactionBatch: jest.fn(),
}));
jest.mock('../../../../util/notifications/methods/common');
jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
    log: jest.fn(),
  },
}));

jest.mock('../utils/devErrorAlert', () => ({
  showDevErrorAlert: jest.fn(),
}));
jest.mock('./useMoneyToasts', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../../../core/NavigationService/NavigationService', () => ({
  __esModule: true,
  default: {
    navigation: {
      getCurrentRoute: jest.fn(),
      goBack: jest.fn(),
    },
  },
}));
jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      NetworkController: {
        findNetworkClientIdByChainId: jest.fn(),
      },
      TransactionController: {
        state: { transactions: [] },
      },
      ApprovalController: {
        hasRequest: jest.fn(),
      },
    },
    controllerMessenger: {
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
    },
    rejectPendingApproval: jest.fn(),
  },
}));
jest.mock('../utils/moneyAccountTransactions');
jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    MoneyDepositConfirmationSetup: 'Money Deposit Confirmation Setup',
    MoneyWithdrawConfirmationSetup: 'Money Withdraw Confirmation Setup',
  },
  TraceOperation: {
    MoneyConfirmationSetup: 'money.confirmation_setup',
  },
}));
jest.mock(
  '../../../Views/confirmations/components/confirm/confirm-component',
  () => ({
    ConfirmationLoader: {
      CustomAmount: 'customAmount',
      AdvancedCustomAmount: 'advancedCustomAmount',
      PrefillCustomAmount: 'prefillCustomAmount',
    },
  }),
);

jest.mock('../../../Views/confirmations/hooks/useConfirmNavigation', () => ({
  useConfirmNavigation: jest.fn().mockReturnValue({
    navigateToConfirmation: jest.fn(),
  }),
}));

jest.mock(
  '../../../Views/confirmations/hooks/transactions/useMoneyAccountDepositPrefillEnabled',
  () => ({
    useMoneyAccountDepositPrefillEnabled: jest.fn(),
  }),
);
jest.mock('./useMoneyAccountAvailability', () => ({
  ...jest.requireActual('./useMoneyAccountAvailability'),
  useMoneyAccountAvailability: jest.fn(),
}));

const mockUseConfirmNavigation = useConfirmNavigation as jest.MockedFunction<
  typeof useConfirmNavigation
>;

const getNavigateToConfirmation = () =>
  mockUseConfirmNavigation.mock.results[0]?.value
    .navigateToConfirmation as jest.Mock;

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;
const mockUseNavigation = useNavigation as jest.MockedFunction<
  typeof useNavigation
>;
const mockIsUserRejectedError = isUserRejectedError as jest.MockedFunction<
  typeof isUserRejectedError
>;
const mockUseMoneyToasts = useMoneyToasts as jest.MockedFunction<
  typeof useMoneyToasts
>;
const mockGetCurrentRoute = NavigationService.navigation
  .getCurrentRoute as jest.MockedFunction<
  typeof NavigationService.navigation.getCurrentRoute
>;
const mockGetProviderByChainId = getProviderByChainId as jest.MockedFunction<
  typeof getProviderByChainId
>;
const mockAddTransactionBatch = addTransactionBatch as jest.MockedFunction<
  typeof addTransactionBatch
>;
const mockBuildDepositBatch =
  buildMoneyAccountDepositBatch as jest.MockedFunction<
    typeof buildMoneyAccountDepositBatch
  >;
const mockBuildWithdrawBatch =
  buildMoneyAccountWithdrawBatch as jest.MockedFunction<
    typeof buildMoneyAccountWithdrawBatch
  >;
const mockGetMoneyAccountDepositAssetAddress =
  getMoneyAccountDepositAssetAddress as jest.MockedFunction<
    typeof getMoneyAccountDepositAssetAddress
  >;
const mockFindNetworkClientIdByChainId = Engine.context.NetworkController
  .findNetworkClientIdByChainId as jest.MockedFunction<
  typeof Engine.context.NetworkController.findNetworkClientIdByChainId
>;
const { trace: mockTrace, endTrace: mockEndTrace } = jest.requireMock(
  '../../../../util/trace',
);

const transactionControllerState = Engine.context.TransactionController
  .state as unknown as { transactions: { id?: string; batchId?: Hex }[] };
const mockApprovalHasRequest = Engine.context.ApprovalController
  .hasRequest as jest.Mock;
const mockControllerSubscribe = Engine.controllerMessenger
  .subscribe as jest.Mock;

function publishApprovalStateChange(): void {
  for (const [event, handler] of mockControllerSubscribe.mock.calls) {
    if (event === 'ApprovalController:stateChange') {
      handler();
    }
  }
}

function markBatchReady(batchId: Hex): void {
  transactionControllerState.transactions = [{ id: 'batch-tx', batchId }];
  mockApprovalHasRequest.mockReturnValue(true);
  publishApprovalStateChange();
}

const mockUseMoneyAccountDepositPrefillEnabled = jest.mocked(
  useMoneyAccountDepositPrefillEnabled,
);
const mockUseMoneyAccountAvailability = jest.mocked(
  useMoneyAccountAvailability,
);
const mockAssertMoneyAccountAccessible = jest.fn();
const mockIsDepositPrefillEnabled = jest.fn(
  (intent?: MoneyAccountDepositIntent) => intent === 'addMusd',
);

function mockDepositPrefillEnabled(
  isEnabled: boolean | ((intent?: MoneyAccountDepositIntent) => boolean),
) {
  mockIsDepositPrefillEnabled.mockImplementation(
    typeof isEnabled === 'function'
      ? isEnabled
      : (intent?: MoneyAccountDepositIntent) =>
          intent === 'addMusd' ? true : isEnabled,
  );
  mockUseMoneyAccountDepositPrefillEnabled.mockReturnValue(
    mockIsDepositPrefillEnabled,
  );
}

const MOCK_VAULT_CONFIG = {
  chainId: '0xa4b1',
  boringVault: '0xboringVault',
  tellerAddress: '0xteller',
  accountantAddress: '0xaccountant',
  lensAddress: '0xlens',
};

const MOCK_MONEY_ACCOUNT = {
  address: '0xmoneyAccount',
};

const MOCK_RECIPIENT = '0xrecipient';

const MOCK_PROVIDER = {} as ReturnType<typeof getProviderByChainId>;
// TransactionController rethrows it as an internal error, with no 4001 code.
const createLedgerDeviceRejection = (): Error =>
  rpcErrors.internal(
    'MetaMask Pay: Relay: Ledger: User rejected action on device',
  );
const { isUserRejectedError: actualIsUserRejectedError } = jest.requireActual<
  typeof import('../../../../util/errorHandling/isUserRejectedError')
>('../../../../util/errorHandling/isUserRejectedError');
const mockGoBack = jest.fn();
const mockShowToast = jest.fn();
const mockDepositFailed = jest.fn();
const mockWithdrawFailed = jest.fn();
const MOCK_DEPOSIT_FAILED_TOAST = { type: 'deposit-failed' };
const MOCK_WITHDRAW_FAILED_TOAST = { type: 'withdraw-failed' };
const MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE =
  TransactionType.membershipSubscription;

// 'key' in options is used instead of destructuring defaults so that
// an explicit { vaultConfig: undefined } is treated as "use undefined",
// not "use the default" (JS destructuring defaults apply for undefined values).
interface SelectorOptions {
  vaultConfig?: typeof MOCK_VAULT_CONFIG | undefined;
  primaryMoneyAccount?: typeof MOCK_MONEY_ACCOUNT | undefined;
  recipient?: string | undefined;
}

function setupSelectors(options: SelectorOptions = {}) {
  const vaultConfig =
    'vaultConfig' in options ? options.vaultConfig : MOCK_VAULT_CONFIG;
  const primaryMoneyAccount =
    'primaryMoneyAccount' in options
      ? options.primaryMoneyAccount
      : MOCK_MONEY_ACCOUNT;
  const recipient = 'recipient' in options ? options.recipient : MOCK_RECIPIENT;
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectMoneyAccountVaultConfig) return vaultConfig;
    if (selector === selectPrimaryMoneyAccount) return primaryMoneyAccount;
    if (selector === selectSelectedAccountGroupEvmInternalAccount) {
      return recipient ? { address: recipient } : null;
    }
    // Invoke inline selectors so module-level mocks resolve correctly.
    if (typeof selector === 'function') return selector(undefined);
    return undefined;
  });
}

describe('useMoneyAccountDeposit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDepositPrefillEnabled(false);
    mockIsUserRejectedError.mockReturnValue(false);
    mockUseNavigation.mockReturnValue({ goBack: mockGoBack } as never);
    mockGetCurrentRoute.mockReturnValue({
      name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
    } as never);
    mockDepositFailed.mockReturnValue(MOCK_DEPOSIT_FAILED_TOAST);
    mockWithdrawFailed.mockReturnValue(MOCK_WITHDRAW_FAILED_TOAST);
    mockUseMoneyToasts.mockReturnValue({
      showToast: mockShowToast,
      closeToast: jest.fn(),
      MoneyToastOptions: {
        deposit: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: mockDepositFailed,
          declined: jest.fn(),
        },
        withdraw: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: mockWithdrawFailed,
        },
        send: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: jest.fn(),
        },
        rescue: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: jest.fn(),
        },
      },
    });
    global.requestAnimationFrame = jest.fn((callback) => {
      callback(0);
      return 0;
    });
    setupSelectors();
    mockAssertMoneyAccountAccessible.mockImplementation(() => undefined);
    mockUseMoneyAccountAvailability.mockReturnValue({
      accessBlockReason: undefined,
      isMoneyAccountAccessible: true,
      assertMoneyAccountAccessible: mockAssertMoneyAccountAccessible,
    });
    mockGetProviderByChainId.mockReturnValue(MOCK_PROVIDER);
    mockFindNetworkClientIdByChainId.mockReturnValue('arbitrum-one');
    mockGetMoneyAccountDepositAssetAddress.mockReturnValue('0xmusd' as Hex);
    mockBuildDepositBatch.mockResolvedValue({
      approveTx: {
        params: {
          to: '0xtoken' as Hex,
          data: '0xapprove' as Hex,
          value: '0x0' as Hex,
        },
        type: 'tokenMethodApprove' as never,
      },
      depositTx: {
        params: {
          to: '0xteller' as Hex,
          data: '0xdeposit' as Hex,
          value: '0x0' as Hex,
        },
        type: 'moneyAccountDeposit' as never,
      },
    });
    transactionControllerState.transactions = [];
    mockAddTransactionBatch.mockImplementation(async (args) => {
      markBatchReady(args.batchId as Hex);
      return {} as never;
    });
  });

  it('throws when vault config is missing', async () => {
    setupSelectors({ vaultConfig: undefined });
    const onDepositSetupFailure = jest.fn();

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await expect(
      act(async () => {
        await result.current.initiateDeposit({ onDepositSetupFailure });
      }),
    ).rejects.toThrow('Missing vault config');

    expect(mockBuildDepositBatch).not.toHaveBeenCalled();
    expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
    expect(onDepositSetupFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        message: '[Money Account] Missing vault config',
      }),
    );
  });

  it.each([
    ['feature disabled', 'feature_disabled'],
    ['geo-blocked', 'geo_blocked'],
  ] as const)(
    'rejects a deposit when Money is %s before navigation or submission',
    async (_label, reason) => {
      mockAssertMoneyAccountAccessible.mockImplementation(() => {
        throw Object.assign(new Error('Money account access blocked'), {
          reason,
        });
      });
      mockUseMoneyAccountAvailability.mockReturnValue({
        accessBlockReason: reason,
        isMoneyAccountAccessible: false,
        assertMoneyAccountAccessible: mockAssertMoneyAccountAccessible,
      });

      const { result } = renderHook(() => useMoneyAccountDeposit());

      await expect(
        act(async () => {
          await result.current.initiateDeposit();
        }),
      ).rejects.toMatchObject({ reason });

      expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
      expect(mockBuildDepositBatch).not.toHaveBeenCalled();
      expect(mockAddTransactionBatch).not.toHaveBeenCalled();
    },
  );

  it('throws when the primary money account is missing', async () => {
    setupSelectors({ primaryMoneyAccount: undefined });
    const onDepositSetupFailure = jest.fn();

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await expect(
      act(async () => {
        await result.current.initiateDeposit({ onDepositSetupFailure });
      }),
    ).rejects.toThrow('Missing money account address');

    expect(mockBuildDepositBatch).not.toHaveBeenCalled();
    expect(mockAddTransactionBatch).not.toHaveBeenCalled();
    expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(onDepositSetupFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        message: '[Money Account] Missing money account address',
      }),
    );
  });

  it('throws when provider is unavailable', async () => {
    mockGetProviderByChainId.mockReturnValue(undefined as never);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await expect(
      act(async () => {
        await result.current.initiateDeposit();
      }),
    ).rejects.toThrow('No provider available');

    expect(mockBuildDepositBatch).not.toHaveBeenCalled();
  });

  it('builds deposit batch, navigates, and submits transaction', async () => {
    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit();
    });

    expect(mockBuildDepositBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: BigInt(0),
        chainId: MOCK_VAULT_CONFIG.chainId,
        boringVault: MOCK_VAULT_CONFIG.boringVault,
        initialiseWithoutData: true,
      }),
    );

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: undefined,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: undefined,
      loader: ConfirmationLoader.AdvancedCustomAmount,
      preferredPaymentToken: undefined,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
    expect(
      getNavigateToConfirmation().mock.invocationCallOrder[0],
    ).toBeLessThan(mockBuildDepositBatch.mock.invocationCallOrder[0]);

    expect(mockAddTransactionBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        from: MOCK_MONEY_ACCOUNT.address,
        networkClientId: 'arbitrum-one',
        origin: ORIGIN_METAMASK,
        disableHook: true,
        disableSequential: true,
        disableUpgrade: true,
        skipInitialGasEstimate: true,
      }),
    );
    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Money Deposit Confirmation Setup',
        op: 'money.confirmation_setup',
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Money Deposit Confirmation Setup',
        data: { success: true, outcome: 'ready' },
      }),
    );
  });

  it('forwards explicit amount and uses prefill loader without balance prefill enabled', async () => {
    mockDepositPrefillEnabled(false);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({ amount: '5' });
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: '5',
      autoSelectFiatPayment: undefined,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: undefined,
      loader: ConfirmationLoader.PrefillCustomAmount,
      preferredPaymentToken: undefined,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
    expect(mockBuildDepositBatch).toHaveBeenCalledWith(
      expect.objectContaining({ amount: BigInt(0) }),
    );
  });

  it('passes launchedFrom to navigateToConfirmation so it can pick the landing screen', async () => {
    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({
        launchedFrom: 'rewards' as ConfirmationLaunchSource,
      });
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: undefined,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: 'rewards',
      loader: ConfirmationLoader.AdvancedCustomAmount,
      preferredPaymentToken: undefined,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
  });

  it('keeps a zero initial amount on the editable amount loader', async () => {
    mockDepositPrefillEnabled(true);
    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({ amount: '0' });
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: '0',
        loader: ConfirmationLoader.AdvancedCustomAmount,
      }),
    );
  });

  it('passes autoSelectFiatPayment to navigateToConfirmation', async () => {
    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({ autoSelectFiatPayment: true });
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: true,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: undefined,
      loader: ConfirmationLoader.AdvancedCustomAmount,
      preferredPaymentToken: undefined,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
  });

  it('pre-generates a batchId, registers intent before the await, and forwards preferredPaymentToken', async () => {
    const preferredPaymentToken = {
      address: '0xaca92e438df0b2401ff60da7e4337b687a2435da' as Hex,
      chainId: '0x1' as Hex,
    };

    let observedBatchId: string | undefined;
    let intentAtCallTime: ReturnType<typeof getMoneyAccountDepositIntent>;
    mockAddTransactionBatch.mockImplementationOnce(async (args) => {
      observedBatchId = (args as { batchId: string }).batchId;
      intentAtCallTime = getMoneyAccountDepositIntent(observedBatchId);
      return {} as never;
    });

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({
        preferredPaymentToken,
        intent: 'addMusd',
      });
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: undefined,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: undefined,
      depositIntent: 'addMusd',
      loader: ConfirmationLoader.PrefillCustomAmount,
      preferredPaymentToken,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
    expect(observedBatchId).toMatch(/^0x[0-9a-f]+$/);
    expect(intentAtCallTime).toBe('addMusd');
    clearMoneyAccountDepositIntent(observedBatchId);
  });

  it('forwards a caller-provided batchId to addTransactionBatch', async () => {
    const batchId =
      '0x1111111111111111111111111111111111111111111111111111111111111111' as Hex;

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({ batchId });
    });

    expect(mockAddTransactionBatch).toHaveBeenCalledWith(
      expect.objectContaining({ batchId }),
    );
  });

  it('uses PrefillCustomAmount loader when deposit prefill is enabled', async () => {
    mockDepositPrefillEnabled(true);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit();
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: undefined,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: undefined,
      loader: ConfirmationLoader.PrefillCustomAmount,
      preferredPaymentToken: undefined,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
  });

  it.each([
    TransactionType.moneyAccountDeposit,
    MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
  ])(
    'forwards %s through the explicit transactionType option',
    async (transactionType) => {
      const { result } = renderHook(() => useMoneyAccountDeposit());

      await act(async () => {
        await result.current.initiateDeposit({
          transactionType,
        });
      });

      expect(mockAddTransactionBatch).toHaveBeenCalledWith(
        expect.objectContaining({
          transactions: [
            expect.objectContaining({ type: 'tokenMethodApprove' }),
            expect.objectContaining({ type: transactionType }),
          ],
        }),
      );
    },
  );

  it('uses AdvancedCustomAmount loader when deposit prefill is disabled', async () => {
    mockDepositPrefillEnabled(false);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit();
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: undefined,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: undefined,
      loader: ConfirmationLoader.AdvancedCustomAmount,
      preferredPaymentToken: undefined,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
  });

  it('uses AdvancedCustomAmount loader for card intent even when prefill is enabled', async () => {
    mockDepositPrefillEnabled((intent) => intent !== 'card');

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({
        autoSelectFiatPayment: true,
        intent: 'card',
      });
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: true,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: undefined,
      depositIntent: 'card',
      loader: ConfirmationLoader.AdvancedCustomAmount,
      preferredPaymentToken: undefined,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
  });

  it('registers no intent when omitted, leaving it to be derived from the transaction', async () => {
    let observedBatchId: string | undefined;
    mockAddTransactionBatch.mockImplementationOnce(async (args) => {
      observedBatchId = (args as { batchId: string }).batchId;
      return {} as never;
    });

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit();
    });

    expect(getMoneyAccountDepositIntent(observedBatchId)).toBeUndefined();
    clearMoneyAccountDepositIntent(observedBatchId);
  });

  it('clears the registered intent if addTransactionBatch throws', async () => {
    let observedBatchId: string | undefined;
    const txError = new Error('batch submission failed');
    mockAddTransactionBatch.mockImplementationOnce(async (args) => {
      observedBatchId = (args as { batchId: string }).batchId;
      throw txError;
    });

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current
        .initiateDeposit({ intent: 'addMusd' })
        .catch(() => undefined);
    });

    expect(observedBatchId).toMatch(/^0x[0-9a-f]+$/);
    expect(getMoneyAccountDepositIntent(observedBatchId)).toBeUndefined();
  });

  it.each(['build', 'add'] as const)(
    'targets the root modal on %s failure without going back in the caller stack',
    async (failureStage) => {
      const error = new Error('deposit setup failed');
      if (failureStage === 'build') {
        mockBuildDepositBatch.mockRejectedValueOnce(error);
      } else {
        mockAddTransactionBatch.mockRejectedValueOnce(error);
      }
      mockGetCurrentRoute.mockReturnValue({
        key: 'confirmation-modal',
        name: Routes.CONFIRMATION_REQUEST_MODAL,
      });
      const { result } = renderHook(() => useMoneyAccountDeposit());

      await act(async () => {
        await expect(
          result.current.initiateDeposit({ forceBottomSheet: true }),
        ).rejects.toBe(error);
      });

      expect(NavigationService.navigation.goBack).toHaveBeenCalledTimes(1);
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockShowToast).toHaveBeenCalledWith(MOCK_DEPOSIT_FAILED_TOAST);
    },
  );

  it('does not dismiss another route when forced-sheet setup fails', async () => {
    const error = new Error('deposit setup failed');
    mockBuildDepositBatch.mockRejectedValueOnce(error);
    mockGetCurrentRoute.mockReturnValue({
      key: 'settings',
      name: Routes.SETTINGS_VIEW,
    });
    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await expect(
        result.current.initiateDeposit({ forceBottomSheet: true }),
      ).rejects.toBe(error);
    });

    expect(NavigationService.navigation.goBack).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('logs and rethrows when addTransactionBatch fails', async () => {
    const txError = new Error('batch submission failed');
    mockAddTransactionBatch.mockRejectedValue(txError);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    let caught: Error | undefined;
    await act(async () => {
      try {
        await result.current.initiateDeposit();
      } catch (error) {
        caught = error as Error;
      }
    });

    expect(caught).toBe(txError);
    expect(Logger.error).toHaveBeenCalledWith(
      txError,
      '[Money Account] Deposit setup failed',
    );
    expect(showDevErrorAlert).toHaveBeenCalledWith(
      '[Money Account] Deposit setup failed',
      txError,
    );
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockDepositFailed).toHaveBeenCalledWith({ intent: undefined });
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_DEPOSIT_FAILED_TOAST);
  });

  it('skips the generic failure toast and dev alert for a declined card', async () => {
    const declineError = new Error('MetaMask Pay: Fiat: Fiat order failed');
    mockAddTransactionBatch.mockRejectedValue(declineError);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    let caught: Error | undefined;
    await act(async () => {
      try {
        await result.current.initiateDeposit({ intent: 'card' });
      } catch (error) {
        caught = error as Error;
      }
    });

    expect(caught).toBe(declineError);
    expect(Logger.error).toHaveBeenCalledWith(
      declineError,
      '[Money Account] Deposit setup failed',
    );
    expect(mockDepositFailed).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(showDevErrorAlert).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  describe('confirmation load timeout', () => {
    const BATCH_ID = '0xbatch' as Hex;
    const TIMEOUT_ERROR = new Error(
      `[Money Account] Deposit confirmation did not load within ${DEPOSIT_CONFIRMATION_LOAD_TIMEOUT_MS}ms`,
    );
    const transactionControllerState = Engine.context.TransactionController
      .state as unknown as { transactions: { id?: string; batchId?: Hex }[] };
    const mockHasApprovalRequest = Engine.context.ApprovalController
      .hasRequest as jest.Mock;
    const mockSubscribe = Engine.controllerMessenger.subscribe as jest.Mock;
    const mockUnsubscribe = Engine.controllerMessenger.unsubscribe as jest.Mock;
    const mockRejectPendingApproval = Engine.rejectPendingApproval as jest.Mock;

    const startDepositAndReachTimeout = async (): Promise<{
      settled: Promise<{ error: Error | undefined }>;
    }> => {
      const { result } = renderHook(() => useMoneyAccountDeposit());
      const deposit = result.current.initiateDeposit({ batchId: BATCH_ID });
      const settled = deposit.then(
        () => ({ error: undefined }),
        (error: Error) => ({ error }),
      );

      await act(async () => {
        await jest.advanceTimersByTimeAsync(
          DEPOSIT_CONFIRMATION_LOAD_TIMEOUT_MS,
        );
      });

      return { settled };
    };

    const publishApprovalStateChange = (): void => {
      for (const [event, handler] of mockSubscribe.mock.calls) {
        if (event === 'ApprovalController:stateChange') {
          handler();
        }
      }
    };

    beforeEach(() => {
      jest.useFakeTimers();
      transactionControllerState.transactions = [];
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('backs out with a failure toast when the batch never reaches the transaction list', async () => {
      mockAddTransactionBatch.mockReturnValue(new Promise(() => undefined));

      await startDepositAndReachTimeout();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledWith(MOCK_DEPOSIT_FAILED_TOAST);
      expect(Logger.error).toHaveBeenCalledWith(
        TIMEOUT_ERROR,
        '[Money Account] Deposit setup failed',
      );
    });

    it('rejects the deposit with the timeout error even though the batch never settles', async () => {
      mockAddTransactionBatch.mockReturnValue(new Promise(() => undefined));

      const { settled } = await startDepositAndReachTimeout();
      const { error } = await settled;

      expect(error).toEqual(TIMEOUT_ERROR);
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Money Deposit Confirmation Setup',
          data: { success: false, outcome: 'timeout' },
        }),
      );
    });

    it('rejects the batch approval when it is requested after the timeout', async () => {
      mockAddTransactionBatch.mockReturnValue(new Promise(() => undefined));
      await startDepositAndReachTimeout();
      transactionControllerState.transactions = [
        { id: 'late-batch', batchId: BATCH_ID },
      ];
      mockHasApprovalRequest.mockReturnValue(true);

      publishApprovalStateChange();

      expect(mockRejectPendingApproval).toHaveBeenCalledWith(
        'late-batch',
        expect.objectContaining({ code: 4001 }),
        { ignoreMissing: true, logErrors: false },
      );
    });

    it('waits for the approval request before rejecting a late batch', async () => {
      mockAddTransactionBatch.mockReturnValue(new Promise(() => undefined));
      await startDepositAndReachTimeout();
      transactionControllerState.transactions = [
        { id: 'late-batch', batchId: BATCH_ID },
      ];
      mockHasApprovalRequest.mockReturnValue(false);

      publishApprovalStateChange();

      expect(mockRejectPendingApproval).not.toHaveBeenCalled();
    });

    it('stops watching for a late batch once the batch settles', async () => {
      let rejectBatch: (error: Error) => void = () => undefined;
      mockAddTransactionBatch.mockReturnValue(
        new Promise((_resolve, reject) => {
          rejectBatch = reject;
        }),
      );
      await startDepositAndReachTimeout();

      await act(async () => {
        rejectBatch(new Error('late failure'));
        await jest.advanceTimersByTimeAsync(0);
      });

      expect(mockUnsubscribe).toHaveBeenCalledWith(
        'ApprovalController:stateChange',
        expect.any(Function),
      );
    });

    it('does not add the batch when the timeout fires while it is being built', async () => {
      let resolveBuild: (
        batch: Awaited<ReturnType<typeof buildMoneyAccountDepositBatch>>,
      ) => void = () => undefined;
      mockBuildDepositBatch.mockReturnValue(
        new Promise((resolve) => {
          resolveBuild = resolve;
        }),
      );
      await startDepositAndReachTimeout();

      await act(async () => {
        resolveBuild({
          approveTx: { data: '0xapprove' as Hex, to: '0xmusd' as Hex },
          depositTx: { data: '0xdeposit' as Hex, to: '0xteller' as Hex },
        } as never);
        await jest.advanceTimersByTimeAsync(0);
      });

      expect(mockAddTransactionBatch).not.toHaveBeenCalled();
      expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    it('leaves the confirmation open when the batch is awaiting approval', async () => {
      mockAddTransactionBatch.mockReturnValue(new Promise(() => undefined));
      transactionControllerState.transactions = [{ batchId: BATCH_ID }];

      await startDepositAndReachTimeout();

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('reports the failure only once when the batch rejects after the timeout', async () => {
      let rejectBatch: (error: Error) => void = () => undefined;
      mockAddTransactionBatch.mockReturnValue(
        new Promise((_resolve, reject) => {
          rejectBatch = reject;
        }),
      );

      await startDepositAndReachTimeout();
      await act(async () => {
        rejectBatch(new Error('late failure'));
        await jest.advanceTimersByTimeAsync(0);
      });

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledTimes(1);
    });

    it('does not fire after the batch has already failed', async () => {
      mockAddTransactionBatch.mockRejectedValue(new Error('fast failure'));

      await startDepositAndReachTimeout();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledTimes(1);
    });
  });

  it('backs out and shows a failure toast when deposit batch building fails', async () => {
    const buildError = new Error('deposit batch build failed');
    const onDepositSetupFailure = jest.fn();
    mockBuildDepositBatch.mockRejectedValue(buildError);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    let caught: Error | undefined;
    await act(async () => {
      try {
        await result.current.initiateDeposit({
          intent: 'convert',
          onDepositSetupFailure,
        });
      } catch (error) {
        caught = error as Error;
      }
    });

    expect(caught).toBe(buildError);
    expect(mockBuildDepositBatch).toHaveBeenCalledTimes(1);
    expect(mockAddTransactionBatch).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockDepositFailed).toHaveBeenCalledWith({ intent: 'convert' });
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_DEPOSIT_FAILED_TOAST);
    expect(onDepositSetupFailure).not.toHaveBeenCalled();
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Money Deposit Confirmation Setup',
        data: expect.objectContaining({ success: false, outcome: 'error' }),
      }),
    );
  });

  it('does not navigate back when deposit confirmation is rejected', async () => {
    const rejectionError = providerErrors.userRejectedRequest();
    mockIsUserRejectedError.mockReturnValueOnce(true);
    mockAddTransactionBatch.mockRejectedValue(rejectionError);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.initiateDeposit();
      } catch (error) {
        caught = error;
      }
    });

    expect(caught).toBe(rejectionError);
    expect(mockIsUserRejectedError).toHaveBeenCalledWith(
      rejectionError,
      'User rejected the request.',
    );
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockDepositFailed).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(Logger.error).not.toHaveBeenCalled();
    expect(showDevErrorAlert).not.toHaveBeenCalled();
  });

  it('rethrows a Ledger device rejection without reporting an error', async () => {
    const ledgerRejection = createLedgerDeviceRejection();
    mockIsUserRejectedError.mockImplementation(actualIsUserRejectedError);
    mockAddTransactionBatch.mockRejectedValue(ledgerRejection);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.initiateDeposit();
      } catch (error) {
        caught = error;
      }
    });

    expect(caught).toBe(ledgerRejection);
    expect(Logger.error).not.toHaveBeenCalled();
    expect(showDevErrorAlert).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('forwards replaceConfirmation to confirmation navigation', async () => {
    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({ replaceConfirmation: true });
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: undefined,
      bottomSheetHeightPercentage: undefined,
      forceBottomSheet: undefined,
      launchedFrom: undefined,
      loader: ConfirmationLoader.AdvancedCustomAmount,
      preferredPaymentToken: undefined,
      replace: true,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
  });

  it('forwards forced bottom sheet options to confirmation navigation', async () => {
    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit({
        forceBottomSheet: true,
        bottomSheetHeightPercentage: 84,
      });
    });

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      amount: undefined,
      autoSelectFiatPayment: undefined,
      bottomSheetHeightPercentage: 84,
      forceBottomSheet: true,
      launchedFrom: undefined,
      loader: ConfirmationLoader.AdvancedCustomAmount,
      preferredPaymentToken: undefined,
      replace: undefined,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
  });

  it('backs out forced bottom sheet when deposit setup fails on the modal route', async () => {
    const buildError = new Error('deposit batch build failed');
    mockBuildDepositBatch.mockRejectedValue(buildError);
    mockGetCurrentRoute.mockReturnValue({
      name: Routes.CONFIRMATION_REQUEST_MODAL,
    } as never);

    const { result } = renderHook(() => useMoneyAccountDeposit());

    let caught: Error | undefined;
    await act(async () => {
      try {
        await result.current.initiateDeposit({ forceBottomSheet: true });
      } catch (error) {
        caught = error as Error;
      }
    });

    expect(caught).toBe(buildError);
    expect(NavigationService.navigation.goBack).toHaveBeenCalledTimes(1);
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockDepositFailed).toHaveBeenCalledWith({ intent: undefined });
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_DEPOSIT_FAILED_TOAST);
  });

  it('always sets skipInitialGasEstimate to true regardless of chain', async () => {
    setupSelectors({
      vaultConfig: { ...MOCK_VAULT_CONFIG, chainId: '0x8f' },
    });

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await act(async () => {
      await result.current.initiateDeposit();
    });

    expect(mockAddTransactionBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        isGasFeeSponsored: true,
        skipInitialGasEstimate: true,
      }),
    );
  });

  it('throws when networkClientId cannot be resolved', async () => {
    mockFindNetworkClientIdByChainId.mockReturnValue(
      undefined as unknown as string,
    );

    const { result } = renderHook(() => useMoneyAccountDeposit());

    await expect(
      act(async () => {
        await result.current.initiateDeposit();
      }),
    ).rejects.toThrow('Network client not found');

    expect(mockBuildDepositBatch).not.toHaveBeenCalled();
    expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
  });
});

describe('useMoneyAccountWithdrawal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsUserRejectedError.mockReturnValue(false);
    mockUseNavigation.mockReturnValue({ goBack: mockGoBack } as never);
    mockGetCurrentRoute.mockReturnValue({
      name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
    } as never);
    mockDepositFailed.mockReturnValue(MOCK_DEPOSIT_FAILED_TOAST);
    mockWithdrawFailed.mockReturnValue(MOCK_WITHDRAW_FAILED_TOAST);
    mockUseMoneyToasts.mockReturnValue({
      showToast: mockShowToast,
      closeToast: jest.fn(),
      MoneyToastOptions: {
        deposit: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: mockDepositFailed,
          declined: jest.fn(),
        },
        withdraw: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: mockWithdrawFailed,
        },
        send: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: jest.fn(),
        },
        rescue: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: jest.fn(),
        },
      },
    });
    global.requestAnimationFrame = jest.fn((callback) => {
      callback(0);
      return 0;
    });
    setupSelectors();
    mockAssertMoneyAccountAccessible.mockImplementation(() => undefined);
    mockUseMoneyAccountAvailability.mockReturnValue({
      accessBlockReason: undefined,
      isMoneyAccountAccessible: true,
      assertMoneyAccountAccessible: mockAssertMoneyAccountAccessible,
    });
    mockGetProviderByChainId.mockReturnValue(MOCK_PROVIDER);
    mockFindNetworkClientIdByChainId.mockReturnValue('arbitrum-one');
    mockBuildWithdrawBatch.mockResolvedValue({
      withdrawTx: {
        params: {
          to: '0xteller' as Hex,
          data: '0xwithdraw' as Hex,
          value: '0x0' as Hex,
        },
        type: 'moneyAccountWithdraw' as never,
      },
      transferTx: {
        params: {
          to: '0xusdc' as Hex,
          data: '0xtransfer' as Hex,
          value: '0x0' as Hex,
        },
        type: 'tokenMethodTransfer' as never,
      },
    });
    transactionControllerState.transactions = [];
    mockAddTransactionBatch.mockImplementation(async (args) => {
      markBatchReady(args.batchId as Hex);
      return {} as never;
    });
  });

  it('throws when vault config is missing', async () => {
    setupSelectors({ vaultConfig: undefined });
    mockGetCurrentRoute.mockReturnValue({ name: Routes.MONEY.HOME } as never);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    await expect(
      act(async () => {
        await result.current.initiateWithdrawal();
      }),
    ).rejects.toThrow('Missing vault config');

    expect(mockBuildWithdrawBatch).not.toHaveBeenCalled();
    expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_WITHDRAW_FAILED_TOAST);
  });

  it.each([
    ['feature disabled', 'feature_disabled'],
    ['geo-blocked', 'geo_blocked'],
  ] as const)(
    'rejects a withdrawal when Money is %s before navigation or submission',
    async (_label, reason) => {
      mockAssertMoneyAccountAccessible.mockImplementation(() => {
        throw Object.assign(new Error('Money account access blocked'), {
          reason,
        });
      });
      mockUseMoneyAccountAvailability.mockReturnValue({
        accessBlockReason: reason,
        isMoneyAccountAccessible: false,
        assertMoneyAccountAccessible: mockAssertMoneyAccountAccessible,
      });

      const { result } = renderHook(() => useMoneyAccountWithdrawal());

      await expect(
        act(async () => {
          await result.current.initiateWithdrawal();
        }),
      ).rejects.toMatchObject({ reason });

      expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
      expect(mockBuildWithdrawBatch).not.toHaveBeenCalled();
      expect(mockAddTransactionBatch).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    },
  );

  it('throws when the primary money account is missing', async () => {
    setupSelectors({ primaryMoneyAccount: undefined });
    mockGetCurrentRoute.mockReturnValue({ name: Routes.MONEY.HOME } as never);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    await expect(
      act(async () => {
        await result.current.initiateWithdrawal();
      }),
    ).rejects.toThrow('Missing money account address');

    expect(mockBuildWithdrawBatch).not.toHaveBeenCalled();
    expect(mockAddTransactionBatch).not.toHaveBeenCalled();
    expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_WITHDRAW_FAILED_TOAST);
  });

  it('throws when recipient EVM address is missing', async () => {
    setupSelectors({ recipient: undefined });
    mockGetCurrentRoute.mockReturnValue({ name: Routes.MONEY.HOME } as never);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    await expect(
      act(async () => {
        await result.current.initiateWithdrawal();
      }),
    ).rejects.toThrow('Missing recipient EVM address');

    expect(mockBuildWithdrawBatch).not.toHaveBeenCalled();
    expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_WITHDRAW_FAILED_TOAST);
  });

  it('throws when provider is unavailable', async () => {
    mockGetProviderByChainId.mockReturnValue(undefined as never);
    mockGetCurrentRoute.mockReturnValue({ name: Routes.MONEY.HOME } as never);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    await expect(
      act(async () => {
        await result.current.initiateWithdrawal();
      }),
    ).rejects.toThrow('No provider available');

    expect(mockBuildWithdrawBatch).not.toHaveBeenCalled();
    expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_WITHDRAW_FAILED_TOAST);
  });

  it('builds withdraw batch, navigates, and submits transaction batch', async () => {
    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    await act(async () => {
      await result.current.initiateWithdrawal();
    });

    // Hook calls the builder with a placeholder amount of 0n; MM Pay rewrites
    // the calldata via `updateMoneyAccountWithdrawTokenAmount` once the user
    // picks an amount on the confirmation screen.
    expect(mockBuildWithdrawBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: BigInt(0),
        chainId: MOCK_VAULT_CONFIG.chainId,
        tellerAddress: MOCK_VAULT_CONFIG.tellerAddress,
        accountantAddress: MOCK_VAULT_CONFIG.accountantAddress,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT.address,
        recipient: MOCK_RECIPIENT,
      }),
    );

    expect(getNavigateToConfirmation()).toHaveBeenCalledWith({
      loader: ConfirmationLoader.AdvancedCustomAmount,
      stack: Routes.MONEY.CONFIRMATIONS_ROOT,
    });
    expect(
      getNavigateToConfirmation().mock.invocationCallOrder[0],
    ).toBeLessThan(mockBuildWithdrawBatch.mock.invocationCallOrder[0]);

    expect(mockAddTransactionBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        from: MOCK_MONEY_ACCOUNT.address,
        networkClientId: 'arbitrum-one',
        origin: ORIGIN_METAMASK,
        disableHook: true,
        disableSequential: true,
        disableUpgrade: true,
        transactions: [
          expect.objectContaining({ type: 'moneyAccountWithdraw' }),
          expect.objectContaining({ type: 'tokenMethodTransfer' }),
        ],
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Money Withdraw Confirmation Setup',
        data: { success: true, outcome: 'ready' },
      }),
    );
  });

  it('sets isGasFeeSponsored to true when vault chain is Monad', async () => {
    setupSelectors({
      vaultConfig: { ...MOCK_VAULT_CONFIG, chainId: '0x8f' },
    });

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    await act(async () => {
      await result.current.initiateWithdrawal();
    });

    expect(mockAddTransactionBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        isGasFeeSponsored: true,
        skipInitialGasEstimate: true,
      }),
    );
  });

  it('sets isGasFeeSponsored to false but skipInitialGasEstimate to true when vault chain is not Monad', async () => {
    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    await act(async () => {
      await result.current.initiateWithdrawal();
    });

    expect(mockAddTransactionBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        isGasFeeSponsored: false,
        skipInitialGasEstimate: true,
      }),
    );
  });

  it('logs and rethrows when addTransactionBatch fails', async () => {
    const txError = new Error('batch failed');
    mockAddTransactionBatch.mockRejectedValue(txError);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    let caught: Error | undefined;
    await act(async () => {
      try {
        await result.current.initiateWithdrawal();
      } catch (error) {
        caught = error as Error;
      }
    });

    expect(caught).toBe(txError);
    expect(Logger.error).toHaveBeenCalledWith(
      txError,
      '[Money Account] Withdrawal transaction failed',
    );
    expect(showDevErrorAlert).toHaveBeenCalledWith(
      '[Money Account] Withdrawal transaction failed',
      txError,
    );
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockWithdrawFailed).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_WITHDRAW_FAILED_TOAST);
  });

  it('backs out and shows a failure toast when withdrawal batch building fails', async () => {
    const buildError = new Error('withdrawal batch build failed');
    mockBuildWithdrawBatch.mockRejectedValue(buildError);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    let caught: Error | undefined;
    await act(async () => {
      try {
        await result.current.initiateWithdrawal();
      } catch (error) {
        caught = error as Error;
      }
    });

    expect(caught).toBe(buildError);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockWithdrawFailed).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_WITHDRAW_FAILED_TOAST);
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Money Withdraw Confirmation Setup',
        data: expect.objectContaining({ success: false, outcome: 'error' }),
      }),
    );
  });

  it('does not navigate back when withdrawal confirmation is rejected', async () => {
    const rejectionError = providerErrors.userRejectedRequest();
    mockIsUserRejectedError.mockReturnValueOnce(true);
    mockAddTransactionBatch.mockRejectedValue(rejectionError);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.initiateWithdrawal();
      } catch (error) {
        caught = error;
      }
    });

    expect(caught).toBe(rejectionError);
    expect(mockIsUserRejectedError).toHaveBeenCalledWith(
      rejectionError,
      'User rejected the request.',
    );
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockWithdrawFailed).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(Logger.error).not.toHaveBeenCalled();
    expect(showDevErrorAlert).not.toHaveBeenCalled();
  });

  it('rethrows a Ledger device rejection without reporting an error', async () => {
    const ledgerRejection = createLedgerDeviceRejection();
    mockIsUserRejectedError.mockImplementation(actualIsUserRejectedError);
    mockAddTransactionBatch.mockRejectedValue(ledgerRejection);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.initiateWithdrawal();
      } catch (error) {
        caught = error;
      }
    });

    expect(caught).toBe(ledgerRejection);
    expect(Logger.error).not.toHaveBeenCalled();
    expect(showDevErrorAlert).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('throws when networkClientId cannot be resolved', async () => {
    mockFindNetworkClientIdByChainId.mockReturnValue(
      undefined as unknown as string,
    );
    mockGetCurrentRoute.mockReturnValue({ name: Routes.MONEY.HOME } as never);

    const { result } = renderHook(() => useMoneyAccountWithdrawal());

    await expect(
      act(async () => {
        await result.current.initiateWithdrawal();
      }),
    ).rejects.toThrow('Network client not found');

    expect(mockBuildWithdrawBatch).not.toHaveBeenCalled();
    expect(getNavigateToConfirmation()).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith(MOCK_WITHDRAW_FAILED_TOAST);
  });
});
