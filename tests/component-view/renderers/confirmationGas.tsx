import '../mocks';
import React from 'react';
import { act } from '@testing-library/react-native';
import {
  UserFeeLevel,
  type TransactionBatchMeta,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../app/core/Engine';
import { HardwareWalletProvider } from '../../../app/core/HardwareWallet/HardwareWalletProvider';
import { updateBgState } from '../../../app/core/redux/slices/engine';
import { ConfirmationContextProvider } from '../../../app/components/Views/confirmations/context/confirmation-context';
import { AlertsContextProvider } from '../../../app/components/Views/confirmations/context/alert-system-context';
import { QRHardwareContextProvider } from '../../../app/components/Views/confirmations/context/qr-hardware-context';
import { useGasLimitBelowMinimumAlert } from '../../../app/components/Views/confirmations/hooks/alerts/useGasLimitBelowMinimumAlert';
import { useInsufficientBalanceAlert } from '../../../app/components/Views/confirmations/hooks/alerts/useInsufficientBalanceAlert';
import { Footer } from '../../../app/components/Views/confirmations/components/footer';
import GasFeesDetailsRow from '../../../app/components/Views/confirmations/components/rows/transactions/gas-fee-details-row/gas-fee-details-row';
import { renderComponentViewScreen } from '../render';
import {
  initialStateConfirmationGas,
  initialStateTransactionBatchGas,
  type ConfirmationGasStateOptions,
} from '../presets/confirmationGas';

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

export interface RenderConfirmationGasOptions
  extends ConfirmationGasStateOptions {
  disableUpdate?: boolean;
  screenName?: string;
}

/**
 * Mounts GasFeesDetailsRow + Footer wired to real confirmation contexts,
 * gas-limit / insufficient-balance alerts, and Redux state.
 */
export function renderConfirmationGasView({
  disableUpdate = false,
  screenName = 'ConfirmationGasView',
  ...stateOptions
}: RenderConfirmationGasOptions): ReturnType<typeof renderComponentViewScreen> {
  const state = initialStateConfirmationGas(stateOptions);

  return renderComponentViewScreen(
    () => <ConfirmationGasHarness disableUpdate={disableUpdate} />,
    { name: screenName },
    { state },
  );
}

/**
 * Mounts GasFeesDetailsRow (read-only) + Footer for an EIP-5792 TransactionBatch.
 */
export function renderTransactionBatchGasView(
  gas: `0x${string}`,
  screenName = 'TransactionBatchGasView',
): ReturnType<typeof renderComponentViewScreen> {
  const state = initialStateTransactionBatchGas(gas);

  return renderComponentViewScreen(
    () => <ConfirmationGasHarness disableUpdate />,
    { name: screenName },
    { state },
  );
}

interface BackgroundStateStore {
  getState: () => {
    engine: { backgroundState: Record<string, unknown> };
  };
  dispatch: (action: ReturnType<typeof updateBgState>) => void;
}

function syncEngineTransactionController(
  store: BackgroundStateStore,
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

/**
 * Dispatches a TransactionController state update for the active transaction.
 */
export function updateConfirmationGasInStore(
  store: BackgroundStateStore,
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

/**
 * Dispatches a TransactionController state update for the active TransactionBatch.
 */
export function updateTransactionBatchGasInStore(
  store: BackgroundStateStore,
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
