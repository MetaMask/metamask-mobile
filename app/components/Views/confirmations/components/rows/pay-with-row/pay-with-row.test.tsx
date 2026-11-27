import React from 'react';
import { type PaymentMethod } from '@metamask/ramps-controller';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import { TransactionType } from '@metamask/transaction-controller';
import { useNavigation } from '@react-navigation/native';
import { act, fireEvent } from '@testing-library/react-native';
import { merge } from 'lodash';
import { Text as MockText } from 'react-native';

import { PayWithRow } from './pay-with-row';
import { NonEvmTokenIconProps, TokenIconProps } from '../../token-icon';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { useAccountNoFundsAlert } from '../../../hooks/alerts/useAccountNoFundsAlert';
import { useTransactionPaySelectedFiatPaymentMethod } from '../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod';
import { useTransactionPayAvailableTokens } from '../../../hooks/pay/useTransactionPayAvailableTokens';
import Routes from '../../../../../../constants/navigation/Routes';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import { isHardwareAccount } from '../../../../../../util/address';
import { useConfirmationMetricEvents } from '../../../hooks/metrics/useConfirmationMetricEvents';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { useParams } from '../../../../../../util/navigation/navUtils';
import useMoneyAccountBalance from '../../../../../UI/Money/hooks/useMoneyAccountBalance';
import { useIsMoneyAccountFlagDefault } from '../../../hooks/pay/useIsMoneyAccountFlagDefault';
import { usePayTokenAccountBalance } from '../../../hooks/pay/usePayTokenAccountBalance';
import {
  usePerpsTransferBalance,
  usePerpsTransferTarget,
} from '../../../hooks/pay/usePerpsTransferTarget';
import { TransactionPayComponentIDs } from '../../../ConfirmationView.testIds';

jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
jest.mock('../../../../../../util/navigation/navUtils');
jest.mock('../../../hooks/pay/useIsMoneyAccountFlagDefault');
jest.mock('../../../hooks/pay/usePerpsTransferTarget');
jest.mock('../../../hooks/pay/usePayTokenAccountBalance');
jest.mock('../../../../../UI/Money/hooks/useMoneyAccountBalance');
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/pay/useTransactionPayWithdraw');
jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod');
jest.mock('../../../../../../util/address');
jest.mock('../../../hooks/metrics/useConfirmationMetricEvents');
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

jest.mock('../../../hooks/pay/useTransactionPayToken', () => ({
  useTransactionPayToken: jest.fn(),
}));
jest.mock('../../../hooks/pay/useTransactionPayWithdraw', () => ({
  useTransactionPayWithdraw: jest.fn(),
}));
jest.mock('../../../hooks/pay/useTransactionPayData', () => ({
  useTransactionPayRequiredTokens: jest.fn(),
}));
jest.mock('../../../hooks/alerts/useAccountNoFundsAlert', () => ({
  useAccountNoFundsAlert: jest.fn(() => []),
}));
jest.mock(
  '../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod',
  () => ({
    useTransactionPaySelectedFiatPaymentMethod: jest.fn(),
  }),
);
jest.mock('../../../hooks/pay/useTransactionPayAvailableTokens', () => ({
  useTransactionPayAvailableTokens: jest.fn(),
}));
jest.mock('../../../../../../util/address');
jest.mock('../../../hooks/metrics/useConfirmationMetricEvents', () => ({
  useConfirmationMetricEvents: jest.fn(),
}));

jest.mock('../../token-icon/', () => ({
  TokenIcon: (props: TokenIconProps) => (
    <>
      <MockText>{`${props.address} ${props.chainId}`}</MockText>
      <MockText testID="token-icon-symbol">{`icon-symbol:${props.symbol ?? ''}`}</MockText>
    </>
  ),
  NonEvmTokenIcon: (props: NonEvmTokenIconProps) => (
    <MockText>{`non-evm-icon:${props.assetId}`}</MockText>
  ),
  TokenIconVariant: { Default: 'default', Row: 'row', Hero: 'hero' },
}));

const HOST_VIEW_TYPE: string = 'View';

type TestNode = ReturnType<ReturnType<typeof render>['getByTestId']>;

