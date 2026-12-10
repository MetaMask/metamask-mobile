/**
 * Component-view coverage for Glamsterdam (Amsterdam hardfork: EIP-2780 intrinsic
 * gas changes & EIP-8037 state-gas pricing) across confirmation gas fee UI, alerts,
 * custom gas modals, and transaction types (MMQA-2656).
 */
import '../../../../../../../../tests/component-view/mocks';
import React from 'react';
import { cloneDeep } from 'lodash';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { ApprovalType } from '@metamask/controller-utils';
import {
  GasFeeEstimateLevel,
  GasFeeEstimateType,
  TransactionEnvelopeType,
  TransactionStatus,
  TransactionType,
  UserFeeLevel,
  type TransactionBatchMeta,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { renderComponentViewScreen } from '../../../../../../../../tests/component-view/render';
import { describeForPlatforms } from '../../../../../../../../tests/component-view/platform';
import { stakingDepositConfirmationState } from '../../../../../../../util/test/confirm-data-helpers';
import Engine from '../../../../../../../core/Engine';
import { HardwareWalletProvider } from '../../../../../../../core/HardwareWallet/HardwareWalletProvider';
import { updateBgState } from '../../../../../../../core/redux/slices/engine';
import { strings } from '../../../../../../../../locales/i18n';
import {
  AlertModalSelectorsIDs,
  AlertTypeIDs,
  ConfirmationFooterSelectorIDs,
  ConfirmationRowComponentIDs,
  GasModalSelectorsIDs,
} from '../../../../ConfirmationView.testIds';
import { ConfirmationContextProvider } from '../../../../context/confirmation-context';
import { AlertsContextProvider } from '../../../../context/alert-system-context';
import { QRHardwareContextProvider } from '../../../../context/qr-hardware-context';
import { useGasLimitBelowMinimumAlert } from '../../../../hooks/alerts/useGasLimitBelowMinimumAlert';
import { useInsufficientBalanceAlert } from '../../../../hooks/alerts/useInsufficientBalanceAlert';
import { Footer } from '../../../footer';
import GasFeesDetailsRow from './gas-fee-details-row';

const TX_ID = '699ca2f0-e459-11ef-b6f6-d182277cf5e1';
const BATCH_ID = 'amsterdam-batch-id-0001';
const MAINNET_CHAIN_ID = '0x1';
const MAINNET_CLIENT_ID = 'mainnet';
const MAINNET_NATIVE_ASSET_ID = 'eip155:1/slip44:60';
const SENDER_ACCOUNT_ID = 'amsterdam-test-account-1';
const SENDER_ADDRESS = '0xdc47789de4ceff0e8fe9d15d728af7f17550c164';
const RECIPIENT_ADDRESS = '0x4fef9d741011476750a243ac70b9789a63dd47df';

// Realistic Amsterdam / Prague gas limits (see PR #40833 & EIP-2780 / EIP-8037)
const GAS_BELOW_EIP_2780_FLOOR_HEX = '0x2edf'; // 11,999
const GAS_EIP_2780_SELF_TRANSFER_HEX = '0x2ee0'; // 12,000 (EIP-2780 floor)
const GAS_LEGACY_SIMPLE_SEND_HEX = '0x5208'; // 21,000 (Prague native transfer)
const GAS_AMSTERDAM_NEW_ACCOUNT_HEX = '0x31f38'; // 204,600 (EIP-8037 transfer to unfunded account)
const GAS_AMSTERDAM_CONTRACT_DEPLOY_HEX = '0x16e360'; // 1,500,000 (~7x EIP-8037 deployment)
const GAS_CUSTOM_LARGE_DEPLOY_HEX = '0x4c4b40'; // 5,000,000 (no client-side upper cap)
const GAS_AMSTERDAM_7702_UPGRADE_HEX = '0xe2cd'; // 58,061 (measured 7702 upgrade, zero headroom)
const GAS_7702_UPGRADE_WITH_HEADROOM_HEX = '0x124f8'; // 75,000
const GAS_PRAGUE_7702_BATCH_HEX = '0x9d07'; // 40,199 (measured Prague 7702 batch)
const GAS_AMSTERDAM_7702_BATCH_HEX = '0xf32e'; // 62,254 (measured Amsterdam 7702 batch)
const GAS_AMSTERDAM_TX_BATCH_HEX = '0x41266'; // 266,854 (EIP-5792 batch)

// Deterministic EIP-1559 fee parameters on Mainnet with ETH = $2,000:
// estimatedBaseFee (20 Gwei) + medium priorityFee (1 Gwei) = 21 Gwei effective
const MAX_FEE_25_GWEI_HEX = '0x5d21dba00';
const PRIORITY_FEE_1_GWEI_HEX = '0x3b9aca00';
const GAS_PRICE_20_GWEI_HEX = '0x4a817c800';

// Balances for EIP-8037 insufficient-funds transition:
// value (0.001 ETH) + 21,000 * 25 Gwei (0.000525 ETH) = 0.001525 ETH <= 0.003 ETH (affordable on Prague)
// value (0.001 ETH) + 204,600 * 25 Gwei (0.005115 ETH) = 0.006115 ETH > 0.003 ETH (insufficient on Amsterdam)
const BALANCE_SUFFICIENT_FOR_PRAGUE_ONLY_ETH = '0.003';
const BALANCE_PLENTY_ETH = '2';
const SEND_VALUE_SMALL_HEX = '0x38d7ea4c68000'; // 0.001 ETH

const DETERMINISTIC_FEE_MARKET_ESTIMATES = {
  type: GasFeeEstimateType.FeeMarket,
  [GasFeeEstimateLevel.Low]: {
    maxFeePerGas: '0x59682f000', // 24 Gwei
    maxPriorityFeePerGas: '0x1dcd6500', // 0.5 Gwei
  },
  [GasFeeEstimateLevel.Medium]: {
    maxFeePerGas: MAX_FEE_25_GWEI_HEX, // 25 Gwei
    maxPriorityFeePerGas: PRIORITY_FEE_1_GWEI_HEX, // 1 Gwei
  },
  [GasFeeEstimateLevel.High]: {
    maxFeePerGas: '0x6fc23ac00', // 30 Gwei
    maxPriorityFeePerGas: '0x77359400', // 2 Gwei
  },
};

const DETERMINISTIC_GAS_FEE_CONTROLLER_STATE = {
  gasFeeEstimatesByChainId: {
    [MAINNET_CHAIN_ID]: {
      gasEstimateType: GasFeeEstimateType.FeeMarket,
      gasFeeEstimates: {
        estimatedBaseFee: '20',
        low: {
          minWaitTimeEstimate: 15000,
          maxWaitTimeEstimate: 30000,
          suggestedMaxFeePerGas: '24',
          suggestedMaxPriorityFeePerGas: '0.5',
        },
        medium: {
          minWaitTimeEstimate: 15000,
          maxWaitTimeEstimate: 30000,
          suggestedMaxFeePerGas: '25',
          suggestedMaxPriorityFeePerGas: '1',
        },
        high: {
          minWaitTimeEstimate: 15000,
          maxWaitTimeEstimate: 30000,
          suggestedMaxFeePerGas: '30',
          suggestedMaxPriorityFeePerGas: '2',
        },
      },
    },
  },
};

interface BuildTxStateOptions {
  type?: TransactionType;
  gas: `0x${string}`;
  gasLimitNoBuffer?: `0x${string}`;
  envelopeType?: TransactionEnvelopeType;
  balanceEth?: string;
  valueHex?: `0x${string}`;
  extraTxParams?: Record<string, unknown>;
  extraTxMeta?: Record<string, unknown>;
}

function buildConfirmationState({
  type = TransactionType.simpleSend,
  gas,
  gasLimitNoBuffer,
  envelopeType = TransactionEnvelopeType.feeMarket,
  balanceEth = BALANCE_PLENTY_ETH,
  valueHex = SEND_VALUE_SMALL_HEX,
  extraTxParams = {},
  extraTxMeta = {},
}: BuildTxStateOptions): Record<string, unknown> {
  const state = cloneDeep(stakingDepositConfirmationState) as Record<
    string,
    unknown
  >;
  const bg = (state.engine as { backgroundState: Record<string, unknown> })
    .backgroundState;

  const isLegacy = envelopeType === TransactionEnvelopeType.legacy;
  const txParams = isLegacy
    ? {
        from: SENDER_ADDRESS,
        to: RECIPIENT_ADDRESS,
        value: valueHex,
        gas,
        gasPrice: GAS_PRICE_20_GWEI_HEX,
        type: TransactionEnvelopeType.legacy,
        ...extraTxParams,
      }
    : {
        from: SENDER_ADDRESS,
        to: RECIPIENT_ADDRESS,
        value: valueHex,
        gas,
        maxFeePerGas: MAX_FEE_25_GWEI_HEX,
        maxPriorityFeePerGas: PRIORITY_FEE_1_GWEI_HEX,
        type: envelopeType,
        ...extraTxParams,
      };

  const txMeta = {
    id: TX_ID,
    chainId: MAINNET_CHAIN_ID,
    networkClientId: MAINNET_CLIENT_ID,
    origin: 'metamask',
    status: TransactionStatus.unapproved,
    type,
    userFeeLevel: UserFeeLevel.MEDIUM,
    gasLimitNoBuffer: gasLimitNoBuffer ?? gas,
    gasFeeEstimates: isLegacy
      ? {
          type: GasFeeEstimateType.GasPrice,
          gasPrice: GAS_PRICE_20_GWEI_HEX,
        }
      : DETERMINISTIC_FEE_MARKET_ESTIMATES,
    gasFeeTokens: [],
    simulationData: {
      nativeBalanceChange: {
        previousBalance: '0x1bc16d674ec80000',
        newBalance: '0x1bc16d674ec80000',
        difference: valueHex,
        isDecrease: true,
      },
      tokenBalanceChanges: [],
    },
    txParams,
    ...extraTxMeta,
  } as unknown as TransactionMeta;

  bg.CurrencyRateController = {
    currentCurrency: 'usd',
    currencyRates: {
      ETH: { conversionRate: 2000, usdConversionRate: 2000 },
    },
  };
  const existingAssetsController = bg.AssetsController as Record<
    string,
    unknown
  >;
  bg.AssetsController = {
    ...existingAssetsController,
    selectedCurrency: 'usd',
    assetsInfo: {
      ...(existingAssetsController?.assetsInfo as Record<string, unknown>),
      [MAINNET_NATIVE_ASSET_ID]: {
        type: 'native',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      },
    },
    assetsPrice: {
      ...(existingAssetsController?.assetsPrice as Record<string, unknown>),
      [MAINNET_NATIVE_ASSET_ID]: {
        assetPriceType: 'fungible',
        price: 2000,
        usdPrice: 2000,
        lastUpdated: 1732887955694,
      },
    },
    assetsBalance: {
      ...(existingAssetsController?.assetsBalance as Record<string, unknown>),
      [SENDER_ACCOUNT_ID]: {
        [MAINNET_NATIVE_ASSET_ID]: { amount: balanceEth },
      },
    },
  };
  const existingAccountsController = bg.AccountsController as {
    internalAccounts?: {
      accounts?: Record<string, unknown>;
      selectedAccount?: string;
    };
  };
  bg.AccountsController = {
    ...existingAccountsController,
    internalAccounts: {
      ...existingAccountsController?.internalAccounts,
      selectedAccount: SENDER_ACCOUNT_ID,
      accounts: {
        ...existingAccountsController?.internalAccounts?.accounts,
        [SENDER_ACCOUNT_ID]: {
          id: SENDER_ACCOUNT_ID,
          address: SENDER_ADDRESS,
          type: 'eip155:eoa',
          options: {},
          methods: [],
          scopes: ['eip155:0'],
          metadata: {
            name: 'Account 1',
            keyring: { type: 'HD Key Tree' },
            importTime: 0,
          },
        },
      },
    },
  };
  bg.GasFeeController = cloneDeep(DETERMINISTIC_GAS_FEE_CONTROLLER_STATE);
  bg.PreferencesController = {
    ...(bg.PreferencesController as Record<string, unknown>),
    useTransactionSimulations: false,
  };
  bg.TransactionController = {
    ...(bg.TransactionController as Record<string, unknown>),
    transactions: [txMeta],
    transactionBatches: [],
  };
  bg.ApprovalController = {
    pendingApprovals: {
      [TX_ID]: {
        id: TX_ID,
        origin: 'metamask',
        type: ApprovalType.Transaction,
        requestData: {
          txId: TX_ID,
          from: SENDER_ADDRESS,
          origin: 'metamask',
        },
        requestState: null,
        expectsResult: true,
      },
    },
    pendingApprovalCount: 1,
    approvalFlows: [],
  };

  return state;
}

function buildTransactionBatchState(
  gas: `0x${string}`,
): Record<string, unknown> {
  const state = buildConfirmationState({
    gas,
    type: TransactionType.batch,
  });
  const bg = (state.engine as { backgroundState: Record<string, unknown> })
    .backgroundState;

  const batchMeta = {
    id: BATCH_ID,
    chainId: MAINNET_CHAIN_ID,
    networkClientId: MAINNET_CLIENT_ID,
    origin: 'metamask.github.io',
    gas,
    gasFeeEstimates: DETERMINISTIC_FEE_MARKET_ESTIMATES,
    transactions: [],
  } as unknown as TransactionBatchMeta;

  bg.TransactionController = {
    ...(bg.TransactionController as Record<string, unknown>),
    transactions: [],
    transactionBatches: [batchMeta],
  };
  bg.ApprovalController = {
    pendingApprovals: {
      [BATCH_ID]: {
        id: BATCH_ID,
        origin: 'metamask.github.io',
        type: ApprovalType.TransactionBatch,
        requestData: {
          id: BATCH_ID,
        },
        requestState: null,
        expectsResult: true,
      },
    },
    pendingApprovalCount: 1,
    approvalFlows: [],
  };

  return state;
}

function syncEngineTransactionController(
  store: {
    getState: () => {
      engine: { backgroundState: Record<string, unknown> };
    };
    dispatch: (action: ReturnType<typeof updateBgState>) => void;
  },
  nextTransactionController: Record<string, unknown>,
): void {
  const engineSingleton = Engine as unknown as {
    state?: Record<string, unknown>;
  };
  engineSingleton.state = {
    ...engineSingleton.state,
    TransactionController: nextTransactionController,
  };

  act(() => {
    store.dispatch(
      updateBgState({
        key: 'TransactionController',
      }),
    );
  });
}

function updateTransactionInStore(
  store: {
    getState: () => {
      engine: { backgroundState: Record<string, unknown> };
    };
    dispatch: (action: ReturnType<typeof updateBgState>) => void;
  },
  patch: {
    gas?: `0x${string}`;
    gasLimitNoBuffer?: `0x${string}`;
    userFeeLevel?: UserFeeLevel;
  },
): void {
  const bg = store.getState().engine.backgroundState;
  const txController = bg.TransactionController as {
    transactions: TransactionMeta[];
  };
  const current = txController.transactions[0];
  const updated: TransactionMeta = {
    ...current,
    ...(patch.gasLimitNoBuffer !== undefined
      ? { gasLimitNoBuffer: patch.gasLimitNoBuffer }
      : {}),
    ...(patch.userFeeLevel !== undefined
      ? { userFeeLevel: patch.userFeeLevel }
      : {}),
    txParams: {
      ...current.txParams,
      ...(patch.gas !== undefined ? { gas: patch.gas } : {}),
    },
  };

  syncEngineTransactionController(store, {
    ...txController,
    transactions: [updated],
  });
}

function updateTransactionBatchGasInStore(
  store: {
    getState: () => {
      engine: { backgroundState: Record<string, unknown> };
    };
    dispatch: (action: ReturnType<typeof updateBgState>) => void;
  },
  gas: `0x${string}`,
): void {
  const bg = store.getState().engine.backgroundState;
  const txController = bg.TransactionController as {
    transactionBatches: TransactionBatchMeta[];
  };
  const current = txController.transactionBatches[0];

  syncEngineTransactionController(store, {
    ...txController,
    transactionBatches: [{ ...current, gas }],
  });
}

const GasConfirmationAlertsWrapper: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const gasLimitAlerts = useGasLimitBelowMinimumAlert();
  const insufficientBalanceAlerts = useInsufficientBalanceAlert();
  const alerts = React.useMemo(
    () => [...gasLimitAlerts, ...insufficientBalanceAlerts],
    [gasLimitAlerts, insufficientBalanceAlerts],
  );

  return (
    <AlertsContextProvider alerts={alerts}>{children}</AlertsContextProvider>
  );
};

