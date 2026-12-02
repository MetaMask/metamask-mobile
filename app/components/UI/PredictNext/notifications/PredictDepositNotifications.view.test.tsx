import '../../../../../tests/component-view/mocks';
import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { act, screen } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';

import { routeControllerMessengerEventsTo } from '../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictToastShell } from '../../../../../tests/component-view/renderers/predictNext';
import Engine from '../../../../core/Engine';
import { usePredictToastRegistrations } from '../../Predict/hooks/usePredictToastRegistrations';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../config/depositEnvironment';
import cancelled from '../contracts/v1/fixtures/funding-contract/cancelled.json';
import credited from '../contracts/v1/fixtures/funding-contract/credited.json';
import needsReview from '../contracts/v1/fixtures/funding-contract/needs-review.json';
import { depositTransferRequestId } from '../funding/deposit/depositTransferExecutor';
import { makeFailedDeposit } from '../funding/deposit/testUtils';
import {
  addPayDepositSession,
  clearPayDepositSessions,
  removePayDepositSession,
} from '../funding/payDeposit/payDepositSessions';
import type { PredictConfiguredVenue } from '../implementation/types';
import type { PredictHex } from '../types';
import {
  usePredictDepositToastRegistrations,
  usePredictOrderToastRegistrations,
} from '.';

const SELECTED_ACCOUNT: PredictHex =
  '0x0000000000000000000000000000000000000001';
const TX_ID = 'tx-kalshi-pay-1';
const OPERATION_ID = credited.operationId;

let rootMessenger: Messenger<MockAnyNamespace, never, never>;
let restoreControllerEvents: (() => void) | undefined;
let latestShell: ReturnType<typeof renderPredictToastShell> | undefined;

const useRegistrations = () => {
  const legacy = usePredictToastRegistrations();
  const orders = usePredictOrderToastRegistrations();
  const deposits = usePredictDepositToastRegistrations();
  return useMemo(
    () => [...legacy, ...orders, ...deposits],
    [legacy, orders, deposits],
  );
};

const renderApp = (venue: PredictConfiguredVenue = 'kalshi') => {
  latestShell = renderPredictToastShell({
    useRegistrations,
    screen: <Text testID="arbitrary-open-screen">Wallet home</Text>,
    venue,
    name: 'PredictDepositNotificationsProbe',
  });
  return latestShell;
};

const publishEvent = (event: string, payload: unknown) => {
  act(() => {
    (
      rootMessenger as unknown as {
        publish: (name: string, data: unknown) => void;
      }
    ).publish(event, payload);
  });
};

const makeKalshiPayTx = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta => ({
  id: TX_ID,
  chainId: '0x2105',
  networkClientId: 'base-mainnet',
  status: TransactionStatus.approved,
  time: Date.now(),
  type: TransactionType.predictKalshiDeposit,
  requestId: depositTransferRequestId(OPERATION_ID),
  txParams: {
    from: SELECTED_ACCOUNT,
    to: BASE_DEPOSIT_NETWORK.usdc.address,
    data: '0xa9059cbb',
    value: '0x0',
  },
  ...overrides,
});

const registerSession = (txId = TX_ID) => {
  addPayDepositSession({
    transactionId: txId,
    venueId: KALSHI_VENUE_ID,
    from: SELECTED_ACCOUNT,
    network: BASE_DEPOSIT_NETWORK,
    networkClientId: 'base-mainnet',
  });
};