function findParentView(node: TestNode | null): TestNode | null {
  let current = node?.parent ?? null;
  while (current && current.type !== HOST_VIEW_TYPE) {
    current = current.parent;
  }
  return current;
}

function findChildView(
  node: TestNode | string | undefined,
): TestNode | undefined {
  if (!node || typeof node === 'string') {
    return undefined;
  }
  if (node.type === HOST_VIEW_TYPE) {
    return node;
  }
  return node.children
    .map((child) => findChildView(child))
    .find((view): view is TestNode => view !== undefined);
}

const ADDRESS_MOCK = '0x1234567890abcdef1234567890abcdef12345678';
const CHAIN_ID_MOCK = '0x123';

const STATE_MOCK = {
  engine: {
    backgroundState,
  },
};

function render() {
  return renderWithProvider(<PayWithRow />, { state: STATE_MOCK });
}

describe('PayWithRow', () => {
  const navigateMock = jest.fn();
  const isHardwareAccountMock = jest.mocked(isHardwareAccount);
  const useConfirmationMetricEventsMock = jest.mocked(
    useConfirmationMetricEvents,
  );
  const useTransactionPayWithdrawMock = jest.mocked(useTransactionPayWithdraw);
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const useParamsMock = jest.mocked(useParams);
  const mockSetConfirmationMetric = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();

    useParamsMock.mockReturnValue({});

    useConfirmationMetricEventsMock.mockReturnValue({
      setConfirmationMetric: mockSetConfirmationMetric,
    } as never);

    useTransactionPayWithdrawMock.mockReturnValue({
      isWithdraw: false,
      canSelectWithdrawToken: false,
    });

    useTransactionPayRequiredTokensMock.mockReturnValue(undefined as never);

    jest
      .mocked(useTransactionPaySelectedFiatPaymentMethod)
      .mockReturnValue(undefined);

    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: {
        assetId: `eip155:${parseInt(CHAIN_ID_MOCK, 16)}/erc20:${ADDRESS_MOCK}`,
        balanceHuman: '0',
        balanceFiat: '$0',
        balanceRaw: '0',
        balanceUsd: '0',
        decimals: 4,
        symbol: 'test',
      },
      setPayToken: jest.fn(),
    });

    jest.mocked(useNavigation).mockReturnValue({
      navigate: navigateMock,
    } as never);

    jest.mocked(useTransactionMetadataRequest).mockReturnValue(undefined);
    jest.mocked(useMoneyAccountBalance).mockReturnValue({
      withdrawableFiatFormatted: undefined,
    } as ReturnType<typeof useMoneyAccountBalance>);

    isHardwareAccountMock.mockReturnValue(false);

    jest.mocked(useAccountNoFundsAlert).mockReturnValue([]);
    jest.mocked(useIsMoneyAccountFlagDefault).mockReturnValue(false);
    jest
      .mocked(useTransactionPayAvailableTokens)
      .mockReturnValue({ availableTokens: [], hasTokens: true });
    jest.mocked(usePayTokenAccountBalance).mockReturnValue({
      balanceUsd: '0',
      balanceRaw: '0',
    });
  });

  it('renders selected pay token', async () => {
    const { getByText } = render();
    expect(getByText(`${ADDRESS_MOCK} ${CHAIN_ID_MOCK}`)).toBeDefined();
  });

  it('navigates to token picker on token pill click', async () => {
    const { getByText } = render();

    await act(() => {
      fireEvent.press(getByText(`${ADDRESS_MOCK} ${CHAIN_ID_MOCK}`));
    });

    expect(navigateMock).toHaveBeenCalledWith(
      Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET,
      expect.any(Object),
    );
  });

  it('renders a selected Solana source from the Pay payment token', () => {
    const assetId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501';
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: {
        assetId,
        balanceFiat: '300',
        balanceHuman: '2',
        balanceRaw: '2000000000',
        balanceUsd: '300',
        decimals: 9,
        symbol: 'SOL',
      },
      setPayToken: jest.fn(),
    });
    jest.mocked(usePayTokenAccountBalance).mockReturnValue({
      balanceUsd: '300',
      balanceRaw: '2000000000',
    });

    const { getByText, getByTestId } = render();

    expect(getByText(`non-evm-icon:${assetId}`)).toBeDefined();
    expect(getByTestId('pay-with-symbol')).toHaveTextContent('SOL ($300)');
    expect(getByTestId('pay-with-balance')).toHaveTextContent('($300)');
  });

  it('renders skeleton when no pay token selected but tokens are available', () => {
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
    });

    const { getByTestId } = render();

    expect(getByTestId('pay-with-row-skeleton')).toBeDefined();
  });

  it('renders empty state when no pay token and no available tokens', () => {
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
    });
    jest
      .mocked(useTransactionPayAvailableTokens)
      .mockReturnValue({ availableTokens: [], hasTokens: false });

    const { getByTestId, queryByTestId } = render();

    expect(queryByTestId('pay-with-row-skeleton')).toBeNull();
    expect(getByTestId('pay-with-symbol')).toHaveTextContent(
      'Select payment method',
    );
  });

  it('does not re-render on parent re-render with identical props', () => {
    const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
    const { rerender } = render();
    const initialRenderCallCount = useTransactionPayTokenMock.mock.calls.length;

    rerender(<PayWithRow />);

    expect(useTransactionPayTokenMock).toHaveBeenCalledTimes(
      initialRenderCallCount,
    );
  });

  it('disables edit if hardware wallet', async () => {
    isHardwareAccountMock.mockReturnValue(true);

    const { getByText } = render();

    await act(() => {
      fireEvent.press(getByText(`${ADDRESS_MOCK} ${CHAIN_ID_MOCK}`));
    });

    expect(navigateMock).not.toHaveBeenCalled();
  });

  describe('metrics', () => {
    it('sets mm_pay_token_list_opened when pay with row pressed', async () => {
      const { getByText } = render();

      await act(() => {
        fireEvent.press(getByText(`${ADDRESS_MOCK} ${CHAIN_ID_MOCK}`));
      });

      expect(mockSetConfirmationMetric).toHaveBeenCalledWith({
        properties: {
          mm_pay_token_list_opened: true,
        },
      });
    });
  });

  describe('balance formatting', () => {
    it('truncates balance to 2 decimal places with ROUND_DOWN', () => {
      jest.mocked(usePayTokenAccountBalance).mockReturnValue({
        balanceUsd: '1234.999',
        balanceRaw: '0',
      });

      const { getByTestId } = render();
      const balanceEl = getByTestId('pay-with-balance');

      expect(balanceEl).toHaveTextContent('($1,234.99)');
      expect(balanceEl).not.toHaveTextContent('1,235');
    });
  });

  describe('perps account transfer', () => {
    beforeEach(() => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });
      jest.mocked(usePerpsTransferTarget).mockReturnValue('lighter');
      jest.mocked(usePerpsTransferBalance).mockReturnValue('$4,718.18');
    });

    it('shows the selected Perps balance with the "To" label', () => {
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: {
          assetId: 'lighter:mainnet/perps:usdc',
          balanceHuman: '0',
          balanceFiat: '$0',
          balanceRaw: '0',
          balanceUsd: '0',
          decimals: 6,
          symbol: 'USDC',
        },
        setPayToken: jest.fn(),
      });

      const { getByText, getByTestId } = render();

      expect(getByText('To')).toBeDefined();
      expect(getByTestId('pay-with-symbol')).toHaveTextContent(
        'Lighter balance ($4,718.18)',
      );
    });

    it('opens the bottom sheet on press', () => {
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: {
          assetId: 'hyperliq:mainnet/perps:usdc',
          balanceHuman: '0',
          balanceFiat: '$0',
          balanceRaw: '0',
          balanceUsd: '0',
          decimals: 6,
          symbol: 'USDC',
        },
        setPayToken: jest.fn(),
      });

      const { getByText } = render();

      act(() => {
        fireEvent.press(getByText('Hyperliquid balance', { exact: false }));
      });

      expect(navigateMock).toHaveBeenCalledWith(
        Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET,
        expect.any(Object),
      );
    });

    it('shows the selected Perps balance with the "Pay with" label on a Perps deposit', () => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: false,
        canSelectWithdrawToken: false,
      });
      jest.mocked(usePerpsTransferTarget).mockReturnValue(undefined);
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: {
          assetId: 'hyperliq:mainnet/perps:usdc',
          balanceHuman: '0',
          balanceFiat: '$0',
          balanceRaw: '0',
          balanceUsd: '0',
          decimals: 6,
          symbol: 'USDC',
        },
        setPayToken: jest.fn(),
      });

      const { getByText, getByTestId, queryByText } = render();

      expect(getByText('Pay with')).toBeDefined();
      expect(queryByText('To')).toBeNull();
      expect(getByTestId('pay-with-symbol')).toHaveTextContent(
        'Hyperliquid balance ($4,718.18)',
      );
    });

    it('labels the receive token row "To" while a token is selected', () => {
      const { getByText, queryByText } = render();

      expect(getByText('To')).toBeDefined();
      expect(queryByText('Receive')).toBeNull();
    });

    it.each([
      ['lighter', 'lighter:mainnet/perps:usdc', 'Lighter balance'],
      ['hyperliquid', 'hyperliq:mainnet/perps:usdc', 'Hyperliquid balance'],
    ] as const)(
      'renders %s avatar with badge clearance before the label',
      (_provider, assetId, labelPrefix) => {
        jest.mocked(useTransactionPayToken).mockReturnValue({
          payToken: {
            assetId,
            balanceHuman: '0',
            balanceFiat: '$0',
            balanceRaw: '0',
            balanceUsd: '0',
            decimals: 6,
            symbol: 'USDC',
          },
          setPayToken: jest.fn(),
        });

        const { getByTestId } = render();

        const symbolNode = getByTestId('pay-with-symbol');
        expect(symbolNode).toHaveTextContent(`${labelPrefix} ($4,718.18)`);
        const valueRowView = findParentView(symbolNode);
        expect(valueRowView).toHaveStyle({ flexDirection: 'row', gap: 8 });
        expect(findChildView(valueRowView?.children[0])).toHaveStyle({
          marginRight: 4,
        });
      },
    );
  });

  describe('withdraw mode', () => {
    beforeEach(() => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });
    });

    it('shows "Receive" label instead of "Pay with"', () => {
      const { getByText } = render();
      expect(getByText('Receive')).toBeDefined();
      expect(getByText('test')).toBeDefined();
    });

    it('passes the receive token symbol to the token icon', () => {
      const { getByTestId } = render();
      expect(getByTestId('token-icon-symbol')).toHaveTextContent(
        'icon-symbol:test',
      );
    });

    it('hides balance in withdraw mode', () => {
      const { queryByTestId } = render();
      expect(queryByTestId('pay-with-balance')).toBeNull();
    });

    it('falls back to the first EVM required token when no payToken is selected', () => {
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: undefined,
        setPayToken: jest.fn(),
      });

      const requiredAddress = '0xRequiredTokenAddress';
      const requiredChainId = '0x89';
      useTransactionPayRequiredTokensMock.mockReturnValue([
        { address: '0xabc', assetId: 'solana:mainnet/token:abc' },
        {
          address: requiredAddress,
          chainId: requiredChainId,
          symbol: 'USDC.e',
        },
      ] as never);

      const { getByText } = render();
      expect(getByText(`${requiredAddress} ${requiredChainId}`)).toBeDefined();
    });

    it('shows skeleton when no payToken and no required token in withdraw mode', () => {
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: undefined,
        setPayToken: jest.fn(),
      });

      useTransactionPayRequiredTokensMock.mockReturnValue(undefined as never);

      const { getByTestId } = render();
      expect(getByTestId('pay-with-row-skeleton')).toBeDefined();
    });
  });

  describe('fiat payment method', () => {
    const FIAT_PAYMENT_METHOD_MOCK = {
      id: 'pm-card',
      paymentType: 'debit-credit-card',
      name: 'Credit Card',
      score: 1,
      icon: 'card-icon',
    } as PaymentMethod;

    it('renders fiat payment method row when selected', () => {
      jest
        .mocked(useTransactionPaySelectedFiatPaymentMethod)
        .mockReturnValue(FIAT_PAYMENT_METHOD_MOCK);

      const { getByText } = render();

      expect(getByText('Pay with')).toBeDefined();
      expect(getByText('Credit Card')).toBeDefined();
    });

    it('navigates to bottom sheet when fiat payment method row is pressed', async () => {
      jest
        .mocked(useTransactionPaySelectedFiatPaymentMethod)
        .mockReturnValue(FIAT_PAYMENT_METHOD_MOCK);

      const { getByText } = render();

      await act(() => {
        fireEvent.press(getByText('Credit Card'));
      });

      expect(navigateMock).toHaveBeenCalledWith(
        Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET,
        expect.any(Object),
      );
    });
  });

  describe('money account mode', () => {
    const TRANSACTION_ID_MOCK = 'tx-money-1';

    const MONEY_ACCOUNT_STATE = merge({}, STATE_MOCK, {
      engine: {
        backgroundState: {
          TransactionPayController: {
            transactionData: {
              [TRANSACTION_ID_MOCK]: {
                paymentOverride: PaymentOverride.MoneyAccount,
              },
            },
          },
        },
      },
    });

    function renderMoneyAccount(props?: { isResultReady?: boolean }) {
      return renderWithProvider(<PayWithRow {...props} />, {
        state: MONEY_ACCOUNT_STATE,
      });
    }

    function mockMoneyAccountBalance(
      withdrawableFiatFormatted: string | undefined,
    ): void {
      jest.mocked(useMoneyAccountBalance).mockReturnValue({
        withdrawableFiatFormatted,
      } as ReturnType<typeof useMoneyAccountBalance>);
    }

    beforeEach(() => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: TRANSACTION_ID_MOCK,
      } as never);
    });

    it('hides balance when withdrawableFiatFormatted is undefined', () => {
      const { getByTestId, queryByTestId } = renderMoneyAccount();

      expect(
        getByTestId(TransactionPayComponentIDs.PAY_WITH_SYMBOL),
      ).toHaveTextContent(/^MetaMask Money$/);
      expect(
        queryByTestId(TransactionPayComponentIDs.PAY_WITH_BALANCE),
      ).toBeNull();
    });

    it('shows the Money Account balance next to the label', () => {
      mockMoneyAccountBalance('$1,234.56');

      const { getByTestId, getByText } = renderMoneyAccount();

      expect(getByText('Pay with')).toBeDefined();
      expect(
        getByTestId(TransactionPayComponentIDs.PAY_WITH_SYMBOL),
      ).toHaveTextContent('MetaMask Money ($1,234.56)');
      expect(
        getByTestId(TransactionPayComponentIDs.PAY_WITH_BALANCE),
      ).toHaveTextContent('($1,234.56)');
      expect(useMoneyAccountBalance).toHaveBeenCalledWith({ enabled: true });
    });

    it.each([TransactionType.perpsDeposit, TransactionType.predictDeposit])(
      'shows the Money Account balance for %s',
      (type) => {
        jest.mocked(useTransactionMetadataRequest).mockReturnValue({
          id: TRANSACTION_ID_MOCK,
          type,
        } as never);
        mockMoneyAccountBalance('$250.00');

        const { getByTestId, getByText } = renderMoneyAccount();

        expect(getByText('Pay with')).toBeDefined();
        expect(
          getByTestId(TransactionPayComponentIDs.PAY_WITH_SYMBOL),
        ).toHaveTextContent('MetaMask Money ($250.00)');
        expect(
          getByTestId(TransactionPayComponentIDs.PAY_WITH_BALANCE),
        ).toHaveTextContent('($250.00)');
      },
    );

    it('hides the Money Account balance in withdraw mode', () => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });
      mockMoneyAccountBalance('$1,234.56');

      const { getByTestId, getByText, queryByTestId } = renderMoneyAccount();

      expect(getByText('Receive')).toBeDefined();
      expect(
        getByTestId(TransactionPayComponentIDs.PAY_WITH_SYMBOL),
      ).toHaveTextContent(/^MetaMask Money$/);
      expect(
        queryByTestId(TransactionPayComponentIDs.PAY_WITH_BALANCE),
      ).toBeNull();
      expect(useMoneyAccountBalance).toHaveBeenCalledWith({ enabled: false });
    });

    it('hides the Money Account balance in Perps transfer mode', () => {
      jest.mocked(usePerpsTransferTarget).mockReturnValue('lighter');
      mockMoneyAccountBalance('$1,234.56');

      const { getByTestId, getByText, queryByTestId } = renderMoneyAccount();

      expect(getByText('To')).toBeDefined();
      expect(
        getByTestId(TransactionPayComponentIDs.PAY_WITH_SYMBOL),
      ).toHaveTextContent(/^MetaMask Money$/);
      expect(
        queryByTestId(TransactionPayComponentIDs.PAY_WITH_BALANCE),
      ).toBeNull();
      expect(useMoneyAccountBalance).toHaveBeenCalledWith({ enabled: false });
    });

    it('renders money account row even when no pay token', () => {
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: undefined,
        setPayToken: jest.fn(),
      });

      const { getByTestId } = renderMoneyAccount();

      expect(getByTestId('pay-with-symbol')).toHaveTextContent(
        'MetaMask Money',
      );
    });

    it('navigates to pay-with modal on press', async () => {
      const { getByTestId } = renderMoneyAccount();

      await act(() => {
        fireEvent.press(getByTestId('pay-with'));
      });

      expect(navigateMock).toHaveBeenCalled();
    });

    it('renders the Solana source for a Money Account deposit funded from Solana', () => {
      const assetId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501';
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: TRANSACTION_ID_MOCK,
        txParams: { from: '0x1' },
        type: TransactionType.moneyAccountDeposit,
      } as never);
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: {
          assetId,
          balanceFiat: '300',
          balanceHuman: '2',
          balanceRaw: '2000000000',
          balanceUsd: '300',
          decimals: 9,
          symbol: 'SOL',
        },
        setPayToken: jest.fn(),
      });
      jest.mocked(usePayTokenAccountBalance).mockReturnValue({
        balanceUsd: '300',
        balanceRaw: '2000000000',
      });

      const { getByTestId } = renderMoneyAccount();

      expect(getByTestId('pay-with-symbol')).toHaveTextContent('SOL ($300)');
    });

    it('renders money account row regardless of isResultReady when paymentOverride is MoneyAccount', () => {
      const { getByTestId } = renderMoneyAccount({ isResultReady: true });

      expect(getByTestId('pay-with-symbol')).toHaveTextContent(
        'MetaMask Money',
      );
    });

    it('renders money account row on review page when paymentOverride is MoneyAccount even with flag default', () => {
      jest.mocked(useIsMoneyAccountFlagDefault).mockReturnValue(true);
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: TRANSACTION_ID_MOCK,
        txParams: { from: '0x1' },
      } as never);

      const { getByTestId } = renderMoneyAccount({ isResultReady: true });

      expect(getByTestId('pay-with-symbol')).toHaveTextContent(
        'MetaMask Money',
      );
    });

    it('renders money account row on initial page when money account is flag-defaulted', () => {
      jest.mocked(useIsMoneyAccountFlagDefault).mockReturnValue(true);

      const { getByTestId } = renderMoneyAccount();

      expect(getByTestId('pay-with-symbol')).toHaveTextContent(
        'MetaMask Money',
      );
    });

    it('shows money account from the flag default before a pay token is chosen', () => {
      jest.mocked(useIsMoneyAccountFlagDefault).mockReturnValue(true);
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: undefined,
        setPayToken: jest.fn(),
      });
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: 'tx-no-override',
        txParams: { from: '0x1' },
      } as never);

      const { getByTestId } = renderWithProvider(<PayWithRow />, {
        state: STATE_MOCK,
      });

      expect(getByTestId('pay-with-symbol')).toHaveTextContent(
        'MetaMask Money',
      );
    });

    it('shows the selected token when the money-account override is cleared', () => {
      jest.mocked(useIsMoneyAccountFlagDefault).mockReturnValue(true);
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: 'tx-no-override',
        txParams: { from: '0x1' },
      } as never);
      jest.mocked(useTransactionPayToken).mockReturnValue({
        payToken: {
          assetId: `eip155:${parseInt(CHAIN_ID_MOCK, 16)}/erc20:${ADDRESS_MOCK}`,
          balanceHuman: '0',
          balanceFiat: '$0',
          balanceRaw: '0',
          balanceUsd: '0',
          decimals: 6,
          symbol: 'USDC',
        },
        setPayToken: jest.fn(),
      });

      const { getByTestId } = renderWithProvider(<PayWithRow />, {
        state: STATE_MOCK,
      });

      expect(getByTestId('pay-with-symbol')).toHaveTextContent(/^USDC/);
    });

    it('renders interactive row on review page when only flag-defaulted (no explicit override)', () => {
      jest.mocked(useIsMoneyAccountFlagDefault).mockReturnValue(true);
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: 'tx-no-override',
        txParams: { from: '0x1' },
      } as never);

      const { getByTestId } = renderWithProvider(<PayWithRow isResultReady />, {
        state: STATE_MOCK,
      });

      expect(getByTestId('pay-with-symbol')).toHaveTextContent(/^test/);
    });

    it('renders money account row for perps deposit', () => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: TRANSACTION_ID_MOCK,
        type: TransactionType.perpsDeposit,
      } as never);

      const { getByTestId } = renderMoneyAccount();

      expect(getByTestId('pay-with')).toBeDefined();
      expect(getByTestId('pay-with-symbol')).toHaveTextContent(
        'MetaMask Money',
      );
    });
  });

  describe('money home navigation', () => {
    it('hides row when payWithOption is MoneyAccount in nav params', () => {
      useParamsMock.mockReturnValue({
        payWithOption: 'money_account',
      });

      const { queryByTestId } = renderWithProvider(<PayWithRow />, {
        state: STATE_MOCK,
      });

      expect(queryByTestId('pay-with')).toBeNull();
      expect(queryByTestId('pay-with-symbol')).toBeNull();
    });

    it('hides row when payWithOption is MoneyAccount regardless of isResultReady', () => {
      useParamsMock.mockReturnValue({
        payWithOption: 'money_account',
      });

      const { queryByTestId } = renderWithProvider(
        <PayWithRow isResultReady />,
        { state: STATE_MOCK },
      );

      expect(queryByTestId('pay-with')).toBeNull();
    });

    it('renders interactive row when no payWithOption in nav params', () => {
      useParamsMock.mockReturnValue({});

      const { getByTestId } = renderWithProvider(<PayWithRow isResultReady />, {
        state: STATE_MOCK,
      });

      expect(getByTestId('pay-with-symbol')).toHaveTextContent(/^test/);
    });
  });

  describe('Convert label scoping', () => {
    it.each([
      TransactionType.moneyAccountDeposit,
      TransactionType.perpsDeposit,
      TransactionType.predictDeposit,
    ])('shows "Convert" token row label for %s', (type) => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: 'tx-convert',
        type,
        txParams: { from: '0x1' },
      } as never);

      const { getByText, queryByText } = render();

      expect(getByText('Convert')).toBeOnTheScreen();
      expect(queryByText('Pay with')).toBeNull();
    });

    it.each([
      TransactionType.contractInteraction,
      TransactionType.perpsDepositAndOrder,
      TransactionType.predictDepositAndOrder,
    ])('keeps "Pay with" label for %s', (type) => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: 'tx-pay-with',
        type,
        txParams: { from: '0x1' },
      } as never);

      const { getByText, queryByText } = render();

      expect(getByText('Pay with')).toBeOnTheScreen();
      expect(queryByText('Convert')).toBeNull();
    });

    it('keeps "Pay with" label when a fiat payment method is selected on a deposit', () => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        id: 'tx-fiat',
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: '0x1' },
      } as never);
      jest.mocked(useTransactionPaySelectedFiatPaymentMethod).mockReturnValue({
        id: 'pm-card',
        paymentType: 'debit-credit-card',
        name: 'Credit Card',
        score: 1,
        icon: 'card-icon',
      });

      const { getByText, queryByText } = render();

      expect(getByText('Pay with')).toBeOnTheScreen();
      expect(queryByText('Convert')).toBeNull();
    });
  });
});
