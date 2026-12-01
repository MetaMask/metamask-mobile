import React from 'react';
import { act, waitFor } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import {
  TransactionStatus,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import TransactionNotification from './index';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../util/test/initial-root-state';
import Routes from '../../../../constants/navigation/Routes';
import NavigationService from '../../../../core/NavigationService';
import { selectLocalActivityItemsByIdentifier } from '../../../../selectors/activity';
import decodeTransaction from '../../TransactionElement/utils';
import { mapTransactionToActivityItem } from '../../Transactions/AssetDetailsActivityListItem.utils';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('../../../../core/NavigationService', () => ({
  __esModule: true,
  default: { navigation: { getCurrentRoute: jest.fn() } },
}));

jest.mock('../../../../selectors/activity', () => ({
  ...jest.requireActual('../../../../selectors/activity'),
  selectLocalActivityItemsByIdentifier: jest.fn(),
}));

jest.mock('../../TransactionElement/utils', () => ({
  __esModule: true,
  default: jest.fn().mockResolvedValue([{}, {}]),
}));

const mockGetCurrentRoute = jest.mocked(
  NavigationService.navigation.getCurrentRoute,
);
const mockSelectLocalActivityItemsByIdentifier = jest.mocked(
  selectLocalActivityItemsByIdentifier,
);

const TRANSACTION_ID = 'tx-1';
const TRANSACTION_HASH = '0xabc';

const createTransaction = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta => ({
  id: TRANSACTION_ID,
  chainId: '0xe708',
  networkClientId: 'linea-mainnet',
  hash: TRANSACTION_HASH,
  status: TransactionStatus.confirmed,
  time: 1,
  txParams: { from: '0x1', to: '0x2', nonce: '0x2d1' },
  ...overrides,
});

const renderTransactionNotification = (
  transaction: TransactionMeta = createTransaction(),
  smartTransactions: { txHash: string }[] = [],
) => {
  const onDismissComplete = jest.fn();
  const view = renderWithProvider(
    <TransactionNotification
      currentNotification={{
        id: 'notification-1',
        status: 'success',
        transaction: { id: TRANSACTION_ID, nonce: '721' },
      }}
      onClose={jest.fn()}
      onDismissComplete={onDismissComplete}
      dismissDuration={5000}
    />,
    {
      state: {
        engine: {
          backgroundState: {
            ...backgroundState,
            TransactionController: {
              ...backgroundState.TransactionController,
              transactions: [transaction],
            },
            SmartTransactionsController: {
              smartTransactionsState: {
                smartTransactions: {
                  '0x1': smartTransactions,
                },
              },
            },
          },
        },
      },
    },
  );
  return { ...view, onDismissComplete };
};

const mockToast = jest.mocked(toast);

const lastToastOptions = () => {
  const { calls } = mockToast.mock;
  return calls[calls.length - 1][0];
};

const pressNotification = async () => {
  await waitFor(() => expect(mockToast).toHaveBeenCalled());
  act(() => {
    lastToastOptions().titleProps?.onPress?.({} as never);
  });
};

describe('TransactionNotification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetCurrentRoute.mockReturnValue(undefined);
    mockSelectLocalActivityItemsByIdentifier.mockReturnValue(
      new Map([
        [
          TRANSACTION_ID,
          mapTransactionToActivityItem({ transaction: createTransaction() }),
        ],
      ]),
    );
  });

  it('shows the transaction as a toast once it is decoded', async () => {
    renderTransactionNotification();

    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    expect(lastToastOptions()).toMatchObject({
      hasNoTimeout: true,
      severity: ToastSeverity.Success,
    });
  });

  it('uses the decoded notification key as the toast title', async () => {
    jest
      .mocked(decodeTransaction)
      .mockResolvedValueOnce([{ notificationKey: 'Decoded title' }, {}]);

    renderTransactionNotification();

    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    expect(lastToastOptions().title).toBe('Decoded title');
  });

  it('shows the toast when the transaction is not found', async () => {
    renderTransactionNotification(createTransaction({ id: 'another-tx' }));

    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
  });

  it('does not show a submitted notification for a smart transaction', async () => {
    renderTransactionNotification(
      createTransaction({ status: TransactionStatus.submitted }),
      [{ txHash: TRANSACTION_HASH }],
    );

    await waitFor(() => expect(decodeTransaction).toHaveBeenCalled());
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('opens the redesigned activity details and dismisses the toast when pressed', async () => {
    const { onDismissComplete } = renderTransactionNotification();

    await pressNotification();

    expect(onDismissComplete).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(2);
    expect(mockNavigate).toHaveBeenNthCalledWith(1, Routes.TRANSACTIONS_VIEW);
    expect(mockNavigate).toHaveBeenNthCalledWith(2, Routes.ACTIVITY_DETAILS, {
      chainId: 'eip155:59144',
      txIdentifier: TRANSACTION_ID,
    });
  });

  it.each([
    [
      'Activity details by the transaction id',
      Routes.ACTIVITY_DETAILS,
      { chainId: 'eip155:59144', txIdentifier: TRANSACTION_ID },
    ],
    [
      'Activity details by the transaction hash',
      Routes.ACTIVITY_DETAILS,
      { chainId: 'eip155:59144', txIdentifier: TRANSACTION_HASH },
    ],
    [
      'Activity details by the hash in a different case',
      Routes.ACTIVITY_DETAILS,
      { chainId: 'eip155:59144', txIdentifier: '0xABC' },
    ],
    [
      'the confirmations details by the transaction id',
      Routes.TRANSACTION_DETAILS,
      { transactionId: TRANSACTION_ID },
    ],
  ])(
    'does not navigate again when %s is already open',
    async (_label, name, params) => {
      mockGetCurrentRoute.mockReturnValue({ key: 'details', name, params });
      const { onDismissComplete } = renderTransactionNotification();

      await pressNotification();

      expect(onDismissComplete).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    },
  );

  it("navigates when another transaction's details are open", async () => {
    mockGetCurrentRoute.mockReturnValue({
      key: 'details',
      name: Routes.ACTIVITY_DETAILS,
      params: { chainId: 'eip155:59144', txIdentifier: '0xdef' },
    });
    renderTransactionNotification();

    await pressNotification();

    expect(mockNavigate).toHaveBeenNthCalledWith(2, Routes.ACTIVITY_DETAILS, {
      chainId: 'eip155:59144',
      txIdentifier: TRANSACTION_ID,
    });
  });

  it('falls back to the confirmations details when the redesigned screen cannot resolve the transaction', async () => {
    mockSelectLocalActivityItemsByIdentifier.mockReturnValue(new Map());
    renderTransactionNotification();

    await pressNotification();

    expect(mockNavigate).toHaveBeenNthCalledWith(
      2,
      Routes.TRANSACTION_DETAILS,
      {
        transactionId: TRANSACTION_ID,
      },
    );
  });

  it('falls back to the confirmations details without throwing when the chain id is malformed', async () => {
    renderTransactionNotification(createTransaction({ chainId: '0xzz' }));

    await pressNotification();

    expect(mockNavigate).toHaveBeenNthCalledWith(
      2,
      Routes.TRANSACTION_DETAILS,
      {
        transactionId: TRANSACTION_ID,
      },
    );
  });
});
