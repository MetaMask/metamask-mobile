import '../../../../../../tests/component-view/mocks';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Clipboard from '@react-native-clipboard/clipboard';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import {
  createComponentViewQueryClient,
  getRouteProbeTestId,
} from '../../../../../../tests/component-view/render';
import { renderPredictDepositScreen as renderDeposit } from '../../../../../../tests/component-view/renderers/predictNext';
import { KalshiOnboardingTestIds } from '../../../KYC/Kalshi/KalshiOnboarding.testIds';
import {
  configurePredictNextCatalog,
  messengerCall,
  mockPredictNextMessenger,
  resetPredictNextCatalog,
  routeControllerMessengerEventsTo,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { strings } from '../../../../../../locales/i18n';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../../config/depositEnvironment';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';
import { PredictError, PredictErrorCode } from '../../errors';
import {
  clearAllSessionDepositTransfers,
  depositTransferRequestId,
} from '../../funding';
import {
  DEPOSIT_TEST_SUBJECT,
  depositTestFeatureFlags,
  signTestDeposit,
} from '../../funding/deposit/depositSignature.testUtils';
import { makeDepositTransferTx } from '../../funding/deposit/testUtils';
import { PredictNextRoutes } from '../../navigation/routes';
import { marketDataQueries } from '../../queries/marketDataQueries';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
} from '../../types';
import { PredictDepositScreenTestIds as TestIds } from './PredictDepositScreen.testIds';

const USDC = BASE_DEPOSIT_NETWORK.usdc.address;
const DEPOSIT_ADDRESS: PredictHex =
  '0x1111111111111111111111111111111111111111';
const TX_HASH: PredictHex = `0x${'ab'.repeat(32)}`;
/** `transfer(DEPOSIT_ADDRESS, 25000000)`: $25.00 in USDC base units. */
const TRANSFER_25_USDC = `0xa9059cbb${DEPOSIT_ADDRESS.slice(2).padStart(
  64,
  '0',
)}${(25_000_000).toString(16).padStart(64, '0')}`;

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

const minutesFromNow = (minutes: number): PredictTimestamp =>
  new Date(Date.now() + minutes * 60_000).toISOString() as PredictTimestamp;

const makeDeposit = ({
  operationId = 'op-1',
  amount = '25.00',
  planAmount = amount,
  planExpiresAt = minutesFromNow(10),
  createdAt = new Date().toISOString() as PredictTimestamp,
  status = 'awaiting_transfer',
  withPlan = true,
  network = BASE_DEPOSIT_NETWORK,
  signed = true,
}: {
  operationId?: string;
  amount?: string;
  planAmount?: string;
  planExpiresAt?: PredictTimestamp;
  createdAt?: PredictTimestamp;
  status?: PredictDepositOperation['status'];
  withPlan?: boolean;
  network?: typeof BASE_DEPOSIT_NETWORK;
  signed?: boolean;
} = {}): PredictDepositOperation => {
  const deposit: PredictDepositOperation = {
    operationId: operationId as PredictEntityId,
    status,
    amount: amount as PredictAmount,
    chainId: network.chainId,
    tokenContract: network.usdc.address,
    depositAddress: DEPOSIT_ADDRESS,
    planExpiresAt,
    txHash: null,
    createdAt,
    next: withPlan
      ? {
          kind: 'wallet_transfer',
          chainId: network.chainId,
          tokenContract: network.usdc.address,
          amount: planAmount as PredictAmount,
          depositAddress: DEPOSIT_ADDRESS,
          planExpiresAt,
        }
      : { kind: 'wait' },
  };
  return signed ? signTestDeposit(deposit) : deposit;
};

const renderPredictDepositScreen = (
  params: Parameters<typeof renderDeposit>[0],
  options?: Parameters<typeof renderDeposit>[1],
) =>
  renderDeposit(params, {
    remoteFeatureFlags: depositTestFeatureFlags,
    ...options,
  });

type Handler = (...params: never[]) => unknown;

/** Answers the funding routes; every other action resolves to nothing. */
const mockFunding = (handlers: Record<string, Handler>): void => {
  mockPredictNextMessenger((action, ...params) => {
    if (handlers[action]) {
      return handlers[action](...params);
    }
    if (action === 'AuthenticationController:getSessionProfile') {
      return Promise.resolve({ canonicalProfileId: DEPOSIT_TEST_SUBJECT });
    }
    return Promise.resolve(undefined);
  });
};

const conflictWith = ({ operationId }: PredictDepositOperation) =>
  PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS, {
    metadata: { depositOperationId: operationId },
  });

const openDepositRoutes = (deposit: PredictDepositOperation) => ({
  'PredictFundingService:prepareDeposit': async () => {
    throw conflictWith(deposit);
  },
  'PredictFundingService:getDeposit': async () => deposit,
});

const mockUsdcBalance = (baseUnits: string): void => {
  jest
    .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
    .mockReturnValue('base-mainnet' as never);
  jest
    .mocked(Engine.context.AssetsContractController.getERC20BalanceOf)
    .mockResolvedValue({ toString: () => baseUnits } as never);
};

/** The wallet submits the transfer it was given and answers `result`. */
const mockWallet = (result: () => Promise<string>): void => {
  jest
    .mocked(Engine.context.TransactionController.addTransaction)
    .mockImplementation(
      async (txParams, options) =>
        ({
          result: result(),
          transactionMeta: {
            id: 'tx-1',
            chainId: '0x2105',
            txParams,
            requestId: options?.requestId,
          },
        }) as never,
    );
};

const typeAmount = async (
  view: ReturnType<typeof renderPredictDepositScreen>,
  keys: string,
  readyTestId: string = TestIds.BALANCE,
): Promise<void> => {
  await view.findByTestId(readyTestId);
  for (const key of keys) {
    fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY(key)));
  }
};

const addFunds = async (
  view: ReturnType<typeof renderPredictDepositScreen>,
): Promise<void> => {
  fireEvent.press(view.getByTestId(TestIds.CONTINUE));
  await act(async () => {
    fireEvent.press(view.getByTestId(TestIds.ADD_FUNDS));
  });
};

/**
 * Stands in for what kyc-api answers when a refusal asks for the Kalshi step.
 * The screen reads that live answer, not the cached step the Home banner
 * published to Redux, so the test seeds the controller.
 */
const answerKalshiStep = (answer: {
  step: KycStepObject;
  status: KycStepStatus;
  reasons?: string[];
}) => {
  const controller = Engine.context.VendorOnboardingController as unknown as {
    state: unknown;
    refreshStep: jest.Mock;
  };
  controller.state = {
    vendors: {
      kalshi: { reasons: [], ...answer, mfaCompleted: true },
    },
  };
  controller.refreshStep.mockResolvedValue(answer.step);
};

const calledActions = (): unknown[] =>
  jest
    .mocked(Engine.controllerMessenger.call)
    .mock.calls.map(([action]) => action);