const ConfirmationGasHarness: React.FC<{
  disableUpdate?: boolean;
}> = ({ disableUpdate = false }) => (
  <HardwareWalletProvider>
    <ConfirmationContextProvider>
      <GasConfirmationAlertsWrapper>
        <QRHardwareContextProvider>
          <GasFeesDetailsRow disableUpdate={disableUpdate} />
          <Footer />
        </QRHardwareContextProvider>
      </GasConfirmationAlertsWrapper>
    </ConfirmationContextProvider>
  </HardwareWalletProvider>
);

describeForPlatforms('Glamsterdam gas fee confirmation UI (MMQA-2656)', () => {
  let getNetworkConfigSpy: jest.SpyInstance;
  let updateGasFeesSpy: jest.SpyInstance;
  let setAdvancedGasFeeSpy: jest.SpyInstance;
  let originalEngineState: Record<string, unknown> | undefined;

  beforeEach(() => {
    const engineSingleton = Engine as unknown as {
      state?: Record<string, unknown>;
    };
    originalEngineState = engineSingleton.state;

    getNetworkConfigSpy = jest
      .spyOn(
        Engine.context.NetworkController,
        'getNetworkConfigurationByNetworkClientId',
      )
      .mockReturnValue({
        blockExplorerUrls: [],
        chainId: MAINNET_CHAIN_ID,
        defaultRpcEndpointIndex: 0,
        nativeCurrency: 'ETH',
        name: 'Ethereum Mainnet',
        rpcEndpoints: [],
      });

    updateGasFeesSpy = jest.spyOn(
      Engine.context.TransactionController,
      'updateTransactionGasFees',
    );
    updateGasFeesSpy.mockReset();

    setAdvancedGasFeeSpy = jest.spyOn(
      Engine.context.PreferencesController,
      'setAdvancedGasFee',
    );
    setAdvancedGasFeeSpy.mockReset();
  });

  afterEach(() => {
    const engineSingleton = Engine as unknown as {
      state?: Record<string, unknown>;
    };
    engineSingleton.state = originalEngineState;
    getNetworkConfigSpy.mockRestore();
    updateGasFeesSpy.mockRestore();
    setAdvancedGasFeeSpy.mockRestore();
  });

  describe('EIP-2780 intrinsic gas floor (12,000 gas)', () => {
    it('blocks confirm below 12,000, rejects 11999 in Advanced EIP-1559 modal, and unblocks after saving 12000', async () => {
      const state = buildConfirmationState({
        gas: GAS_BELOW_EIP_2780_FLOOR_HEX,
      });

      const { getByTestId, getByText, queryByTestId, queryByText, store } =
        renderComponentViewScreen(
          ConfirmationGasHarness,
          { name: 'GlamsterdamEip2780Floor' },
          { state },
        );

      await waitFor(() => {
        expect(getByTestId(AlertTypeIDs.INLINE_ALERT)).toBeOnTheScreen();
        expect(getByText('$0.50')).toBeOnTheScreen();
      });
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();
      expect(
        getByText(strings('alert_system.review_alerts')),
      ).toBeOnTheScreen();

      // Open the Low gas limit alert modal and verify EIP-2780 floor copy
      fireEvent.press(getByTestId(AlertTypeIDs.INLINE_ALERT));

      await waitFor(() => {
        expect(
          getByText(strings('alert_system.gas_limit_below_minimum.title')),
        ).toBeOnTheScreen();
      });
      expect(
        getByText(strings('alert_system.gas_limit_below_minimum.message')),
      ).toBeOnTheScreen();

      // Close alert modal and open Advanced EIP-1559 modal via network fee row
      fireEvent.press(
        getByTestId(AlertModalSelectorsIDs.ALERT_MODAL_ACKNOWLEDGE_BUTTON),
      );
      await waitFor(() => {
        expect(
          queryByText(strings('alert_system.gas_limit_below_minimum.title')),
        ).not.toBeOnTheScreen();
      });

      await waitFor(() => {
        expect(getByText('$0.50')).toBeOnTheScreen();
      });
      fireEvent.press(getByText('$0.50'));
      await waitFor(() => {
        expect(
          getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED),
        ).toBeOnTheScreen();
      });

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED));
      await waitFor(() => {
        expect(getByTestId(GasModalSelectorsIDs.GAS_INPUT)).toBeOnTheScreen();
      });

      // Entering 11999 triggers the EIP-2780 validation error and blocks Save
      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '11999',
      );
      await waitFor(() => {
        expect(
          getByText(strings('transactions.gas_modal.gas_limit_below_minimum')),
        ).toBeOnTheScreen();
      });
      fireEvent.press(getByText(strings('transactions.gas_modal.save')));
      expect(updateGasFeesSpy).not.toHaveBeenCalled();

      // Entering 12000 (EIP-2780 floor) clears the error and saves 0x2ee0
      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '12000',
      );
      await waitFor(() => {
        expect(
          queryByText(
            strings('transactions.gas_modal.gas_limit_below_minimum'),
          ),
        ).not.toBeOnTheScreen();
      });

      fireEvent.press(getByText(strings('transactions.gas_modal.save')));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        TX_ID,
        expect.objectContaining({
          gas: GAS_EIP_2780_SELF_TRANSFER_HEX,
          userFeeLevel: UserFeeLevel.CUSTOM,
        }),
      );

      // Simulate TransactionController updating state with 0x2ee0 (12,000)
      updateTransactionInStore(store, {
        gas: GAS_EIP_2780_SELF_TRANSFER_HEX,
        gasLimitNoBuffer: GAS_EIP_2780_SELF_TRANSFER_HEX,
        userFeeLevel: UserFeeLevel.CUSTOM,
      });

      await waitFor(() => {
        expect(queryByTestId(AlertTypeIDs.INLINE_ALERT)).not.toBeOnTheScreen();
      });
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeEnabled();
      expect(getByText(strings('confirm.confirm'))).toBeOnTheScreen();
    });

    it('enforces the 12,000 gas floor in AdvancedGasPriceModal for legacy transactions', async () => {
      const state = buildConfirmationState({
        gas: GAS_LEGACY_SIMPLE_SEND_HEX,
        envelopeType: TransactionEnvelopeType.legacy,
      });

      const { getByTestId, getByText, queryByText } = renderComponentViewScreen(
        ConfirmationGasHarness,
        { name: 'GlamsterdamLegacyGasModal' },
        { state },
      );

      await waitFor(() => {
        expect(getByText('$0.84')).toBeOnTheScreen();
      });

      fireEvent.press(getByText('$0.84'));
      await waitFor(() => {
        expect(
          getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED),
        ).toBeOnTheScreen();
      });

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED));
      await waitFor(() => {
        expect(
          getByTestId(GasModalSelectorsIDs.SAVE_GAS_PRICE_BUTTON),
        ).toBeOnTheScreen();
      });

      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '11999',
      );
      await waitFor(() => {
        expect(
          getByText(strings('transactions.gas_modal.gas_limit_below_minimum')),
        ).toBeOnTheScreen();
      });
      expect(
        getByTestId(GasModalSelectorsIDs.SAVE_GAS_PRICE_BUTTON),
      ).toBeDisabled();

      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '12000',
      );
      await waitFor(() => {
        expect(
          queryByText(
            strings('transactions.gas_modal.gas_limit_below_minimum'),
          ),
        ).not.toBeOnTheScreen();
      });

      fireEvent.press(getByTestId(GasModalSelectorsIDs.SAVE_GAS_PRICE_BUTTON));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        TX_ID,
        expect.objectContaining({
          gas: GAS_EIP_2780_SELF_TRANSFER_HEX,
          userFeeLevel: UserFeeLevel.CUSTOM,
        }),
      );
    });
  });

  describe('EIP-8037 state-gas pricing on simple send', () => {
    it('updates estimated network fee from EIP-2780 self-transfer (12,000) to EIP-8037 new account (204,600) and applies High speed', async () => {
      const state = buildConfirmationState({
        gas: GAS_EIP_2780_SELF_TRANSFER_HEX,
      });

      const { getByTestId, getByText, store } = renderComponentViewScreen(
        ConfirmationGasHarness,
        { name: 'GlamsterdamSimpleSendScaling' },
        { state },
      );

      await waitFor(() => {
        expect(getByText('$0.50')).toBeOnTheScreen();
      });

      updateTransactionInStore(store, {
        gas: GAS_AMSTERDAM_NEW_ACCOUNT_HEX,
        gasLimitNoBuffer: GAS_AMSTERDAM_NEW_ACCOUNT_HEX,
      });

      await waitFor(() => {
        expect(getByText('$8.59')).toBeOnTheScreen();
      });

      fireEvent.press(getByText('$8.59'));
      await waitFor(() => {
        expect(
          getByTestId(GasModalSelectorsIDs.GAS_OPTION_HIGH),
        ).toBeOnTheScreen();
      });

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_HIGH));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(TX_ID, {
        userFeeLevel: GasFeeEstimateLevel.High,
      });
    });

    it('raises blocking insufficient funds alert when gas jumps from Prague (21,000) to Amsterdam new-account (204,600)', async () => {
      const state = buildConfirmationState({
        gas: GAS_LEGACY_SIMPLE_SEND_HEX,
        balanceEth: BALANCE_SUFFICIENT_FOR_PRAGUE_ONLY_ETH,
        valueHex: SEND_VALUE_SMALL_HEX,
      });

      const { getByTestId, getByText, queryByTestId, store } =
        renderComponentViewScreen(
          ConfirmationGasHarness,
          { name: 'GlamsterdamInsufficientBalance' },
          { state },
        );

      await waitFor(() => {
        expect(getByText('$0.88')).toBeOnTheScreen();
      });
      expect(queryByTestId(AlertTypeIDs.INLINE_ALERT)).not.toBeOnTheScreen();
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeEnabled();

      // Increase gas to EIP-8037 new-account cost (204,600): max fee now exceeds 0.003 ETH balance
      updateTransactionInStore(store, {
        gas: GAS_AMSTERDAM_NEW_ACCOUNT_HEX,
        gasLimitNoBuffer: GAS_AMSTERDAM_NEW_ACCOUNT_HEX,
      });

      await waitFor(() => {
        expect(getByTestId(AlertTypeIDs.INLINE_ALERT)).toBeOnTheScreen();
      });
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();

      fireEvent.press(getByTestId(AlertTypeIDs.INLINE_ALERT));

      await waitFor(() => {
        expect(
          getByText(strings('alert_system.insufficient_balance.title')),
        ).toBeOnTheScreen();
      });
    });
  });

  describe('EIP-8037 high-gas contract deployment and interaction', () => {
    it('renders ~7x Amsterdam contract deployment fee (1,500,000 gas) and saves a 5,000,000 custom gas limit without upper-cap rejection', async () => {
      const state = buildConfirmationState({
        type: TransactionType.deployContract,
        gas: GAS_AMSTERDAM_CONTRACT_DEPLOY_HEX,
        extraTxParams: {
          to: undefined,
          data: '0x6080604052',
          value: '0x0',
        },
      });

      const { getByTestId, getByText } = renderComponentViewScreen(
        ConfirmationGasHarness,
        { name: 'GlamsterdamContractDeployment' },
        { state },
      );

      await waitFor(() => {
        expect(getByText('$63')).toBeOnTheScreen();
      });

      fireEvent.press(getByText('$63'));
      await waitFor(() => {
        expect(
          getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED),
        ).toBeOnTheScreen();
      });

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED));
      await waitFor(() => {
        expect(getByTestId(GasModalSelectorsIDs.GAS_INPUT)).toBeOnTheScreen();
      });

      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '5000000',
      );
      fireEvent.press(getByText(strings('transactions.gas_modal.save')));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        TX_ID,
        expect.objectContaining({
          gas: GAS_CUSTOM_LARGE_DEPLOY_HEX,
          userFeeLevel: UserFeeLevel.CUSTOM,
        }),
      );
    });
  });

  describe('EIP-7702 and EIP-5792 batch transactions on Amsterdam', () => {
    it('renders Amsterdam 7702 upgrade fee (58,061 gas) and allows saving custom headroom (75,000)', async () => {
      const state = buildConfirmationState({
        type: TransactionType.batch,
        gas: GAS_AMSTERDAM_7702_UPGRADE_HEX,
        envelopeType: TransactionEnvelopeType.setCode,
        extraTxParams: {
          to: SENDER_ADDRESS,
          value: '0x0',
          data: '0x',
          authorizationList: [
            { address: '0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B' },
          ],
        },
      });

      const { getByTestId, getByText } = renderComponentViewScreen(
        ConfirmationGasHarness,
        { name: 'Glamsterdam7702Upgrade' },
        { state },
      );

      await waitFor(() => {
        expect(getByText('$2.44')).toBeOnTheScreen();
      });

      fireEvent.press(getByText('$2.44'));
      await waitFor(() => {
        expect(
          getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED),
        ).toBeOnTheScreen();
      });

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED));
      await waitFor(() => {
        expect(getByTestId(GasModalSelectorsIDs.GAS_INPUT)).toBeOnTheScreen();
      });

      fireEvent.changeText(
        getByTestId(GasModalSelectorsIDs.GAS_INPUT),
        '75000',
      );
      fireEvent.press(getByText(strings('transactions.gas_modal.save')));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(
        TX_ID,
        expect.objectContaining({
          gas: GAS_7702_UPGRADE_WITH_HEADROOM_HEX,
          userFeeLevel: UserFeeLevel.CUSTOM,
        }),
      );
    });

    it('updates 7702 batch fee from Prague (40,199) to Amsterdam (62,254) and switches fee level', async () => {
      const state = buildConfirmationState({
        type: TransactionType.batch,
        gas: GAS_PRAGUE_7702_BATCH_HEX,
      });

      const { getByTestId, getByText, store } = renderComponentViewScreen(
        ConfirmationGasHarness,
        { name: 'Glamsterdam7702Batch' },
        { state },
      );

      await waitFor(() => {
        expect(getByText('$1.69')).toBeOnTheScreen();
      });

      updateTransactionInStore(store, {
        gas: GAS_AMSTERDAM_7702_BATCH_HEX,
        gasLimitNoBuffer: GAS_AMSTERDAM_7702_BATCH_HEX,
      });

      await waitFor(() => {
        expect(getByText('$2.61')).toBeOnTheScreen();
      });

      fireEvent.press(getByText('$2.61'));
      await waitFor(() => {
        expect(
          getByTestId(GasModalSelectorsIDs.GAS_OPTION_LOW),
        ).toBeOnTheScreen();
      });

      fireEvent.press(getByTestId(GasModalSelectorsIDs.GAS_OPTION_LOW));

      expect(updateGasFeesSpy).toHaveBeenCalledWith(TX_ID, {
        userFeeLevel: GasFeeEstimateLevel.Low,
      });
    });

    it('renders and updates EIP-5792 TransactionBatch gas fee on Amsterdam with editing disabled', async () => {
      const state = buildTransactionBatchState(GAS_PRAGUE_7702_BATCH_HEX);

      const { getByTestId, getByText, queryByTestId, store } =
        renderComponentViewScreen(
          () => <ConfirmationGasHarness disableUpdate />,
          { name: 'GlamsterdamTransactionBatch' },
          { state },
        );

      await waitFor(() => {
        expect(
          getByTestId(ConfirmationRowComponentIDs.GAS_FEES_DETAILS),
        ).toBeOnTheScreen();
      });
      await waitFor(() => {
        expect(getByText('$1.69')).toBeOnTheScreen();
      });

      updateTransactionBatchGasInStore(store, GAS_AMSTERDAM_TX_BATCH_HEX);

      await waitFor(() => {
        expect(getByText('$11.21')).toBeOnTheScreen();
      });

      // disableUpdate prevents opening the edit modal on batch confirmations
      fireEvent.press(getByText('$11.21'));
      expect(
        queryByTestId(GasModalSelectorsIDs.GAS_OPTION_ADVANCED),
      ).not.toBeOnTheScreen();
    });
  });
});
