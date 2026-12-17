import React from 'react';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { merge } from 'lodash';
import { simpleSendTransactionControllerMock } from '../../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../../__mocks__/controllers/approval-controller-mock';
import { BridgeFeeRow } from './bridge-fee-row';
import { act, fireEvent } from '@testing-library/react-native';
import {
  TransactionControllerState,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  TransactionPayQuote,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import {
  useIsTransactionPayLoading,
  useTransactionPayFiatPayment,
  useTransactionPayQuotes,
  useTransactionPayRequiredTokens,
  useTransactionPaySourceAmounts,
  useTransactionPayTotals,
} from '../../../hooks/pay/useTransactionPayData';
import { useIsPaidByMetaMask } from '../../../hooks/pay/useIsPaidByMetaMask';
import { otherControllersMock } from '../../../__mocks__/controllers/other-controllers-mock';
import { Hex, Json } from '@metamask/utils';
import { TokenIcon, TokenIconVariant } from '../../token-icon';

jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useIsPaidByMetaMask');
jest.mock('../../token-icon', () => ({
  ...jest.requireActual('../../token-icon'),
  TokenIcon: jest.fn(() => null),
}));
jest.mock('../../../hooks/metrics/useConfirmationAlertMetrics', () => ({
  useConfirmationAlertMetrics: () => ({
    trackInlineAlertClicked: jest.fn(),
    trackAlertActionClicked: jest.fn(),
    trackAlertRendered: jest.fn(),
  }),
}));

const SOURCE_TOKEN_ADDRESS_MOCK = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const SOURCE_CHAIN_ID_MOCK = '0xa';
const SOURCE_ASSET_ID_MOCK =
  `eip155:10/erc20:${SOURCE_TOKEN_ADDRESS_MOCK}` as const;
const NATIVE_TOKEN_ADDRESS_MOCK = '0x0000000000000000000000000000000000000000';

function createQuoteMock(
  request: Partial<TransactionPayQuote<Json>['request']>,
): TransactionPayQuote<Json> {
  return { request } as unknown as TransactionPayQuote<Json>;
}

function render(
  options: {
    isGasFeeSponsored?: boolean;
    nestedTypes?: TransactionType[];
    requiredAssets?: { address: Hex; amount: Hex; standard: string }[];
    type?: TransactionType;
  } = {},
) {
  const state = merge(
    {},
    simpleSendTransactionControllerMock,
    transactionApprovalControllerMock,
    otherControllersMock,
  );

  const tx = (
    state.engine.backgroundState
      .TransactionController as TransactionControllerState
  ).transactions[0] as TransactionControllerState['transactions'][number] & {
    requiredAssets?: { address: Hex; amount: Hex; standard: string }[];
  };

  tx.type = options.type ?? TransactionType.perpsDeposit;

  if (options.nestedTypes) {
    tx.nestedTransactions = options.nestedTypes.map((type) => ({ type }));
  }

  if (options.isGasFeeSponsored !== undefined) {
    tx.isGasFeeSponsored = options.isGasFeeSponsored;
  }

  if (options.requiredAssets) {
    tx.requiredAssets = options.requiredAssets;
  }

  return renderWithProvider(<BridgeFeeRow />, { state });
}

describe('BridgeFeeRow', () => {
  const useTransactionTotalsMock = jest.mocked(useTransactionPayTotals);
  const useTransactionPayQuotesMock = jest.mocked(useTransactionPayQuotes);
  const useTransactionPaySourceAmountsMock = jest.mocked(
    useTransactionPaySourceAmounts,
  );
  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayLoading,
  );
  const useIsPaidByMetaMaskMock = jest.mocked(useIsPaidByMetaMask);
  const useTransactionPayFiatPaymentMock = jest.mocked(
    useTransactionPayFiatPayment,
  );
  const tokenIconMock = jest.mocked(TokenIcon);

  beforeEach(() => {
    jest.resetAllMocks();

    tokenIconMock.mockReturnValue(null);

    useTransactionTotalsMock.mockReturnValue({
      fees: {
        provider: { usd: '1.00' },
        sourceNetwork: { estimate: { usd: '0.20' } },
        targetNetwork: { usd: '0.03' },
        metaMask: { usd: '0', fiat: '0' },
      },
    } as TransactionPayTotals);

    useIsTransactionPayLoadingMock.mockReturnValue(false);

    useTransactionPayQuotesMock.mockReturnValue([
      createQuoteMock({
        sourceAssetId: SOURCE_ASSET_ID_MOCK,
      }),
    ]);

    useTransactionPaySourceAmountsMock.mockReturnValue([]);

    jest.mocked(useTransactionPayRequiredTokens).mockReturnValue([]);

    useIsPaidByMetaMaskMock.mockReturnValue(false);

    useTransactionPayFiatPaymentMock.mockReturnValue(undefined);
  });

  it('renders transaction fee', async () => {
    const { getByText } = render();
    expect(getByText('$1.23')).toBeDefined();
  });

  it('renders network fee in tooltip', async () => {
    const { getByTestId, getByText } = render();

    await act(async () => {
      fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
    });

    expect(getByText('$0.23')).toBeDefined();
  });

  it('renders bridge fee in tooltip', async () => {
    const { getByTestId, getByText } = render();

    await act(async () => {
      fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
    });

    expect(getByText('$1')).toBeDefined();
  });

  it('renders skeletons if quotes loading', async () => {
    useIsTransactionPayLoadingMock.mockReturnValue(true);

    const { getByTestId, queryByTestId } = render();

    expect(getByTestId('bridge-fee-row-skeleton')).toBeDefined();
    expect(queryByTestId('metamask-fee-row-skeleton')).toBeNull();
  });

  it('renders fee from totals when there are no quotes', () => {
    useTransactionPayQuotesMock.mockReturnValue([]);
    const { getByText } = render();
    expect(getByText('$1.23')).toBeOnTheScreen();
  });

  it('does not render tooltip when there are no quotes', () => {
    useTransactionPayQuotesMock.mockReturnValue([]);
    const { queryByTestId } = render();
    expect(queryByTestId('info-row-tooltip-open-btn')).toBeNull();
  });

  it('includes metamask fee in transaction fee total', () => {
    useTransactionTotalsMock.mockReturnValue({
      fees: {
        provider: { usd: '0' },
        sourceNetwork: { estimate: { usd: '0' } },
        targetNetwork: { usd: '0' },
        metaMask: { usd: '0.50', fiat: '0.50' },
      },
    } as TransactionPayTotals);

    const { getByText } = render();

    expect(getByText('$0.50')).toBeOnTheScreen();
  });

  it('transaction fee total is correct when metamask fee is zero', () => {
    useTransactionTotalsMock.mockReturnValue({
      fees: {
        provider: { usd: '1.00' },
        sourceNetwork: { estimate: { usd: '0.20' } },
        targetNetwork: { usd: '0.03' },
        metaMask: { usd: '0', fiat: '0' },
      },
    } as TransactionPayTotals);

    const { getByText } = render();

    expect(getByText('$1.23')).toBeOnTheScreen();
  });

  it('shows direct mUSD provider and network fees in separate tooltip rows', async () => {
    useTransactionTotalsMock.mockReturnValue({
      fees: {
        provider: { fiat: '0.5', usd: '0.5' },
        providerFiat: { fiat: '0.7', usd: '0.7' },
        sourceNetwork: {
          estimate: { fiat: '0.2', usd: '0.2', raw: '0', human: '0' },
          max: { fiat: '0.2', usd: '0.2', raw: '0', human: '0' },
        },
        targetNetwork: { fiat: '0', usd: '0' },
        metaMask: { fiat: '0', usd: '0' },
      },
    } as TransactionPayTotals);

    const { getByTestId, getByText, queryByTestId } = render({
      type: TransactionType.moneyAccountDeposit,
    });

    expect(getByText('$0.70')).toBeOnTheScreen();
    expect(queryByTestId('info-row-tooltip-open-btn')).toBeNull();

    await act(async () => {
      fireEvent.press(getByTestId('transaction-fee-pressable'));
    });

    expect(getByText('$0.20')).toBeOnTheScreen();
    expect(getByText('$0.50')).toBeOnTheScreen();
  });

  it('shows the Lighter fee in the tooltip and adds it to the total', async () => {
    useTransactionTotalsMock.mockReturnValue({
      fees: {
        provider: { fiat: '1', usd: '1' },
        lighter: { fiat: '1', usd: '1' },
        sourceNetwork: {
          estimate: { fiat: '0', usd: '0', raw: '0', human: '0' },
          max: { fiat: '0', usd: '0', raw: '0', human: '0' },
        },
        targetNetwork: { fiat: '0', usd: '0' },
        metaMask: { fiat: '0', usd: '0' },
      },
    } as unknown as TransactionPayTotals);

    const { getByTestId, getByText, getAllByText } = render({
      type: TransactionType.perpsLighterWithdraw,
    });

    expect(getByText('$2')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
    });

    expect(getByText('Lighter fee')).toBeOnTheScreen();
    expect(getAllByText('$1')).toHaveLength(2);
  });

  it('does not show a Lighter fee row when there is no Lighter fee', async () => {
    const { getByTestId, queryByText } = render({
      type: TransactionType.perpsLighterWithdraw,
    });

    await act(async () => {
      fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
    });

    expect(queryByText('Lighter fee')).toBeNull();
  });

  it('renders tooltip for perps withdraw', async () => {
    const { getByTestId } = render({
      type: TransactionType.perpsWithdraw,
    });

    await act(async () => {
      fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
    });

    expect(getByTestId('info-row-tooltip-open-btn')).toBeDefined();
  });

  it('renders fee for perps withdraw', () => {
    const { getByText } = render({
      type: TransactionType.perpsWithdraw,
    });

    expect(getByText('$1.23')).toBeDefined();
  });

  it('renders metamask fee in tooltip', async () => {
    useTransactionTotalsMock.mockReturnValue({
      fees: {
        provider: { usd: '0.05' },
        sourceNetwork: { estimate: { usd: '0.01' } },
        targetNetwork: { usd: '0' },
        metaMask: { usd: '0.50', fiat: '0.50' },
      },
    } as TransactionPayTotals);

    const { getByTestId, getByText } = render();

    await act(async () => {
      fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
    });

    expect(getByText('$0.50')).toBeOnTheScreen();
  });

  it('renders $0 fee when transaction is gas fee sponsored', () => {
    const { getByText } = render({ isGasFeeSponsored: true });
    expect(getByText('$0')).toBeOnTheScreen();
  });

  it('renders fee from totals when gas fee sponsored and fiat payment selected', () => {
    useTransactionPayFiatPaymentMock.mockReturnValue({
      selectedPaymentMethodId: 'pm-123',
    } as never);

    const { getByText } = render({ isGasFeeSponsored: true });

    expect(getByText('$1.23')).toBeOnTheScreen();
  });

  describe('paid by MetaMask', () => {
    const zeroFeesTotals = {
      fees: {
        provider: { usd: '0' },
        sourceNetwork: { estimate: { usd: '0' } },
        targetNetwork: { usd: '0' },
        metaMask: { usd: '0', fiat: '0' },
      },
    } as TransactionPayTotals;

    it('renders paid by MetaMask label for perps deposit with all-zero fees and quotes', () => {
      useTransactionTotalsMock.mockReturnValue(zeroFeesTotals);
      useIsPaidByMetaMaskMock.mockReturnValue(true);

      const { getByText, queryByTestId } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(getByText('Paid by MetaMask')).toBeOnTheScreen();
      expect(queryByTestId('transaction-fee')).toBeNull();
    });

    it('renders paid by MetaMask label for Money Account Deposit with all-zero fees and quotes', () => {
      useTransactionTotalsMock.mockReturnValue(zeroFeesTotals);
      useIsPaidByMetaMaskMock.mockReturnValue(true);

      const { getByText, queryByTestId } = render({
        type: TransactionType.moneyAccountDeposit,
      });

      expect(getByText('Paid by MetaMask')).toBeOnTheScreen();
      expect(queryByTestId('transaction-fee')).toBeNull();
      expect(queryByTestId('transaction-fee-pressable')).toBeNull();
      expect(queryByTestId('info-row-tooltip-open-btn')).toBeNull();
    });

    it('hides the tooltip icon when paid by MetaMask is shown', () => {
      useTransactionTotalsMock.mockReturnValue(zeroFeesTotals);
      useIsPaidByMetaMaskMock.mockReturnValue(true);

      const { queryByTestId } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(queryByTestId('info-row-tooltip-open-btn')).toBeNull();
    });

    it('renders fee value (not paid by MetaMask) for moneyAccountDeposit with all-zero fees', () => {
      useTransactionTotalsMock.mockReturnValue(zeroFeesTotals);

      const { getByText, queryByText } = render({
        type: TransactionType.moneyAccountDeposit,
      });

      expect(getByText('$0')).toBeOnTheScreen();
      expect(queryByText('Paid by MetaMask')).toBeNull();
    });

    it('renders fee value (not paid by MetaMask) for perpsDeposit with all-zero fees', () => {
      useTransactionTotalsMock.mockReturnValue(zeroFeesTotals);

      const { getByText, getByTestId, queryByText } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(getByText('$0')).toBeOnTheScreen();
      expect(queryByText('Paid by MetaMask')).toBeNull();
      expect(getByTestId('info-row-tooltip-open-btn')).toBeOnTheScreen();
    });

    it('renders fee value (not paid by MetaMask) for perps deposit with non-zero fees', () => {
      const { getByText, getByTestId, queryByText } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(getByText('$1.23')).toBeOnTheScreen();
      expect(queryByText('Paid by MetaMask')).toBeNull();
      expect(getByTestId('info-row-tooltip-open-btn')).toBeOnTheScreen();
    });

    it('renders skeleton (not paid by MetaMask) while loading', () => {
      useTransactionTotalsMock.mockReturnValue(zeroFeesTotals);
      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const { getByTestId, queryByText, queryByTestId } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
      expect(queryByText('Paid by MetaMask')).toBeNull();
      expect(queryByTestId('transaction-fee')).toBeNull();
    });

    it('does not render paid by MetaMask when quotes are empty', () => {
      useTransactionTotalsMock.mockReturnValue(zeroFeesTotals);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { queryByText, queryByTestId } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(queryByText('Paid by MetaMask')).toBeNull();
      expect(queryByTestId('bridge-fee-row')).toBeNull();
    });

    it('renders paid by MetaMask when metaMask.usd is undefined and other fees are zero', () => {
      useTransactionTotalsMock.mockReturnValue({
        fees: {
          provider: { usd: '0' },
          sourceNetwork: { estimate: { usd: '0' } },
          targetNetwork: { usd: '0' },
          metaMask: { fiat: '0' },
        },
      } as TransactionPayTotals);
      useIsPaidByMetaMaskMock.mockReturnValue(true);

      const { getByText, queryByTestId } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(getByText('Paid by MetaMask')).toBeOnTheScreen();
      expect(queryByTestId('transaction-fee')).toBeNull();
    });
  });

  describe('tooltip messages', () => {
    it.each([
      [TransactionType.predictDeposit],
      [TransactionType.predictWithdraw],
      [TransactionType.moneyAccountWithdraw],
    ])('renders tooltip with $ value for %s', async (type) => {
      const { getByTestId } = render({ type });

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(getByTestId('info-row-tooltip-close-btn')).toBeOnTheScreen();
    });

    it('renders the Base USDC fee copy for predictKalshiDeposit', async () => {
      const { getByTestId, getByText } = render({
        type: TransactionType.predictKalshiDeposit,
      });

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(
        getByText(
          "We'll swap your tokens for USDC on Base to fund Predictions. Fees include network costs and may include provider fees.",
        ),
      ).toBeOnTheScreen();
    });

    it('renders moneyAccountDeposit tooltip via dotted fee underline without an info icon', async () => {
      const { getByTestId, getByText, queryByTestId } = render({
        type: TransactionType.moneyAccountDeposit,
      });

      expect(queryByTestId('info-row-tooltip-open-btn')).toBeNull();

      await act(async () => {
        fireEvent.press(getByTestId('transaction-fee-pressable'));
      });

      expect(getByTestId('info-row-tooltip-close-btn')).toBeOnTheScreen();
      expect(
        getByText(
          'Conversion fees include network costs and may include provider fees.',
        ),
      ).toBeOnTheScreen();
    });

    it('renders a non-empty fee tooltip for the Orange membership top-up batch', async () => {
      const { getByTestId, getByText } = render({
        type: TransactionType.batch,
        nestedTypes: [
          TransactionType.tokenMethodApprove,
          TransactionType.membershipSubscription,
        ],
      });

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(getByTestId('info-row-tooltip-close-btn')).toBeOnTheScreen();
      expect(
        getByText(
          'Conversion fees include network costs and may include provider fees.',
        ),
      ).toBeOnTheScreen();
    });

    it('does not render a tooltip when no tooltip copy exists for the transaction type', () => {
      const { queryByTestId } = render({
        type: TransactionType.contractInteraction,
      });

      expect(queryByTestId('info-row-tooltip-open-btn')).toBeNull();
      expect(queryByTestId('transaction-fee-pressable')).toBeNull();
    });

    it.each([
      [TransactionType.perpsWithdraw],
      [TransactionType.predictWithdraw],
    ])('renders withdraw tooltip copy for %s', async (type) => {
      const { getByTestId, getByText } = render({ type });

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(
        getByText('MetaMask will swap to your desired token for you.'),
      ).toBeOnTheScreen();
    });

    it('renders the HyperCore fee copy for perpsDeposit', async () => {
      const { getByTestId, getByText } = render({
        type: TransactionType.perpsDeposit,
      });

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(
        getByText(
          "We'll swap your tokens for USDC on HyperCore, the network used by Perps. Swap providers may charge a fee, but MetaMask won't.",
        ),
      ).toBeOnTheScreen();
    });

    it.each([
      [TransactionType.perpsLighterDeposit],
      [TransactionType.perpsLighterDepositAndOrder],
    ])('renders the Lighter fee copy for %s', async (type) => {
      const { getByTestId, getByText, queryByText } = render({ type });

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(
        getByText(
          "We'll swap your tokens for USDC on Lighter, the network used by Perps. Swap providers may charge a fee, but MetaMask won't.",
        ),
      ).toBeOnTheScreen();
      expect(
        queryByText(
          "We'll swap your tokens for USDC on HyperCore, the network used by Perps. Swap providers may charge a fee, but MetaMask won't.",
        ),
      ).toBeNull();
    });
  });

  describe('network fee token icon', () => {
    it('renders native token of the source chain by default', async () => {
      const { getByTestId } = render();

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(tokenIconMock).toHaveBeenCalledWith(
        expect.objectContaining({
          address: NATIVE_TOKEN_ADDRESS_MOCK,
          chainId: SOURCE_CHAIN_ID_MOCK,
          variant: TokenIconVariant.Row,
        }),
        undefined,
      );
    });

    it('renders the source token when a source gas fee token is used', async () => {
      useTransactionTotalsMock.mockReturnValue({
        fees: {
          isSourceGasFeeToken: true,
          provider: { usd: '1.00' },
          sourceNetwork: { estimate: { usd: '0.20' } },
          targetNetwork: { usd: '0.03' },
          metaMask: { usd: '0', fiat: '0' },
        },
      } as TransactionPayTotals);

      const { getByTestId } = render();

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(tokenIconMock).toHaveBeenCalledWith(
        expect.objectContaining({
          address: SOURCE_TOKEN_ADDRESS_MOCK,
          chainId: SOURCE_CHAIN_ID_MOCK,
          variant: TokenIconVariant.Row,
        }),
        undefined,
      );
    });

    it('uses the quote source, not the payment token, for post-quote withdrawals', async () => {
      // Post-quote treats the payment token as the destination, so the source
      // chain of the fee differs from the payment token's chain.
      useTransactionPayQuotesMock.mockReturnValue([
        createQuoteMock({
          isPostQuote: true,
          sourceAssetId: SOURCE_ASSET_ID_MOCK,
          targetChainId: '0x1',
          targetTokenAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
        }),
      ]);

      const { getByTestId } = render({ type: TransactionType.perpsWithdraw });

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(tokenIconMock).toHaveBeenCalledWith(
        expect.objectContaining({
          address: NATIVE_TOKEN_ADDRESS_MOCK,
          chainId: SOURCE_CHAIN_ID_MOCK,
        }),
        undefined,
      );
    });

    it('is absent when the network fee is zero', async () => {
      useTransactionTotalsMock.mockReturnValue({
        fees: {
          provider: { usd: '1.00' },
          sourceNetwork: { estimate: { usd: '0' } },
          targetNetwork: { usd: '0' },
          metaMask: { usd: '0', fiat: '0' },
        },
      } as TransactionPayTotals);

      const { getByTestId } = render();

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(tokenIconMock).not.toHaveBeenCalled();
    });

    it('is absent when the network fee is unavailable', () => {
      useTransactionTotalsMock.mockReturnValue({
        fees: {
          provider: { usd: '1.00' },
          sourceNetwork: { estimate: {} },
          targetNetwork: {},
          metaMask: { usd: '0', fiat: '0' },
        },
      } as TransactionPayTotals);

      const { queryByTestId } = render();

      expect(queryByTestId('bridge-fee-row')).toBeNull();
      expect(tokenIconMock).not.toHaveBeenCalled();
    });

    it('falls back to the transaction chain when the quote has no request', async () => {
      useTransactionPayQuotesMock.mockReturnValue([
        {} as TransactionPayQuote<Json>,
      ]);

      const { getByTestId } = render();

      await act(async () => {
        fireEvent.press(getByTestId('info-row-tooltip-open-btn'));
      });

      expect(tokenIconMock).toHaveBeenCalledWith(
        expect.objectContaining({
          address: NATIVE_TOKEN_ADDRESS_MOCK,
          chainId: '0x1',
        }),
        undefined,
      );
    });
  });

  describe('unavailable network fee or token rate', () => {
    const zeroFeesTotals = {
      fees: {
        provider: { usd: '0' },
        sourceNetwork: { estimate: { usd: '0' } },
        targetNetwork: { usd: '0' },
        metaMask: { usd: '0', fiat: '0' },
      },
    } as TransactionPayTotals;

    it('hides the row instead of rendering $0 or Unknown when there are no executable quotes and fees are zero', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionTotalsMock.mockReturnValue(zeroFeesTotals);

      const { queryByTestId, queryByText } = render();

      expect(queryByTestId('bridge-fee-row')).toBeNull();
      expect(queryByText('$0')).toBeNull();
      expect(queryByText('Unknown')).toBeNull();
    });

    it('hides the row when there are no executable quotes and network fee is zero despite other fees', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionTotalsMock.mockReturnValue({
        fees: {
          metaMask: { fiat: '0', usd: '0' },
          provider: { usd: '1.00' },
          sourceNetwork: { estimate: { usd: '0' } },
          targetNetwork: { usd: '0' },
        },
      } as TransactionPayTotals);

      const { queryByTestId, queryByText } = render();

      expect(queryByTestId('bridge-fee-row')).toBeNull();
      expect(queryByText('$1')).toBeNull();
    });

    it('hides the row when sourceNetwork estimate is missing', () => {
      useTransactionTotalsMock.mockReturnValue({
        fees: {
          provider: { usd: '1.00' },
          sourceNetwork: { estimate: {} },
          targetNetwork: { usd: '0' },
          metaMask: { usd: '0', fiat: '0' },
        },
      } as TransactionPayTotals);

      const { queryByTestId } = render();

      expect(queryByTestId('bridge-fee-row')).toBeNull();
      expect(queryByTestId('transaction-fee')).toBeNull();
    });

    it('hides the row when totals are unavailable and not loading', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionTotalsMock.mockReturnValue(undefined);

      const { queryByTestId } = render();

      expect(queryByTestId('bridge-fee-row')).toBeNull();
    });

    it('hides the row when a non-zero required asset lacks a fiat rate', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionTotalsMock.mockReturnValue({
        fees: {
          metaMask: { fiat: '0', usd: '0' },
          provider: { usd: '0' },
          sourceNetwork: { estimate: { usd: '0.20' } },
          targetNetwork: { usd: '0' },
        },
      } as TransactionPayTotals);

      const { queryByTestId, queryByText } = render({
        requiredAssets: [
          {
            address: SOURCE_TOKEN_ADDRESS_MOCK,
            amount: '0x989680',
            standard: 'erc20',
          },
        ],
      });

      expect(queryByTestId('bridge-fee-row')).toBeNull();
      expect(queryByText('$0.20')).toBeNull();
    });

    it('renders skeleton while loading even when totals are unavailable', () => {
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionTotalsMock.mockReturnValue(undefined);

      const { getByTestId } = render();

      expect(getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
    });
  });
});