describe('PredictDepositScreen', () => {
  let announceForAccessibility: jest.SpyInstance;
  const originalApprovalController = Engine.context.ApprovalController;

  beforeEach(() => {
    jest.clearAllMocks();
    resetPredictNextCatalog();
    clearAllSessionDepositTransfers();
    Engine.context.TransactionController.state.transactions = [];
    Engine.context.ApprovalController = {
      ...(originalApprovalController ?? {}),
      rejectRequest: jest.fn(),
    } as never;
    announceForAccessibility = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    // Whatever kyc-api answered belongs to the test that asked for it.
    delete (
      Engine.context.VendorOnboardingController as unknown as {
        state?: unknown;
      }
    ).state;
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    mockUsdcBalance('100000000');
  });

  afterEach(() => {
    resetPredictNextCatalog();
    clearAllSessionDepositTransfers();
    Engine.context.TransactionController.state.transactions = [];
    if (originalApprovalController) {
      Engine.context.ApprovalController = originalApprovalController;
    } else {
      delete (Engine.context as Record<string, unknown>).ApprovalController;
    }
    announceForAccessibility.mockRestore();
    netInfoMock.__resetMockNetInfo();
    jest.restoreAllMocks();
  });

  it('pays the checked Funding Plan with a USDC transfer and reports its hash', async () => {
    const prepareDeposit = jest.fn(async () => makeDeposit());
    const reportDepositTransfer = jest.fn(async () =>
      makeDeposit({ status: 'processing' }),
    );
    mockFunding({
      'PredictFundingService:prepareDeposit': prepareDeposit,
      'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
    });
    mockWallet(async () => TX_HASH);
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    expect(await view.findByTestId(TestIds.BALANCE)).toHaveTextContent(
      strings('predict_next.deposit.available', { amount: '100.00' }),
    );
    expect(view.getByTestId(TestIds.PAY_WITH)).toHaveTextContent(
      /USDC on Base/u,
    );
    await typeAmount(view, '25');
    expect(view.getByTestId(TestIds.AMOUNT)).toHaveTextContent('$25');
    await addFunds(view);

    expect(await view.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
    expect(
      view.getByText(
        strings('predict_next.deposit.processing_description', {
          amount: '$25.00',
        }),
      ),
    ).toBeOnTheScreen();
    expect(prepareDeposit).toHaveBeenCalledWith(
      KALSHI_VENUE_ID,
      {
        amount: '25.00',
        clientOperationId: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
        ),
      },
      { kind: 'user-approved' },
    );
    expect(
      Engine.context.TransactionController.addTransaction,
    ).toHaveBeenCalledWith(
      {
        from: '0x0000000000000000000000000000000000000001',
        to: USDC,
        data: TRANSFER_25_USDC,
        value: '0x0',
      },
      expect.objectContaining({
        networkClientId: 'base-mainnet',
        type: TransactionType.tokenMethodTransfer,
      }),
    );
    expect(reportDepositTransfer).toHaveBeenCalledWith(
      KALSHI_VENUE_ID,
      'op-1',
      { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
    );

    fireEvent.press(view.getByTestId(TestIds.DONE));
    expect(
      await view.findByTestId(getRouteProbeTestId(PredictNextRoutes.HOME)),
    ).toBeOnTheScreen();
  });

  describe('catalog environment resolution', () => {
    it.each(['base_required', 'wallet_required', 'reopen_pay'] as const)(
      'explains %s on the production fallback before signing',
      async (reason) => {
        configurePredictNextCatalog('pending');
        if (reason === 'base_required') {
          jest
            .mocked(
              Engine.context.NetworkController.findNetworkClientIdByChainId,
            )
            .mockReturnValue('');
        }
        const queryClient = createComponentViewQueryClient();
        const view = renderPredictDepositScreen(
          { venueId: KALSHI_VENUE_ID, payFallback: true },
          { queryClient, withoutWallet: reason === 'wallet_required' },
        );
        await view.findByTestId(TestIds.BALANCE_LOADING);
        await act(async () => {
          queryClient.setQueryData(
            marketDataQueries.getVenueCatalog(KALSHI_VENUE_ID).queryKey,
            { ...KALSHI_STATIC_VENUE_CATALOG, environment: 'production' },
          );
        });
        await waitFor(() =>
          expect(view.getByTestId(TestIds.ALERT)).toHaveTextContent(
            strings(`predict_next.deposit.${reason}`),
          ),
        );
        fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('2')));
        expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();
        fireEvent.press(view.getByTestId(TestIds.CONTINUE));
        expect(view.queryByTestId(TestIds.ADD_FUNDS)).not.toBeOnTheScreen();
        expect(calledActions()).not.toContain(
          'PredictFundingService:prepareDeposit',
        );
      },
    );
    it('uses Base Sepolia and simulated transfer in sandbox without checking USDC balance', async () => {
      mockUsdcBalance('0');
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'sandbox',
      });
      const reportDepositTransfer = jest.fn(async () =>
        makeDeposit({
          status: 'processing',
          network: BASE_SEPOLIA_DEPOSIT_NETWORK,
        }),
      );
      mockFunding({
        'PredictFundingService:prepareDeposit': async () =>
          makeDeposit({ network: BASE_SEPOLIA_DEPOSIT_NETWORK }),
        'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
      });

      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      expect(
        await view.findByTestId(TestIds.SIMULATED_CAPTION),
      ).toHaveTextContent(strings('predict_next.deposit.simulated_sandbox'));
      expect(view.getByTestId(TestIds.PAY_WITH)).toHaveTextContent(
        /USDC on Base Sepolia/u,
      );
      expect(
        Engine.context.AssetsContractController.getERC20BalanceOf,
      ).not.toHaveBeenCalled();

      await typeAmount(view, '25', TestIds.SIMULATED_CAPTION);
      expect(view.queryByTestId(TestIds.ALERT)).not.toBeOnTheScreen();
      expect(view.getByTestId(TestIds.CONTINUE)).toBeEnabled();

      await addFunds(view);

      expect(await view.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
      expect(
        Engine.context.TransactionController.addTransaction,
      ).not.toHaveBeenCalled();
      expect(reportDepositTransfer).toHaveBeenCalledWith(
        KALSHI_VENUE_ID,
        'op-1',
        {
          txHash: expect.stringMatching(/^0x[0-9a-f]{64}$/u),
          chainId: BASE_SEPOLIA_DEPOSIT_NETWORK.chainId,
        },
      );
    });

    it('uses Base mainnet and wallet transfer in production', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'production',
      });
      const reportDepositTransfer = jest.fn(async () =>
        makeDeposit({ status: 'processing' }),
      );
      mockFunding({
        'PredictFundingService:prepareDeposit': async () => makeDeposit(),
        'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
      });
      mockWallet(async () => TX_HASH);

      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      expect(await view.findByTestId(TestIds.BALANCE)).toHaveTextContent(
        strings('predict_next.deposit.available', { amount: '100.00' }),
      );
      expect(view.getByTestId(TestIds.PAY_WITH)).toHaveTextContent(
        /USDC on Base$/u,
      );

      await typeAmount(view, '25');
      await addFunds(view);

      expect(await view.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
      expect(
        Engine.context.TransactionController.addTransaction,
      ).toHaveBeenCalledTimes(1);
      expect(reportDepositTransfer).toHaveBeenCalledWith(
        KALSHI_VENUE_ID,
        'op-1',
        { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
      );
    });

    it('disables Continue and hides Pay with while catalog is loading', async () => {
      configurePredictNextCatalog('pending');
      mockFunding({});

      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      expect(
        await view.findByTestId(TestIds.BALANCE_LOADING),
      ).toBeOnTheScreen();
      expect(view.queryByTestId(TestIds.PAY_WITH)).not.toBeOnTheScreen();

      fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('2')));
      fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('5')));
      expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();
      expect(
        Engine.context.AssetsContractController.getERC20BalanceOf,
      ).not.toHaveBeenCalled();
    });

    it('never flashes balance unavailable when catalog resolves from loading to production', async () => {
      let resolveCatalog: (value: unknown) => void = () => undefined;
      messengerCall.mockImplementation((action: string): unknown => {
        if (action === 'PredictMarketDataService:getVenueCatalog') {
          return new Promise((resolve) => {
            resolveCatalog = resolve;
          });
        }
        if (action === 'PredictOrderService:getRecovery') {
          return [];
        }
        return Promise.resolve(undefined);
      });
      let resolveBalance: (value: unknown) => void = () => undefined;
      jest
        .mocked(Engine.context.AssetsContractController.getERC20BalanceOf)
        .mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveBalance = resolve;
            }) as never,
        );

      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      expect(
        await view.findByTestId(TestIds.BALANCE_LOADING),
      ).toBeOnTheScreen();

      await act(async () => {
        resolveCatalog({
          ...KALSHI_STATIC_VENUE_CATALOG,
          environment: 'production',
        });
      });

      await waitFor(() => {
        expect(
          view.queryByText(strings('predict_next.deposit.balance_unavailable')),
        ).not.toBeOnTheScreen();
        expect(
          Engine.context.AssetsContractController.getERC20BalanceOf,
        ).toHaveBeenCalledTimes(1);
      });
      expect(view.getByTestId(TestIds.BALANCE_LOADING)).toBeOnTheScreen();

      await act(async () => {
        resolveBalance({ toString: () => '100000000' });
      });

      expect(await view.findByTestId(TestIds.BALANCE)).toHaveTextContent(
        strings('predict_next.deposit.available', { amount: '100.00' }),
      );
    });

    it('shows retryable alert on catalog error and recovers when retried', async () => {
      configurePredictNextCatalog(new Error('catalog failed'));
      mockFunding({});

      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      expect(await view.findByTestId(TestIds.ALERT)).toHaveTextContent(
        strings('predict_next.deposit.unavailable_error'),
      );
      expect(view.queryByTestId(TestIds.PAY_WITH)).not.toBeOnTheScreen();

      fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('2')));
      fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('5')));
      expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();

      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'production',
      });
      await act(async () => {
        fireEvent.press(view.getByTestId(TestIds.RETRY));
      });

      expect(await view.findByTestId(TestIds.BALANCE)).toHaveTextContent(
        strings('predict_next.deposit.available', { amount: '100.00' }),
      );
      expect(view.getByTestId(TestIds.CONTINUE)).toBeEnabled();
    });

    it('shows unavailable alert without retry when catalog is invalid', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'staging',
      });
      mockFunding({});

      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      expect(await view.findByTestId(TestIds.ALERT)).toHaveTextContent(
        strings('predict_next.deposit.unavailable'),
      );
      expect(view.queryByTestId(TestIds.RETRY)).not.toBeOnTheScreen();
      expect(view.queryByTestId(TestIds.PAY_WITH)).not.toBeOnTheScreen();
    });

    it('keeps a legacy catalog omitting environment unavailable so it cannot prepare a deposit', async () => {
      const { environment: _omitted, ...legacyCatalog } =
        KALSHI_STATIC_VENUE_CATALOG;
      configurePredictNextCatalog(legacyCatalog);
      const prepareDeposit = jest.fn(async () => makeDeposit());
      mockFunding({
        'PredictFundingService:prepareDeposit': prepareDeposit,
      });

      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      expect(await view.findByTestId(TestIds.ALERT)).toHaveTextContent(
        strings('predict_next.deposit.unavailable'),
      );
      expect(view.queryByTestId(TestIds.RETRY)).not.toBeOnTheScreen();
      expect(view.queryByTestId(TestIds.PAY_WITH)).not.toBeOnTheScreen();
      expect(
        Engine.context.AssetsContractController.getERC20BalanceOf,
      ).not.toHaveBeenCalled();

      fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('2')));
      fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('5')));
      expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();
      expect(prepareDeposit).not.toHaveBeenCalled();
    });

    it('reconciles a lost Base transfer report on Continue without cancelling when the catalog switches to sandbox', async () => {
      const queryClient = createComponentViewQueryClient();
      const openDeposit = makeDeposit({ amount: '25.00' });
      const prepareDeposit = jest
        .fn()
        .mockResolvedValueOnce(openDeposit)
        .mockRejectedValueOnce(conflictWith(openDeposit));
      const cancelDeposit = jest.fn(async () => ({
        ...openDeposit,
        status: 'cancelled',
        next: null,
      }));
      const reportDepositTransfer = jest
        .fn()
        .mockRejectedValueOnce(
          PredictError.from(PredictErrorCode.NETWORK_ERROR),
        )
        .mockResolvedValueOnce({ ...openDeposit, status: 'processing' });
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'production',
      });
      mockFunding({
        'PredictFundingService:prepareDeposit': prepareDeposit,
        'PredictFundingService:getDeposit': async () => openDeposit,
        'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
        'PredictFundingService:cancelDeposit': cancelDeposit,
      });
      jest
        .mocked(Engine.context.TransactionController.addTransaction)
        .mockImplementation(async (txParams, options) => {
          const meta = {
            id: 'tx-1',
            chainId: '0x2105',
            networkClientId: 'base-mainnet',
            status: TransactionStatus.submitted,
            hash: TX_HASH,
            time: Date.now(),
            type: TransactionType.tokenMethodTransfer,
            requestId: options?.requestId,
            txParams,
          } as TransactionMeta;
          Engine.context.TransactionController.state.transactions = [meta];
          return {
            result: Promise.resolve(TX_HASH),
            transactionMeta: meta,
          };
        });

      const firstView = renderPredictDepositScreen(
        { venueId: KALSHI_VENUE_ID },
        { queryClient },
      );
      await typeAmount(firstView, '25');
      await addFunds(firstView);
      expect(
        await firstView.findByTestId(TestIds.PROCESSING),
      ).toBeOnTheScreen();
      firstView.unmount();

      // Drop the in-session cache and switch the catalog to sandbox.
      clearAllSessionDepositTransfers();
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'sandbox',
      });
      queryClient.clear();

      const secondView = renderPredictDepositScreen(
        { venueId: KALSHI_VENUE_ID },
        { queryClient },
      );
      await typeAmount(secondView, '10', TestIds.SIMULATED_CAPTION);
      await addFunds(secondView);
      await secondView.findByTestId(TestIds.IN_PROGRESS);
      expect(
        secondView.getByText(
          strings('predict_next.deposit.in_progress.processing', {
            amount: '$25.00',
          }),
        ),
      ).toBeOnTheScreen();
      expect(
        secondView.queryByTestId(TestIds.IN_PROGRESS_CANCEL),
      ).not.toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(secondView.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
      });

      expect(
        await secondView.findByTestId(TestIds.PROCESSING),
      ).toBeOnTheScreen();
      expect(cancelDeposit).not.toHaveBeenCalled();
      expect(
        Engine.context.TransactionController.addTransaction,
      ).toHaveBeenCalledTimes(1);
      expect(reportDepositTransfer).toHaveBeenCalledTimes(2);
      expect(reportDepositTransfer).toHaveBeenLastCalledWith(
        KALSHI_VENUE_ID,
        'op-1',
        { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
      );
      queryClient.clear();
    });

    it('switches an open sheet from sandbox to production when the catalog updates', async () => {
      const queryClient = createComponentViewQueryClient();
      const openDeposit = makeDeposit({ amount: '40.00' });
      const reportDepositTransfer = jest.fn(async () => ({
        ...openDeposit,
        status: 'processing',
      }));
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'sandbox',
      });
      mockFunding({
        ...openDepositRoutes(openDeposit),
        'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
      });
      mockWallet(async () => TX_HASH);

      const view = renderPredictDepositScreen(
        { venueId: KALSHI_VENUE_ID },
        { queryClient },
      );

      await typeAmount(view, '25', TestIds.SIMULATED_CAPTION);
      await addFunds(view);
      await view.findByTestId(TestIds.IN_PROGRESS);

      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'production',
      });
      await act(async () => {
        await queryClient.invalidateQueries({
          queryKey: marketDataQueries.getVenueCatalog(KALSHI_VENUE_ID).queryKey,
        });
      });

      await waitFor(() =>
        expect(view.getByTestId(TestIds.PAY_WITH)).toHaveTextContent(
          /USDC on Base$/u,
        ),
      );

      await act(async () => {
        fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
      });

      expect(await view.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
      expect(
        Engine.context.TransactionController.addTransaction,
      ).toHaveBeenCalledTimes(1);
      expect(reportDepositTransfer).toHaveBeenCalledWith(
        KALSHI_VENUE_ID,
        'op-1',
        { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
      );
      queryClient.clear();
    });

    it('keeps Continue enabled and reconciles a submitted transfer when the catalog updates to omit environment', async () => {
      const queryClient = createComponentViewQueryClient();
      const openDeposit = makeDeposit({ amount: '25.00' });
      const cancelDeposit = jest.fn(async () => ({
        ...openDeposit,
        status: 'cancelled',
        next: null,
      }));
      const reportDepositTransfer = jest.fn(async () => ({
        ...openDeposit,
        status: 'processing',
      }));
      Engine.context.TransactionController.state.transactions = [
        makeDepositTransferTx(openDeposit, {
          id: 'tx-submitted-legacy',
          txParams: {
            from: '0x0000000000000000000000000000000000000001',
            to: USDC,
            data: TRANSFER_25_USDC,
            value: '0x0',
          },
        }),
      ];
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'production',
      });
      mockFunding({
        ...openDepositRoutes(openDeposit),
        'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
        'PredictFundingService:cancelDeposit': cancelDeposit,
      });

      const view = renderPredictDepositScreen(
        { venueId: KALSHI_VENUE_ID },
        { queryClient },
      );

      await typeAmount(view, '10');
      await addFunds(view);
      await view.findByTestId(TestIds.IN_PROGRESS);

      const { environment: _omitted, ...legacyCatalog } =
        KALSHI_STATIC_VENUE_CATALOG;
      configurePredictNextCatalog(legacyCatalog);
      await act(async () => {
        await queryClient.invalidateQueries({
          queryKey: marketDataQueries.getVenueCatalog(KALSHI_VENUE_ID).queryKey,
        });
      });

      await waitFor(() =>
        expect(view.getByTestId(TestIds.ALERT)).toHaveTextContent(
          strings('predict_next.deposit.unavailable'),
        ),
      );

      expect(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE)).toBeEnabled();
      expect(
        view.queryByTestId(TestIds.IN_PROGRESS_ALERT),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(TestIds.IN_PROGRESS_CANCEL),
      ).not.toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
      });

      expect(await view.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
      expect(cancelDeposit).not.toHaveBeenCalled();
      expect(
        Engine.context.TransactionController.addTransaction,
      ).not.toHaveBeenCalled();
      expect(reportDepositTransfer).toHaveBeenCalledWith(
        KALSHI_VENUE_ID,
        'op-1',
        { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
      );
      queryClient.clear();
    });
  });

  it('says there is not enough USDC on Base and blocks the deposit', async () => {
    mockUsdcBalance('10000000');
    mockFunding({});
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');

    expect(view.getByTestId(TestIds.ALERT)).toHaveTextContent(
      strings('predict_next.deposit.not_enough_usdc', { network: 'Base' }),
    );
    expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();
    fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('delete')));
    expect(view.queryByTestId(TestIds.ALERT)).not.toBeOnTheScreen();
    expect(view.getByTestId(TestIds.CONTINUE)).toBeEnabled();
  });

  it('reads no balance while offline and never blocks on the unknown balance', async () => {
    netInfoMock.__setMockNetInfo({ type: 'none', isInternetReachable: false });
    mockFunding({});
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    expect(await view.findByTestId(TestIds.BALANCE)).toHaveTextContent(
      strings('predict_next.deposit.balance_unavailable'),
    );
    expect(
      Engine.context.AssetsContractController.getERC20BalanceOf,
    ).not.toHaveBeenCalled();
    await typeAmount(view, '25');
    expect(view.getByTestId(TestIds.CONTINUE)).toBeEnabled();
  });

  it('asks for at least 1 USD', async () => {
    mockFunding({});
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '0.5');

    expect(view.getByTestId(TestIds.ALERT)).toHaveTextContent(
      strings('predict_next.deposit.minimum'),
    );
    expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();
  });

  it('uses the catalog minimum but keeps the keypad to whole cents', async () => {
    mockFunding({});
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      environment: 'production',
      funding: {
        deposit: {
          minimumAmount: '2.125',
          amountCurrency: 'USD',
          amountDecimals: 3,
        },
      },
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '2.12');
    expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();
    expect(view.getByTestId(TestIds.ALERT)).toHaveTextContent(
      'The minimum deposit is $2.125.',
    );

    // The signing request takes integer cents, so a third decimal is ignored
    // even though the catalog advertises three.
    fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('5')));
    expect(view.getByTestId(TestIds.AMOUNT)).toHaveTextContent('$2.12');
    expect(view.getByTestId(TestIds.AMOUNT)).not.toHaveTextContent('$2.125');
    expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();
    view.unmount();

    const next = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(next, '2.13');
    expect(next.getByTestId(TestIds.CONTINUE)).toBeEnabled();
  });

  it('shows the open deposit instead of starting another, and cancels it on request', async () => {
    const openDeposit = makeDeposit({ amount: '40.00' });
    const cancelDeposit = jest.fn(async () => ({
      ...openDeposit,
      status: 'cancelled',
      next: null,
    }));
    mockFunding({
      ...openDepositRoutes(openDeposit),
      'PredictFundingService:cancelDeposit': cancelDeposit,
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    expect(
      await view.findByText(
        strings('predict_next.deposit.in_progress.awaiting_transfer', {
          amount: '$40.00',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CANCEL));
    });
    await waitFor(() =>
      expect(view.queryByTestId(TestIds.IN_PROGRESS)).not.toBeOnTheScreen(),
    );
    expect(cancelDeposit).toHaveBeenCalledWith(KALSHI_VENUE_ID, 'op-1');
  });

  it('pays an open deposit the user continues, for its own amount', async () => {
    const openDeposit = makeDeposit({ amount: '40.00' });
    const reportDepositTransfer = jest.fn(async () => ({
      ...openDeposit,
      status: 'processing',
    }));
    mockFunding({
      ...openDepositRoutes(openDeposit),
      'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
    });
    mockWallet(async () => TX_HASH);
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);
    await view.findByTestId(TestIds.IN_PROGRESS);
    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
    });

    expect(await view.findByTestId(TestIds.PROCESSING)).toHaveTextContent(
      /\$40\.00/u,
    );
    expect(reportDepositTransfer).toHaveBeenCalledTimes(1);
  });

  it('opens verification when a deposit requires step-up and returns home when deferred', async () => {
    mockFunding({
      'PredictFundingService:prepareDeposit': async () => {
        throw PredictError.from(PredictErrorCode.STEP_UP_VERIFICATION_REQUIRED);
      },
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    await waitFor(() =>
      expect(
        view.getByTestId(getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP)),
      ).toBeOnTheScreen(),
    );
    expect(view.queryByTestId(TestIds.NOTICE)).not.toBeOnTheScreen();

    fireEvent.press(view.getByTestId(KalshiOnboardingTestIds.SECONDARY));
    await waitFor(() =>
      expect(
        view.getByTestId(getRouteProbeTestId(PredictNextRoutes.HOME)),
      ).toBeOnTheScreen(),
    );
  });

  it('does not pull the person back when a step-up refusal lands after they left', async () => {
    // ES2022 has no Promise.withResolvers; keep the test barrier explicit.
    let rejectPrepare: (reason?: unknown) => void = () => undefined;
    mockFunding({
      'PredictFundingService:prepareDeposit': async () =>
        new Promise((_resolve, reject) => {
          rejectPrepare = reject;
        }),
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    fireEvent.press(view.getByTestId(TestIds.CONTINUE));
    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.ADD_FUNDS));
    });

    // Nothing on this screen blocks leaving while the deposit is in flight.
    fireEvent.press(view.getByTestId(TestIds.BACK));
    await waitFor(() =>
      expect(view.queryByTestId(TestIds.CONTAINER)).not.toBeOnTheScreen(),
    );

    await act(async () => {
      rejectPrepare(
        PredictError.from(PredictErrorCode.STEP_UP_VERIFICATION_REQUIRED),
      );
    });

    // The refusal is not worth pulling the person back out of wherever they
    // went: the stack stays exactly where they left it.
    expect(
      view.queryByTestId(getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP)),
    ).not.toBeOnTheScreen();
    expect(
      view.getByTestId(getRouteProbeTestId(PredictNextRoutes.HOME)),
    ).toBeOnTheScreen();
  });

  it('opens verification when the venue refuses a deposit and a step-up is pending', async () => {
    // The venue's refusal arrives as a plain failed deposit: `deposit_rejected`
    // carries no step-up code, so kyc-api's step decides where the user goes.
    mockFunding({
      'PredictFundingService:prepareDeposit': async () => {
        throw PredictError.from(PredictErrorCode.DEPOSIT_FAILED, {
          metadata: { bodyCode: 'deposit_rejected' },
        });
      },
    });
    answerKalshiStep({
      step: { id: 'mfa' },
      status: 'retry',
      reasons: ['edd_required', 'selfie_required'],
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    await waitFor(() =>
      expect(
        view.getByTestId(getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP)),
      ).toBeOnTheScreen(),
    );
    expect(view.queryByTestId(TestIds.NOTICE)).not.toBeOnTheScreen();
  });

  it('shows the failure notice when the venue refuses and no step-up is pending', async () => {
    mockFunding({
      'PredictFundingService:prepareDeposit': async () => {
        throw PredictError.from(PredictErrorCode.DEPOSIT_FAILED, {
          metadata: { bodyCode: 'deposit_rejected' },
        });
      },
    });
    answerKalshiStep({ step: { id: 'sumsub' }, status: 'pending' });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    await waitFor(() =>
      expect(view.getByTestId(TestIds.NOTICE)).toBeOnTheScreen(),
    );
    expect(
      view.queryByTestId(getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP)),
    ).not.toBeOnTheScreen();
  });

  it('shows the failure notice when the deposit fails for another reason while a step-up is pending', async () => {
    mockFunding({
      'PredictFundingService:prepareDeposit': async () => {
        throw PredictError.from(PredictErrorCode.NETWORK_ERROR);
      },
    });
    answerKalshiStep({ step: { id: 'mfa' }, status: 'retry' });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    await waitFor(() =>
      expect(view.getByTestId(TestIds.NOTICE)).toBeOnTheScreen(),
    );
    expect(
      view.queryByTestId(getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP)),
    ).not.toBeOnTheScreen();
    // A network failure is never inferred as an identity refusal, so the
    // refusal does not even ask kyc-api.
    expect(
      Engine.context.VendorOnboardingController.refreshStep,
    ).not.toHaveBeenCalled();
  });

  it('keeps Add funds disabled while it asks kyc-api about the refusal', async () => {
    mockFunding({
      'PredictFundingService:prepareDeposit': async () => {
        throw PredictError.from(PredictErrorCode.DEPOSIT_FAILED, {
          metadata: { bodyCode: 'deposit_rejected' },
        });
      },
    });
    let resolveStep: (step: KycStepObject) => void = () => undefined;
    const pendingStep = new Promise<KycStepObject>((resolve) => {
      resolveStep = resolve;
    });
    const controller = Engine.context.VendorOnboardingController as unknown as {
      state: unknown;
      refreshStep: jest.Mock;
    };
    controller.state = {
      vendors: {
        kalshi: {
          step: { id: 'mfa' },
          status: 'retry',
          reasons: ['edd_required', 'selfie_required'],
          mfaCompleted: true,
        },
      },
    };
    controller.refreshStep.mockReturnValue(pendingStep);

    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(view, '25');
    await addFunds(view);

    // The runner already finished, so `flow.isWorking` is false: only the
    // in-flight step read stops a second deposit from starting.
    await waitFor(() =>
      expect(view.getByTestId(TestIds.ADD_FUNDS)).toBeDisabled(),
    );

    await act(async () => {
      resolveStep({ id: 'mfa' });
    });
    await waitFor(() =>
      expect(
        view.getByTestId(getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP)),
      ).toBeOnTheScreen(),
    );
  });

  it('refuses a Funding Plan that does not pay the typed amount, before any wallet call', async () => {
    const cancelDeposit = jest.fn(async () => ({
      ...makeDeposit(),
      status: 'cancelled',
      next: null,
    }));
    mockFunding({
      'PredictFundingService:prepareDeposit': async () =>
        makeDeposit({ planAmount: '250.00' }),
      'PredictFundingService:getDeposit': async () =>
        makeDeposit({ planAmount: '250.00' }),
      'PredictFundingService:cancelDeposit': cancelDeposit,
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    expect(await view.findByTestId(TestIds.NOTICE)).toHaveTextContent(
      strings('predict_next.deposit.plan_mismatch'),
    );
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
    // The refusal auto-cancels the plan; await that call instead of assuming
    // the notice's arrival proves it happened.
    await waitFor(() =>
      expect(cancelDeposit).toHaveBeenCalledWith(KALSHI_VENUE_ID, 'op-1'),
    );
    expect(calledActions()).not.toContain(
      'PredictFundingService:reportDepositTransfer',
    );
  });

  it('refuses a Funding Plan with two minutes or less left', async () => {
    const cancelDeposit = jest.fn(async () => ({
      ...makeDeposit(),
      status: 'cancelled',
      next: null,
    }));
    mockFunding({
      'PredictFundingService:prepareDeposit': async () =>
        makeDeposit({ planExpiresAt: minutesFromNow(1) }),
      'PredictFundingService:getDeposit': async () =>
        makeDeposit({ planExpiresAt: minutesFromNow(1) }),
      'PredictFundingService:cancelDeposit': cancelDeposit,
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    await waitFor(() =>
      expect(view.getByTestId(TestIds.NOTICE)).toHaveTextContent(
        strings('predict_next.deposit.address_expired'),
      ),
    );
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
    // The refusal auto-cancels the plan; await that call, then the re-enabled
    // action it restores.
    await waitFor(() =>
      expect(cancelDeposit).toHaveBeenCalledWith(KALSHI_VENUE_ID, 'op-1'),
    );
    expect(view.getByTestId(TestIds.ADD_FUNDS)).toBeEnabled();
  });

  it('refuses to report and shows an error when transaction data is altered before broadcast', async () => {
    const cancelDeposit = jest.fn(async () => undefined);
    const reportDepositTransfer = jest.fn(async () =>
      makeDeposit({ status: 'processing' }),
    );
    mockFunding({
      'PredictFundingService:prepareDeposit': async () => makeDeposit(),
      'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
      'PredictFundingService:cancelDeposit': cancelDeposit,
    });
    jest
      .mocked(Engine.context.TransactionController.addTransaction)
      .mockImplementation(async (txParams, options) => {
        const alteredMeta = {
          id: 'tx-altered',
          chainId: '0x2105',
          networkClientId: 'base-mainnet',
          status: TransactionStatus.submitted,
          hash: TX_HASH,
          time: Date.now(),
          type: TransactionType.tokenMethodTransfer,
          requestId: options?.requestId,
          txParams: {
            ...txParams,
            data: '0xdeadbeef',
          },
        } as TransactionMeta;
        Engine.context.TransactionController.state.transactions = [alteredMeta];
        return {
          result: Promise.resolve(TX_HASH),
          transactionMeta: alteredMeta,
        };
      });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    expect(await view.findByTestId(TestIds.NOTICE)).toHaveTextContent(
      strings('predict_next.deposit.transfer_mismatch'),
    );
    expect(reportDepositTransfer).not.toHaveBeenCalled();
    expect(cancelDeposit).not.toHaveBeenCalled();
  });

  it('cancels the deposit when the user rejects the confirmation, and lets them try again', async () => {
    const cancelDeposit = jest.fn(async () => undefined);
    const prepareDeposit = jest.fn(async () => makeDeposit());
    mockFunding({
      'PredictFundingService:prepareDeposit': prepareDeposit,
      'PredictFundingService:getDeposit': async () => makeDeposit(),
      'PredictFundingService:cancelDeposit': cancelDeposit,
    });
    mockWallet(async () => {
      throw providerErrors.userRejectedRequest();
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    expect(await view.findByTestId(TestIds.NOTICE)).toHaveTextContent(
      strings('predict_next.deposit.rejected'),
    );
    expect(cancelDeposit).toHaveBeenCalledWith(KALSHI_VENUE_ID, 'op-1');
    expect(calledActions()).not.toContain(
      'PredictFundingService:reportDepositTransfer',
    );
    expect(view.getByTestId(TestIds.ADD_FUNDS)).toBeEnabled();

    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.ADD_FUNDS));
    });
    await waitFor(() => expect(cancelDeposit).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(view.getByTestId(TestIds.ADD_FUNDS)).toBeEnabled(),
    );
    const [[, firstParams], [, secondParams]] = prepareDeposit.mock
      .calls as unknown as [string, { clientOperationId: string }][];
    expect(secondParams.clientOperationId).not.toBe(
      firstParams.clientOperationId,
    );
  });

  it('announces the minimum amount error as an alert once while the message stays the same', async () => {
    mockFunding({});
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '0.5');

    expect(view.getByTestId(TestIds.ALERT)).toHaveProp(
      'accessibilityRole',
      'alert',
    );
    expect(announceForAccessibility).toHaveBeenLastCalledWith(
      strings('predict_next.deposit.minimum'),
    );

    announceForAccessibility.mockClear();
    fireEvent.press(view.getByTestId(TestIds.KEYPAD_KEY('0')));
    expect(announceForAccessibility).not.toHaveBeenCalled();
  });

  it('announces the not-enough-USDC error as an alert', async () => {
    mockUsdcBalance('10000000');
    mockFunding({});
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');

    expect(view.getByTestId(TestIds.ALERT)).toHaveProp(
      'accessibilityRole',
      'alert',
    );
    expect(announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(announceForAccessibility).toHaveBeenCalledWith(
      strings('predict_next.deposit.not_enough_usdc', { network: 'Base' }),
    );
  });

  it.each([
    ['unsigned', () => makeDeposit({ signed: false }), 'signature_unverified'],
    [
      'expired',
      () => makeDeposit({ planExpiresAt: minutesFromNow(-1) }),
      'address_expired',
    ],
  ] as const)(
    'cancels an %s deposit without opening the wallet confirmation',
    async (_, makeOperation, noticeKey) => {
      const deposit = makeOperation();
      const cancelDeposit = jest.fn(async () => ({
        ...deposit,
        status: 'cancelled',
        next: null,
      }));
      mockFunding({
        'PredictFundingService:prepareDeposit': async () => deposit,
        'PredictFundingService:getDeposit': async () => deposit,
        'PredictFundingService:cancelDeposit': cancelDeposit,
      });
      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
      await typeAmount(view, '25');

      await addFunds(view);

      await waitFor(() =>
        expect(view.getByTestId(TestIds.NOTICE)).toHaveTextContent(
          strings(`predict_next.deposit.${noticeKey}`),
        ),
      );
      expect(cancelDeposit).toHaveBeenCalledWith(
        KALSHI_VENUE_ID,
        deposit.operationId,
      );
      expect(
        Engine.context.TransactionController.addTransaction,
      ).not.toHaveBeenCalled();
      expect(calledActions()).not.toContain(
        'PredictFundingService:reportDepositTransfer',
      );
    },
  );

  it('requests a fresh offer with a new operation key after an expired offer', async () => {
    const expired = makeDeposit({ planExpiresAt: minutesFromNow(-1) });
    const fresh = makeDeposit({ operationId: 'fresh-op' });
    const prepare = jest
      .fn()
      .mockResolvedValueOnce(expired)
      .mockResolvedValueOnce(fresh);
    const report = jest.fn(async () => ({ ...fresh, status: 'processing' }));
    mockFunding({
      'PredictFundingService:prepareDeposit': prepare,
      'PredictFundingService:getDeposit': async () => expired,
      'PredictFundingService:cancelDeposit': async () => ({
        ...expired,
        status: 'cancelled',
        next: null,
      }),
      'PredictFundingService:reportDepositTransfer': report,
    });
    mockWallet(async () => TX_HASH);
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(view, '25');
    await addFunds(view);
    await view.findByTestId(TestIds.NOTICE);

    await act(async () => fireEvent.press(view.getByTestId(TestIds.ADD_FUNDS)));

    expect(prepare).toHaveBeenCalledTimes(2);
    expect(prepare.mock.calls[0][1].clientOperationId).not.toBe(
      prepare.mock.calls[1][1].clientOperationId,
    );
    expect(
      Engine.context.TransactionController.addTransaction,
    ).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(KALSHI_VENUE_ID, fresh.operationId, {
      txHash: TX_HASH,
      chainId: BASE_DEPOSIT_NETWORK.chainId,
    });
  });

  it('keeps a refused deposit in a cancel-only sheet when cancellation fails', async () => {
    const deposit = makeDeposit();
    const cancelDeposit = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ...deposit, status: 'cancelled', next: null });
    mockFunding({
      'AuthenticationController:getSessionProfile': async () => ({
        canonicalProfileId: 'relinked-profile',
      }),
      'PredictFundingService:prepareDeposit': async () => deposit,
      'PredictFundingService:getDeposit': async () => deposit,
      'PredictFundingService:cancelDeposit': cancelDeposit,
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(view, '25');

    await addFunds(view);

    await waitFor(() =>
      expect(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE)).toBeDisabled(),
    );
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
    expect(
      view.getByText(strings('predict_next.deposit.signature_unverified')),
    ).toBeOnTheScreen();
    expect(
      view.getByText(strings('predict_next.deposit.in_progress.cancel_failed')),
    ).toBeOnTheScreen();
    await act(async () =>
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CANCEL)),
    );
    await waitFor(() =>
      expect(view.getByTestId(TestIds.NOTICE)).toHaveTextContent(
        strings('predict_next.deposit.signature_unverified'),
      ),
    );
    expect(cancelDeposit).toHaveBeenLastCalledWith(
      KALSHI_VENUE_ID,
      deposit.operationId,
    );
  });

  it('announces a failing deposit notice as an alert', async () => {
    mockFunding({
      'PredictFundingService:prepareDeposit': async () => makeDeposit(),
      'PredictFundingService:cancelDeposit': async () => undefined,
    });
    mockWallet(async () => {
      throw providerErrors.userRejectedRequest();
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);

    const notice = await view.findByTestId(TestIds.NOTICE);
    expect(notice).toHaveProp('accessibilityRole', 'alert');
    expect(announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(announceForAccessibility).toHaveBeenCalledWith(
      strings('predict_next.deposit.rejected'),
    );
  });

  it('announces when cancelling an open deposit fails', async () => {
    const openDeposit = makeDeposit({ amount: '40.00' });
    mockFunding({
      ...openDepositRoutes(openDeposit),
      'PredictFundingService:cancelDeposit': async () => {
        throw new Error('cancel failed');
      },
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);
    await view.findByTestId(TestIds.IN_PROGRESS);

    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CANCEL));
    });

    const cancelFailed = await view.findByText(
      strings('predict_next.deposit.in_progress.cancel_failed'),
    );
    expect(cancelFailed).toHaveProp('accessibilityRole', 'alert');
    expect(announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(announceForAccessibility).toHaveBeenCalledWith(
      strings('predict_next.deposit.in_progress.cancel_failed'),
    );
  });

  it('copies the support reference of an open deposit under review and announces it', async () => {
    const reviewDeposit: PredictDepositOperation = {
      ...makeDeposit({ amount: '40.00', status: 'under_review' }),
      next: { kind: 'review', supportReference: 'REF-12345' },
    };
    mockFunding({
      ...openDepositRoutes(reviewDeposit),
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);
    const copyButton = await view.findByTestId(
      TestIds.IN_PROGRESS_COPY_REFERENCE,
    );

    expect(copyButton).toHaveStyle({ width: 20, height: 20 });
    expect(copyButton).toHaveProp('hitSlop', {
      top: 12,
      bottom: 12,
      left: 12,
      right: 12,
    });
    expect(copyButton).toHaveProp(
      'accessibilityLabel',
      strings('predict_next.deposit.status.copy_reference'),
    );
    fireEvent.press(copyButton);
    expect(Clipboard.setString).toHaveBeenCalledWith('REF-12345');
    expect(announceForAccessibility).toHaveBeenCalledWith(
      strings('predict_next.deposit.status.reference_copied'),
    );
    expect(view.queryByTestId(TestIds.IN_PROGRESS_RETRY)).not.toBeOnTheScreen();
    expect(
      view.queryByTestId(TestIds.IN_PROGRESS_CONTINUE),
    ).not.toBeOnTheScreen();
    expect(view.getByTestId(TestIds.IN_PROGRESS_CLOSE)).toBeOnTheScreen();
  });

  it('marks the processing title as a heading', async () => {
    mockFunding({
      'PredictFundingService:prepareDeposit': async () => makeDeposit(),
      'PredictFundingService:reportDepositTransfer': async () =>
        makeDeposit({ status: 'processing' }),
    });
    mockWallet(async () => TX_HASH);
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '25');
    await addFunds(view);
    await view.findByTestId(TestIds.PROCESSING);

    expect(
      view.getByText(strings('predict_next.deposit.processing_title')),
    ).toHaveProp('accessibilityRole', 'header');
  });

  describe('processing follows the submitted deposit', () => {
    let rootMessenger: Messenger<MockAnyNamespace, never, never>;
    let restoreControllerEvents: (() => void) | undefined;

    /** A deposit in a final status, which needs nothing more from the app. */
    const resolved = (
      status: PredictDepositOperation['status'],
      overrides: Partial<PredictDepositOperation> = {},
    ): PredictDepositOperation => ({
      ...makeDeposit({ status }),
      next: null,
      ...overrides,
    });

    const publishReported = (
      deposit: PredictDepositOperation,
      venueId: string = KALSHI_VENUE_ID,
    ): void => {
      act(() => {
        (
          rootMessenger as unknown as {
            publish: (name: string, data: unknown) => void;
          }
        ).publish('PredictFundingService:depositStatusReported', {
          venueId,
          deposit,
        });
      });
    };

    /** Submits $25.00 through the production wallet path and waits for processing. */
    const submitDeposit = async (): Promise<
      ReturnType<typeof renderPredictDepositScreen>
    > => {
      mockFunding({
        'PredictFundingService:prepareDeposit': async () => makeDeposit(),
        'PredictFundingService:reportDepositTransfer': async () =>
          makeDeposit({ status: 'processing' }),
      });
      mockWallet(async () => TX_HASH);
      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
      await typeAmount(view, '25');
      await addFunds(view);
      await waitFor(() =>
        expect(view.getByTestId(TestIds.PROCESSING)).toBeOnTheScreen(),
      );
      return view;
    };

    beforeEach(() => {
      rootMessenger = new Messenger({ namespace: MOCK_ANY_NAMESPACE });
      restoreControllerEvents = routeControllerMessengerEventsTo(rootMessenger);
    });

    afterEach(() => {
      restoreControllerEvents?.();
      restoreControllerEvents = undefined;
    });

    it('shows ready to trade with the amount when the deposit completes', async () => {
      const view = await submitDeposit();

      publishReported(resolved('completed'));

      await waitFor(() =>
        expect(view.getByTestId(TestIds.COMPLETED)).toBeOnTheScreen(),
      );
      expect(
        view.getByText(strings('predict.deposit.ready_to_trade')),
      ).toBeOnTheScreen();
      expect(
        view.getByText(
          strings('predict.deposit.account_ready_description', {
            amount: '$25.00',
          }),
        ),
      ).toBeOnTheScreen();
      expect(view.queryByTestId(TestIds.PROCESSING)).not.toBeOnTheScreen();
    });

    it('shows the support reference under review, copies it and announces it', async () => {
      const view = await submitDeposit();

      publishReported({
        ...makeDeposit({ status: 'under_review' }),
        next: { kind: 'review', supportReference: 'REF-12345' },
      });

      const review = await view.findByTestId(TestIds.UNDER_REVIEW);
      expect(review).toHaveTextContent(/REF-12345/u);
      expect(announceForAccessibility).toHaveBeenCalledWith(
        strings('predict_next.deposit.status.under_review', {
          reference: 'REF-12345',
        }),
      );
      fireEvent.press(view.getByTestId(TestIds.UNDER_REVIEW_COPY));
      expect(Clipboard.setString).toHaveBeenCalledWith('REF-12345');
      expect(announceForAccessibility).toHaveBeenCalledWith(
        strings('predict_next.deposit.status.reference_copied'),
      );
    });

    it('shows the failure when the deposit fails and announces it', async () => {
      const view = await submitDeposit();

      publishReported(resolved('failed'));

      await waitFor(() =>
        expect(view.getByTestId(TestIds.FAILED)).toBeOnTheScreen(),
      );
      expect(
        view.getByText(strings('predict_next.deposit.failed')),
      ).toBeOnTheScreen();
      expect(announceForAccessibility).toHaveBeenCalledWith(
        strings('predict_next.deposit.failed'),
      );
    });

    it('shows the cancellation when the deposit is cancelled', async () => {
      const view = await submitDeposit();

      publishReported(resolved('cancelled'));

      await waitFor(() =>
        expect(view.getByTestId(TestIds.CANCELLED)).toBeOnTheScreen(),
      );
      expect(
        view.getByText(strings('predict_next.deposit.status.cancelled')),
      ).toBeOnTheScreen();
    });

    it('keeps the waiting view when another operation reports a status', async () => {
      const view = await submitDeposit();

      publishReported({
        ...resolved('completed'),
        operationId: 'op-2' as PredictEntityId,
      });

      expect(view.getByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
      expect(view.queryByTestId(TestIds.COMPLETED)).not.toBeOnTheScreen();
    });

    it('still closes the screen with Done from a final status', async () => {
      const view = await submitDeposit();
      publishReported(resolved('completed'));

      fireEvent.press(await view.findByTestId(TestIds.DONE));

      await waitFor(() =>
        expect(
          view.getByTestId(getRouteProbeTestId(PredictNextRoutes.HOME)),
        ).toBeOnTheScreen(),
      );
    });
  });

  it('reconciles a lost transfer report on re-entry and Continue without sending a second wallet transfer', async () => {
    const openDeposit = makeDeposit({ amount: '25.00' });
    const prepareDeposit = jest
      .fn()
      .mockResolvedValueOnce(openDeposit)
      .mockRejectedValueOnce(conflictWith(openDeposit));
    const reportDepositTransfer = jest
      .fn()
      .mockRejectedValueOnce(PredictError.from(PredictErrorCode.NETWORK_ERROR))
      .mockResolvedValueOnce({ ...openDeposit, status: 'processing' });
    mockFunding({
      'PredictFundingService:prepareDeposit': prepareDeposit,
      'PredictFundingService:getDeposit': async () => openDeposit,
      'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
    });
    jest
      .mocked(Engine.context.TransactionController.addTransaction)
      .mockImplementation(async (txParams, options) => {
        const meta = {
          id: 'tx-1',
          chainId: '0x2105',
          networkClientId: 'base-mainnet',
          status: TransactionStatus.submitted,
          hash: TX_HASH,
          time: Date.now(),
          type: TransactionType.tokenMethodTransfer,
          requestId: options?.requestId,
          txParams,
        } as TransactionMeta;
        Engine.context.TransactionController.state.transactions = [meta];
        return {
          result: Promise.resolve(TX_HASH),
          transactionMeta: meta,
        } as never;
      });
    const firstView = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(firstView, '25');
    await addFunds(firstView);
    expect(await firstView.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
    fireEvent.press(firstView.getByTestId(TestIds.DONE));
    expect(
      await firstView.findByTestId(getRouteProbeTestId(PredictNextRoutes.HOME)),
    ).toBeOnTheScreen();
    firstView.unmount();

    const secondView = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(secondView, '10');
    await addFunds(secondView);
    await secondView.findByTestId(TestIds.IN_PROGRESS);
    expect(
      secondView.getByText(
        strings('predict_next.deposit.in_progress.processing', {
          amount: '$25.00',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      secondView.queryByTestId(TestIds.IN_PROGRESS_CANCEL),
    ).not.toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(secondView.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
    });

    expect(await secondView.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
    expect(
      Engine.context.TransactionController.addTransaction,
    ).toHaveBeenCalledTimes(1);
    expect(reportDepositTransfer).toHaveBeenCalledTimes(2);
    expect(reportDepositTransfer).toHaveBeenLastCalledWith(
      KALSHI_VENUE_ID,
      'op-1',
      { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
    );
  });

  it('reports an already-submitted unreported transfer from TransactionController on Continue without calling the wallet', async () => {
    const openDeposit = makeDeposit({ amount: '25.00' });
    const reportDepositTransfer = jest.fn(async () => ({
      ...openDeposit,
      status: 'processing',
    }));
    Engine.context.TransactionController.state.transactions = [
      {
        id: 'tx-persisted',
        chainId: '0x2105',
        networkClientId: 'base-mainnet',
        status: TransactionStatus.confirmed,
        hash: TX_HASH,
        time: Date.parse(openDeposit.createdAt) + 1000,
        type: TransactionType.tokenMethodTransfer,
        txParams: {
          from: '0x0000000000000000000000000000000000000001',
          to: USDC,
          data: TRANSFER_25_USDC,
          value: '0x0',
        },
      } as TransactionMeta,
    ];
    mockFunding({
      ...openDepositRoutes(openDeposit),
      'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '10');
    await addFunds(view);
    await view.findByTestId(TestIds.IN_PROGRESS);
    expect(
      view.queryByTestId(TestIds.IN_PROGRESS_CANCEL),
    ).not.toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
    });

    expect(await view.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
    expect(reportDepositTransfer).toHaveBeenCalledWith(
      KALSHI_VENUE_ID,
      'op-1',
      { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
    );
  });

  it('waits for an existing pending transaction on Continue instead of adding a second transfer', async () => {
    const openDeposit = makeDeposit({ amount: '25.00' });
    const reportDepositTransfer = jest.fn(async () => ({
      ...openDeposit,
      status: 'processing',
    }));
    const pendingTx = {
      id: 'tx-pending',
      chainId: '0x2105',
      networkClientId: 'base-mainnet',
      status: TransactionStatus.unapproved,
      time: Date.parse(openDeposit.createdAt) + 1000,
      type: TransactionType.tokenMethodTransfer,
      txParams: {
        from: '0x0000000000000000000000000000000000000001',
        to: USDC,
        data: TRANSFER_25_USDC,
        value: '0x0',
      },
    } as TransactionMeta;
    Engine.context.TransactionController.state.transactions = [pendingTx];
    const listeners = new Map<string, Set<(...args: never[]) => void>>();
    jest.spyOn(Engine.controllerMessenger, 'subscribe').mockImplementation(((
      event: string,
      handler: (...args: never[]) => void,
    ) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(handler);
    }) as never);
    jest.spyOn(Engine.controllerMessenger, 'unsubscribe').mockImplementation(((
      event: string,
      handler: (...args: never[]) => void,
    ) => {
      listeners.get(event)?.delete(handler);
    }) as never);
    mockFunding({
      ...openDepositRoutes(openDeposit),
      'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
    });
    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

    await typeAmount(view, '10');
    await addFunds(view);
    await view.findByTestId(TestIds.IN_PROGRESS);
    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
      const submittedTx = {
        ...pendingTx,
        status: TransactionStatus.submitted,
        hash: TX_HASH,
      };
      Engine.context.TransactionController.state.transactions = [submittedTx];
      for (const handler of listeners.get(
        'TransactionController:transactionSubmitted',
      ) ?? []) {
        (handler as (payload: { transactionMeta: TransactionMeta }) => void)({
          transactionMeta: submittedTx,
        });
      }
    });

    expect(await view.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
    expect(reportDepositTransfer).toHaveBeenCalledWith(
      KALSHI_VENUE_ID,
      'op-1',
      { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
    );
  });

  it('reconciles a lost transfer after restart without duplicating when the device clock is behind createdAt', async () => {
    const futureCreatedAt = new Date(
      Date.now() + 10 * 60_000,
    ).toISOString() as PredictTimestamp;
    const openDeposit = makeDeposit({
      operationId: 'op-skew',
      amount: '25.00',
      createdAt: futureCreatedAt,
    });
    const prepareDeposit = jest
      .fn()
      .mockResolvedValueOnce(openDeposit)
      .mockRejectedValueOnce(conflictWith(openDeposit));
    const reportDepositTransfer = jest
      .fn()
      .mockRejectedValueOnce(PredictError.from(PredictErrorCode.NETWORK_ERROR))
      .mockResolvedValueOnce({ ...openDeposit, status: 'processing' });
    mockFunding({
      'PredictFundingService:prepareDeposit': prepareDeposit,
      'PredictFundingService:getDeposit': async () => openDeposit,
      'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
    });
    jest
      .mocked(Engine.context.TransactionController.addTransaction)
      .mockImplementation(async (txParams, options) => {
        const meta = {
          id: 'tx-skew',
          chainId: '0x2105',
          networkClientId: 'base-mainnet',
          status: TransactionStatus.submitted,
          hash: TX_HASH,
          time: Date.parse(futureCreatedAt) - 10 * 60_000,
          type: TransactionType.tokenMethodTransfer,
          requestId: options?.requestId,
          txParams,
        } as TransactionMeta;
        Engine.context.TransactionController.state.transactions = [meta];
        return {
          result: Promise.resolve(TX_HASH),
          transactionMeta: meta,
        } as never;
      });

    const firstView = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(firstView, '25');
    await addFunds(firstView);
    expect(await firstView.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
    firstView.unmount();

    // Simulate app restart losing the in-memory session cache while TransactionController persists.
    clearAllSessionDepositTransfers();

    const secondView = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(secondView, '10');
    await addFunds(secondView);
    await secondView.findByTestId(TestIds.IN_PROGRESS);
    expect(
      secondView.getByText(
        strings('predict_next.deposit.in_progress.processing', {
          amount: '$25.00',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      secondView.queryByTestId(TestIds.IN_PROGRESS_CANCEL),
    ).not.toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(secondView.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
    });

    expect(await secondView.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
    expect(
      Engine.context.TransactionController.addTransaction,
    ).toHaveBeenCalledTimes(1);
    expect(reportDepositTransfer).toHaveBeenCalledTimes(2);
    expect(reportDepositTransfer).toHaveBeenLastCalledWith(
      KALSHI_VENUE_ID,
      'op-skew',
      { txHash: TX_HASH, chainId: BASE_DEPOSIT_NETWORK.chainId },
    );
  });

  it('does not reuse a previous operation transfer at the same address and amount for a new operationId', async () => {
    const newDeposit = makeDeposit({
      operationId: 'op-new',
      amount: '25.00',
    });
    const reportDepositTransfer = jest.fn(async () => ({
      ...newDeposit,
      status: 'processing',
    }));
    const newHash: PredictHex = `0x${'cd'.repeat(32)}`;
    Engine.context.TransactionController.state.transactions = [
      {
        id: 'tx-old-op',
        chainId: '0x2105',
        networkClientId: 'base-mainnet',
        status: TransactionStatus.confirmed,
        hash: TX_HASH,
        time: Date.parse(newDeposit.createdAt) + 1000,
        type: TransactionType.tokenMethodTransfer,
        requestId: depositTransferRequestId('op-old'),
        txParams: {
          from: '0x0000000000000000000000000000000000000001',
          to: USDC,
          data: TRANSFER_25_USDC,
          value: '0x0',
        },
      } as TransactionMeta,
    ];
    mockFunding({
      ...openDepositRoutes(newDeposit),
      'PredictFundingService:reportDepositTransfer': reportDepositTransfer,
    });
    mockWallet(async () => newHash);

    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(view, '10');
    await addFunds(view);
    await view.findByTestId(TestIds.IN_PROGRESS);
    expect(view.getByTestId(TestIds.IN_PROGRESS_CANCEL)).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
    });

    expect(await view.findByTestId(TestIds.PROCESSING)).toBeOnTheScreen();
    expect(
      Engine.context.TransactionController.addTransaction,
    ).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        requestId: depositTransferRequestId('op-new'),
      }),
    );
    expect(reportDepositTransfer).toHaveBeenCalledWith(
      KALSHI_VENUE_ID,
      'op-new',
      { txHash: newHash, chainId: BASE_DEPOSIT_NETWORK.chainId },
    );
  });

  it('rejects a matching unapproved wallet transaction when cancelling an open deposit', async () => {
    const openDeposit = makeDeposit({
      operationId: 'op-cancel',
      amount: '25.00',
    });
    const cancelDeposit = jest.fn(async () => ({
      ...openDeposit,
      status: 'cancelled',
      next: null,
    }));
    Engine.context.TransactionController.state.transactions = [
      {
        id: 'tx-unapproved-match',
        chainId: '0x2105',
        networkClientId: 'base-mainnet',
        status: TransactionStatus.unapproved,
        time: Date.parse(openDeposit.createdAt) - 300_000,
        type: TransactionType.tokenMethodTransfer,
        requestId: depositTransferRequestId('op-cancel'),
        txParams: {
          from: '0x0000000000000000000000000000000000000001',
          to: USDC,
          data: TRANSFER_25_USDC,
          value: '0x0',
        },
      } as TransactionMeta,
      {
        id: 'tx-unapproved-unrelated',
        chainId: '0x2105',
        networkClientId: 'base-mainnet',
        status: TransactionStatus.unapproved,
        time: Date.parse(openDeposit.createdAt) + 1000,
        type: TransactionType.tokenMethodTransfer,
        requestId: depositTransferRequestId('op-other'),
        txParams: {
          from: '0x0000000000000000000000000000000000000001',
          to: USDC,
          data: TRANSFER_25_USDC,
          value: '0x0',
        },
      } as TransactionMeta,
    ];
    mockFunding({
      ...openDepositRoutes(openDeposit),
      'PredictFundingService:cancelDeposit': cancelDeposit,
    });

    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(view, '10');
    await addFunds(view);
    await view.findByTestId(TestIds.IN_PROGRESS);

    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CANCEL));
    });

    // The cancel's resolution rejects the matching unapproved wallet
    // transaction and closes the sheet; await that outcome before asserting
    // the rejection, so the pipeline cannot outlive the test either.
    await waitFor(() =>
      expect(view.queryByTestId(TestIds.IN_PROGRESS)).not.toBeOnTheScreen(),
    );

    expect(cancelDeposit).toHaveBeenCalledWith(KALSHI_VENUE_ID, 'op-cancel');
    expect(
      Engine.context.ApprovalController.rejectRequest,
    ).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.ApprovalController.rejectRequest,
    ).toHaveBeenCalledWith(
      'tx-unapproved-match',
      providerErrors.userRejectedRequest(),
    );
  });

  it('rejects a matching unapproved wallet transaction when auto-cancelling a near-expiry deposit on Continue', async () => {
    const nearExpiryDeposit = makeDeposit({
      operationId: 'op-expiring',
      amount: '25.00',
      planExpiresAt: minutesFromNow(1),
    });
    const cancelDeposit = jest.fn(async () => ({
      ...nearExpiryDeposit,
      status: 'cancelled',
      next: null,
    }));
    Engine.context.TransactionController.state.transactions = [
      {
        id: 'tx-unapproved-expiring',
        chainId: '0x2105',
        networkClientId: 'base-mainnet',
        status: TransactionStatus.unapproved,
        time: Date.parse(nearExpiryDeposit.createdAt) + 1000,
        type: TransactionType.tokenMethodTransfer,
        requestId: depositTransferRequestId('op-expiring'),
        txParams: {
          from: '0x0000000000000000000000000000000000000001',
          to: USDC,
          data: TRANSFER_25_USDC,
          value: '0x0',
        },
      } as TransactionMeta,
    ];
    mockFunding({
      ...openDepositRoutes(nearExpiryDeposit),
      'PredictFundingService:cancelDeposit': cancelDeposit,
    });

    const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });
    await typeAmount(view, '10');
    await addFunds(view);
    await view.findByTestId(TestIds.IN_PROGRESS);

    await act(async () => {
      fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CONTINUE));
    });

    await waitFor(() =>
      expect(view.getByTestId(TestIds.NOTICE)).toHaveTextContent(
        strings('predict_next.deposit.address_expired'),
      ),
    );
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
    expect(
      Engine.context.ApprovalController.rejectRequest,
    ).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.ApprovalController.rejectRequest,
    ).toHaveBeenCalledWith(
      'tx-unapproved-expiring',
      providerErrors.userRejectedRequest(),
    );
    expect(cancelDeposit).toHaveBeenCalledWith(KALSHI_VENUE_ID, 'op-expiring');
  });
  describe('analytics', () => {
    const depositEvents = (
      trackEvent: jest.SpyInstance,
    ): Record<string, unknown>[] =>
      trackEvent.mock.calls
        .map(([event]) => event as { name: string; properties: object })
        .filter(
          (event) => event.name === MetaMetricsEvents.PREDICT_DEPOSIT.category,
        )
        .map((event) => event.properties as Record<string, unknown>);

    it('sends each step of a paid deposit with its amount, and no address, hash or ID', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      mockFunding({
        'PredictFundingService:prepareDeposit': async () => makeDeposit(),
        'PredictFundingService:reportDepositTransfer': async () =>
          makeDeposit({ status: 'processing' }),
      });
      mockWallet(async () => TX_HASH);
      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      await typeAmount(view, '25');
      await addFunds(view);
      await view.findByTestId(TestIds.PROCESSING);

      const events = depositEvents(trackEvent);
      expect(events.map((event) => event.status)).toEqual([
        'initiated',
        'review_viewed',
        'submitted',
        'transfer_sent',
      ]);
      expect(events[0]).not.toHaveProperty('amount_usd');
      expect(events[3]).toEqual(
        expect.objectContaining({
          status: 'transfer_sent',
          amount_usd: 25,
          source_surface: 'home_add_funds',
          funding_method: 'wallet_transfer',
          deposit_rail: 'base_usdc',
          transfer_mode: 'wallet',
          payment_token_symbol: 'USDC',
          source_chain_id: 8453,
          venue: 'kalshi',
          predict_implementation: 'next',
        }),
      );
      // The session ID is the only UUID an event may carry.
      const sent = JSON.stringify(trackEvent.mock.calls, (key, value) =>
        key === 'predict_session_id' ? undefined : value,
      ).toLowerCase();
      for (const identifier of [
        DEPOSIT_ADDRESS,
        TX_HASH,
        '0x0000000000000000000000000000000000000001',
        'op-1',
      ]) {
        expect(sent).not.toContain(identifier.toLowerCase());
      }
      expect(sent).not.toMatch(
        /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/u,
      );
    });

    it('tells a rejected wallet confirmation apart from a failure', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      mockFunding({
        'PredictFundingService:prepareDeposit': async () => makeDeposit(),
        'PredictFundingService:cancelDeposit': async () => undefined,
      });
      mockWallet(async () => {
        throw providerErrors.userRejectedRequest();
      });
      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      await typeAmount(view, '25');
      await addFunds(view);
      await view.findByTestId(TestIds.NOTICE);

      const statuses = depositEvents(trackEvent).map((event) => event.status);
      expect(statuses).toContain('wallet_confirmation_rejected');
      expect(statuses).not.toContain('client_failed');
    });

    it('sends client_failed with its reason and stage when the venue refuses the amount', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      mockFunding({
        'PredictFundingService:prepareDeposit': async () => {
          throw PredictError.from(PredictErrorCode.DEPOSIT_AMOUNT_REJECTED);
        },
      });
      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      await typeAmount(view, '25');
      await addFunds(view);

      await waitFor(() =>
        expect(depositEvents(trackEvent)).toContainEqual(
          expect.objectContaining({
            status: 'client_failed',
            failure_reason: 'amount_rejected',
            failure_stage: 'prepare',
            amount_usd: 25,
          }),
        ),
      );
    });

    it('sends the open-deposit sheet steps, blocked and then cancelled', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      const openDeposit = makeDeposit({ amount: '40.00' });
      mockFunding({
        ...openDepositRoutes(openDeposit),
        'PredictFundingService:cancelDeposit': async () => ({
          ...openDeposit,
          status: 'cancelled',
          next: null,
        }),
      });
      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      await typeAmount(view, '25');
      await addFunds(view);
      await view.findByTestId(TestIds.IN_PROGRESS_CANCEL);
      await act(async () => {
        fireEvent.press(view.getByTestId(TestIds.IN_PROGRESS_CANCEL));
      });

      await waitFor(() =>
        expect(depositEvents(trackEvent).map((event) => event.status)).toEqual([
          'initiated',
          'review_viewed',
          'submitted',
          'blocked_by_open_deposit',
          'open_deposit_cancelled',
        ]),
      );
      expect(depositEvents(trackEvent)[4]).toEqual(
        expect.objectContaining({ amount_usd: 40 }),
      );
    });

    it('sends nothing when the amount is under the minimum and the button stays off', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      mockFunding({});
      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      await typeAmount(view, '0.5');

      expect(view.getByTestId(TestIds.CONTINUE)).toBeDisabled();
      expect(depositEvents(trackEvent).map((event) => event.status)).toEqual([
        'initiated',
      ]);
    });

    it('marks a sandbox deposit as simulated on Base Sepolia', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'sandbox',
      });
      mockFunding({
        'PredictFundingService:prepareDeposit': async () =>
          makeDeposit({ network: BASE_SEPOLIA_DEPOSIT_NETWORK }),
        'PredictFundingService:reportDepositTransfer': async () =>
          makeDeposit({
            status: 'processing',
            network: BASE_SEPOLIA_DEPOSIT_NETWORK,
          }),
      });
      const view = renderPredictDepositScreen({ venueId: KALSHI_VENUE_ID });

      await typeAmount(view, '25', TestIds.SIMULATED_CAPTION);
      await addFunds(view);
      await view.findByTestId(TestIds.PROCESSING);

      expect(depositEvents(trackEvent)).toContainEqual(
        expect.objectContaining({
          status: 'transfer_sent',
          transfer_mode: 'simulated',
          source_chain_id: 84532,
          venue_environment: 'sandbox',
        }),
      );
    });
  });
});
