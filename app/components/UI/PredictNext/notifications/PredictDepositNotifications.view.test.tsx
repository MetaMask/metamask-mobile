import '../../../../../tests/component-view/mocks';
import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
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
import { clearDepositToastAnnouncements } from './depositAnnouncements';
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

const renderApp = (
  venue: PredictConfiguredVenue = 'kalshi',
  { withToastHost = false }: { withToastHost?: boolean } = {},
) => {
  latestShell = renderPredictToastShell({
    useRegistrations,
    screen: <Text testID="arbitrary-open-screen">Wallet home</Text>,
    venue,
    name: 'PredictDepositNotificationsProbe',
    withToastHost,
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
    clearPayDepositSessions();
    clearDepositToastAnnouncements();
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

  it('shows the pending toast right after confirm for direct Base USDC and Relay routes', async () => {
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
      ['Adding funds', '\n', 'Your funds are on their way'],
      ['Adding funds', '\n', 'Your funds are on their way'],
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

  it('still shows the completion toast when the user leaves Kalshi after approving the transfer', async () => {
    const view = renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    registerSession();
    publishEvent('TransactionController:transactionStatusUpdated', {
      transactionMeta: makeKalshiPayTx(),
    });
    removePayDepositSession(TX_ID);

    // The user asked for this deposit, so it notifies on any screen and
    // after a switch away from Kalshi.
    view.selectVenue('polymarket');

    publishEvent('PredictFundingService:depositResolved', {
      venueId: KALSHI_VENUE_ID,
      deposit: credited,
    });

    expect(view.toastLabels()).toEqual([
      ['Adding funds', '\n', 'Your funds are on their way'],
      ['Ready to trade', '\n', '$25.50 added to your balance'],
    ]);
  });

  it('shows nothing when the user leaves before approving and the deposit later settles', async () => {
    const view = renderApp('kalshi', { withToastHost: true });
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
    removePayDepositSession(TX_ID);
    for (const deposit of [cancelled, credited]) {
      publishEvent('PredictFundingService:depositResolved', {
        venueId: KALSHI_VENUE_ID,
        deposit,
      });
    }

    expect(view.showToast).not.toHaveBeenCalled();
    expect(screen.queryByText('Ready to trade')).not.toBeOnTheScreen();
  });

  it('shows the failed banner with Try again and Close when an approved transfer fails before it is sent', async () => {
    jest
      .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
      .mockReturnValue('base-mainnet');
    const view = renderApp('kalshi', { withToastHost: true });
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
        error: { name: 'Error', message: 'quote expired' },
      }),
    });

    // The failure arrives before the pending banner mounts and replaces it.
    expect(
      await screen.findByText("Your account wasn't funded"),
    ).toBeOnTheScreen();
    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    expect(screen.getByText('Try again')).toBeOnTheScreen();
    expect(screen.queryByText('Adding funds')).not.toBeOnTheScreen();

    fireEvent.press(screen.getByText('Close'));

    expect(view.closeToast).toHaveBeenCalledTimes(1);
  });

  it('shows the neutral banner with Track and no retry when a submitted transfer stops being tracked', async () => {
    renderApp('kalshi', { withToastHost: true });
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
        hash: `0x${'cd'.repeat(32)}`,
        error: { name: 'Error', message: 'Transaction not found' },
      }),
    });

    expect(
      await screen.findByText('Deposit not confirmed yet'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('Track it before you add more funds'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Track')).toBeOnTheScreen();
    expect(screen.queryByText('Try again')).not.toBeOnTheScreen();
  });

  it('shows the error toast with Retry when an approved deposit fails and reopens MetaMask Pay on Retry', async () => {
    jest
      .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
      .mockReturnValue('base-mainnet');
    const addTransactionSpy = jest
      .spyOn(Engine.context.TransactionController, 'addTransaction')
      .mockReturnValue(new Promise(() => undefined));

    const view = renderApp('kalshi');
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
        error: { name: 'Error', message: 'quote expired' },
      }),
    });

    expect(view.toastLabels()[1]).toEqual([
      'Something went wrong',
      '\n',
      "Your account wasn't funded",
    ]);
    const { linkButtonOptions } = view.showToast.mock.calls[1][0] as {
      linkButtonOptions?: { label: string; onPress: () => void };
    };
    expect(linkButtonOptions?.label).toBe('Try again');

    act(() => {
      linkButtonOptions?.onPress();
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

  it('shows the error toast when a deposit resolves as failed and omits MetaMask Pay Retry for sandbox', async () => {
    jest
      .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
      .mockReturnValue('base-mainnet');
    const view = renderApp('kalshi');
    expect(
      await screen.findByTestId('arbitrary-open-screen'),
    ).toBeOnTheScreen();

    publishEvent('PredictFundingService:depositResolved', {
      venueId: KALSHI_VENUE_ID,
      deposit: makeFailedDeposit({
        chainId: BASE_SEPOLIA_DEPOSIT_NETWORK.chainId,
      }),
    });

    expect(view.toastLabels()).toEqual([
      ['Something went wrong', '\n', "Your account wasn't funded"],
    ]);
    expect(view.showToast.mock.calls[0][0]).not.toHaveProperty(
      'linkButtonOptions',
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