describe('Predict deposit notifications', () => {
  beforeEach(() => {
    jest.mocked(toast).mockClear();
    clearPayDepositSessions();
    rootMessenger = new Messenger({ namespace: MOCK_ANY_NAMESPACE });
    restoreControllerEvents = routeControllerMessengerEventsTo(rootMessenger);
  });

  afterEach(() => {
    clearPayDepositSessions();
    restoreControllerEvents?.();
    restoreControllerEvents = undefined;
    latestShell?.restoreEngineState();
    latestShell = undefined;
    jest.restoreAllMocks();
  });

  it('shows the Legacy pending toast right after confirm for direct Base USDC and Relay routes', async () => {
    const view = renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    registerSession('tx-direct');
    publishEvent('TransactionController:transactionStatusUpdated', {
      transactionMeta: makeKalshiPayTx({ id: 'tx-direct' }),
    });

    registerSession('tx-relay');
    publishEvent('TransactionController:transactionStatusUpdated', {
      transactionMeta: makeKalshiPayTx({
        id: 'tx-relay',
        isExternalSign: true,
        hash: undefined,
      }),
    });

    expect(view.showToast).toHaveBeenCalledTimes(2);
    expect(view.toastLabels()).toEqual([
      ['Adding funds', '\n', 'Available in 1 min'],
      ['Adding funds', '\n', 'Available in 1 min'],
    ]);
    expect(view.showToast.mock.calls[0][0].closeButtonOptions.label).toBe(
      'Track',
    );
  });

  it('does not show the pending toast on relaunch or for sandbox tokenMethodTransfer transactions', async () => {
    const view = renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    // No PayDepositSession in memory: simulates resume after relaunch.
    publishEvent('TransactionController:transactionStatusUpdated', {
      transactionMeta: makeKalshiPayTx({ id: 'tx-resumed' }),
    });

    // Plain ERC-20 transfer (sandbox / PredictDepositScreen wallet fallback).
    registerSession('tx-sandbox');
    publishEvent('TransactionController:transactionStatusUpdated', {
      transactionMeta: makeKalshiPayTx({
        id: 'tx-sandbox',
        type: TransactionType.tokenMethodTransfer,
      }),
    });

    expect(view.showToast).not.toHaveBeenCalled();
  });

  it('shows Legacy completion toast on any open screen when a deposit completes', async () => {
    const view = renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    // Switch Active Venue away from Kalshi; toast still fires on whichever screen is open.
    view.selectVenue('polymarket');

    publishEvent('PredictFundingService:depositResolved', {
      venueId: KALSHI_VENUE_ID,
      deposit: credited,
    });

    expect(view.showToast).toHaveBeenCalledTimes(1);
    expect(view.toastLabels()).toEqual([
      ['Ready to trade', '\n', '$25.50 added to your balance'],
    ]);
  });

  it('shows Legacy error toast with Retry when an approved deposit fails and reopens MetaMask Pay on Retry', async () => {
    jest
      .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
      .mockReturnValue('base-mainnet');
    const addTransactionSpy = jest
      .spyOn(Engine.context.TransactionController, 'addTransaction')
      .mockReturnValue(new Promise(() => undefined));

    renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    registerSession();
    publishEvent('TransactionController:transactionStatusUpdated', {
      transactionMeta: makeKalshiPayTx(),
    });
    removePayDepositSession(TX_ID);
    publishEvent('TransactionController:transactionStatusUpdated', {
      transactionMeta: makeKalshiPayTx({
        status: TransactionStatus.failed,
        error: { name: 'Error', message: 'reverted' },
      }),
    });

    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Something went wrong',
        description: "Your account wasn't funded",
        severity: ToastSeverity.Danger,
        actionButtonLabel: 'Try again',
        actionButtonOnPress: expect.any(Function),
      }),
    );

    const onRetry = jest.mocked(toast).mock.calls[0][0].actionButtonOnPress;
    act(() => {
      onRetry?.({} as never);
    });

    expect(addTransactionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        from: SELECTED_ACCOUNT,
        to: BASE_DEPOSIT_NETWORK.usdc.address,
      }),
      expect.objectContaining({
        networkClientId: 'base-mainnet',
        type: TransactionType.predictKalshiDeposit,
      }),
    );
  });

  it('shows Legacy error toast when a deposit resolves as failed and omits MetaMask Pay Retry for sandbox', async () => {
    jest
      .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
      .mockReturnValue('base-mainnet');
    renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    publishEvent('PredictFundingService:depositResolved', {
      venueId: KALSHI_VENUE_ID,
      deposit: makeFailedDeposit({
        chainId: BASE_SEPOLIA_DEPOSIT_NETWORK.chainId,
      }),
    });

    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Something went wrong',
        description: "Your account wasn't funded",
        severity: ToastSeverity.Danger,
      }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.not.objectContaining({
        actionButtonLabel: expect.anything(),
      }),
    );
  });

  it('does not toast cancelled, under_review, or wallet-rejected deposits', async () => {
    const view = renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    registerSession();
    publishEvent('TransactionController:transactionStatusUpdated', {
      transactionMeta: makeKalshiPayTx({
        status: TransactionStatus.rejected,
        error: {
          name: 'Error',
          code: '4001',
          message: 'User rejected the request.',
        },
      }),
    });

    for (const deposit of [cancelled, needsReview]) {
      publishEvent('PredictFundingService:depositResolved', {
        venueId: KALSHI_VENUE_ID,
        deposit,
      });
    }

    expect(view.showToast).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('keeps legacy Polymarket notifications working alongside deposit notifications', async () => {
    const view = renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    publishEvent('PredictController:transactionStatusChanged', {
      type: 'order',
      status: 'confirmed',
      senderAddress: SELECTED_ACCOUNT,
      marketId: 'polymarket-market-1',
    });

    expect(view.showToast).toHaveBeenCalledTimes(1);
    expect(view.toastTitles()[0]).toBe('Prediction placed');
  });
});
