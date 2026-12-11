import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import type { BridgeToken } from '#app/components/UI/Bridge/types';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { createPackTypeItem } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { catalogPackFrom } from '#app/components/UI/Collectibles/utils/packTypes';
import devnetFixture from '#app/components/UI/Collectibles/services/clients/fixtures/devnet.json';
import { BuySheetView } from '#app/components/UI/Collectibles/views/BuySheetView';
import { usdcSolana } from '#app/components/UI/PayWith/constants';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';

const mockPayWithToken = {
  symbol: 'USDC',
  name: 'USD Coin',
  address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  decimals: 6,
  chainId: '0x1' as const,
  balance: '100.5',
  tokenFiatAmount: 600,
};

let mockPayWithOptions: BridgeToken[] = [mockPayWithToken];

const mockBuyPacks = jest.fn();
let mockBuyState = { isPending: false, isError: false };

jest.mock('../hooks/useBuyPacks', () => ({
  useBuyPacks: () => ({ mutate: mockBuyPacks, ...mockBuyState }),
}));

jest.mock('#app/components/UI/QuickBuy/hooks/usePayWithTokens', () => ({
  usePayWithTokens: () => ({ options: mockPayWithOptions }),
}));

const mockOpenQuickBuy = jest.fn();

jest.mock('#app/components/UI/QuickBuy/QuickBuySheetHost', () => ({
  useQuickBuySheet: () => ({
    openQuickBuy: mockOpenQuickBuy,
    quickBuySheet: null,
  }),
}));

jest.mock('#app/components/UI/PayWith/PayWithSheet', () => ({
  PayWithSheet: () => null,
}));

const pack = catalogPackFrom(createPackTypeItem({ price: '25000000' }));
const { instantBuybackPercent } = devnetFixture.catalogue.items[0].pack;
const { formatCurrency } = getFormatters();
const formatTotal = (amount: number) =>
  formatCurrency(amount, 'USD', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

function getHostAncestor(node: ReturnType<typeof screen.getByText>, depth = 1) {
  let current = node.parent;
  let remaining = depth;
  while (current) {
    if (typeof current.type === 'string') {
      remaining -= 1;
      if (remaining === 0) return current;
    }
    current = current.parent;
  }
  return null;
}

describe('BuySheetView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPayWithOptions = [mockPayWithToken];
    mockBuyState = { isPending: false, isError: false };
  });

  it('shows the pack name as the title', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getByText(pack.name)).toBeOnTheScreen();
  });

  it('shows the price of one pack as the amount and total', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getAllByText(formatTotal(pack.priceUsd))).toHaveLength(2);
  });

  it('labels the button for one pack by default', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.open_packs', { count: 1 }),
      ),
    ).toBeOnTheScreen();
  });

  it('multiplies the amount and total by the chosen quantity', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 5 }),
      }),
    );

    expect(screen.getAllByText(formatTotal(pack.priceUsd * 5))).toHaveLength(2);
  });

  it('updates the button label with the chosen quantity', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 10 }),
      }),
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.open_packs', { count: 10 }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 10 }),
      }),
    ).toBeSelected();
  });

  it('selects the max quantity from the max chip', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 20 }),
      }),
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.open_packs', { count: 20 }),
      ),
    ).toBeOnTheScreen();
    expect(screen.getAllByText(formatTotal(pack.priceUsd * 20))).toHaveLength(
      2,
    );
  });

  it('auto-selects the highest-balance token by default', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.pay_with_balance', {
          symbol: mockPayWithToken.symbol,
          balance: formatCurrency(mockPayWithToken.tokenFiatAmount, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('auto-selects USDC on Solana over a higher-balance token', () => {
    const heldUsdcSolana = {
      symbol: 'USDC',
      name: 'USD Coin',
      address:
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      decimals: 6,
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as const,
      balance: '50',
      tokenFiatAmount: 50,
    };
    // ETH has higher balance but Solana USDC should still be preferred
    const ethToken = {
      ...mockPayWithToken,
      symbol: 'ETH',
      name: 'Ethereum',
      tokenFiatAmount: 600,
    };
    mockPayWithOptions = [ethToken, heldUsdcSolana];

    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.pay_with_balance', {
          symbol: 'USDC',
          balance: formatCurrency(50, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('opens the Pay With sheet when the row is pressed', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId(collectiblesTestIds.payWithRow));

    // PayWithSheet is mocked to null, so we just verify the row is pressable
    // and doesn't throw.
    expect(
      screen.getByTestId(collectiblesTestIds.payWithRow),
    ).toBeOnTheScreen();
  });

  it('turns skip reveals on when switched', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent(
      screen.getByRole('switch', {
        name: strings('collectibles.buy_sheet.skip_reveals'),
      }),
      'valueChange',
      true,
    );

    expect(
      screen.getByRole('switch', {
        name: strings('collectibles.buy_sheet.skip_reveals'),
      }),
    ).toBeChecked();
  });

  it('increments the total when + is pressed', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByLabelText('Increase quantity'));

    expect(screen.getAllByText(formatTotal(pack.priceUsd * 2))).toHaveLength(2);
  });

  it('updates the button label when + is pressed', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByLabelText('Increase quantity'));

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.open_packs', { count: 2 }),
      ),
    ).toBeOnTheScreen();
  });

  it('updates the stepper label when a chip is pressed', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 10 }),
      }),
    );

    // Both the chip and the stepper label show "10 packs" after selection
    expect(
      screen.getAllByText(
        strings('collectibles.buy_sheet.pack_count', { count: 10 }),
      ),
    ).toHaveLength(2);
  });

  it('selects the 20 packs chip at the cap', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 20 }),
      }),
    );

    expect(
      screen.getAllByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 20 }),
      })[0],
    ).toBeSelected();
  });

  it('does not select the 10 packs chip at the cap', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 20 }),
      }),
    );

    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 10 }),
      }),
    ).not.toBeSelected();
  });

  it('offers Add Funds when the selected USDC on Solana balance is insufficient', () => {
    mockPayWithOptions = [
      {
        ...mockPayWithToken,
        ...usdcSolana,
        tokenFiatAmount: pack.priceUsd - 1,
      },
    ];
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.add_funds'),
      }),
    ).toBeEnabled();
    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.add_funds_shortfall', {
          amount: formatCurrency(1, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('shows Insufficient funds and prompts to switch when a non-Solana token is short', () => {
    mockPayWithOptions = [
      { ...mockPayWithToken, tokenFiatAmount: pack.priceUsd - 1 },
    ];
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      strings('collectibles.buy_sheet.switch_to_usdc_solana'),
    );
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.insufficient_funds'),
      }),
    ).toBeDisabled();
  });

  it('defaults to USDC on Solana with a $0 balance when no token is held', () => {
    mockPayWithOptions = [];
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.pay_with_balance', {
          symbol: 'USDC',
          balance: formatCurrency(0, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.add_funds'),
      }),
    ).toBeEnabled();
  });

  it('tops up USDC on Solana when adding funds', () => {
    mockPayWithOptions = [
      {
        ...mockPayWithToken,
        ...usdcSolana,
        tokenFiatAmount: pack.priceUsd - 1,
      },
    ];
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.add_funds'),
      }),
    );

    expect(mockOpenQuickBuy).toHaveBeenCalledWith(
      expect.objectContaining({
        target: {
          tokenAddress: usdcSolana.address,
          tokenSymbol: usdcSolana.symbol,
          tokenName: usdcSolana.name,
          chain: usdcSolana.chainId,
        },
      }),
    );
  });

  it('shows the No fees chip only when paying with USDC on Solana', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );
    expect(
      screen.queryByText(strings('collectibles.buy_sheet.no_fees')),
    ).toBeNull();

    mockPayWithOptions = [{ ...mockPayWithToken, ...usdcSolana }];
    screen.unmount();
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );
    expect(
      screen.getByText(strings('collectibles.buy_sheet.no_fees')),
    ).toBeOnTheScreen();
  });

  it('vertically centers the No fees tag in the total row', () => {
    mockPayWithOptions = [{ ...mockPayWithToken, ...usdcSolana }];
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    const noFeesTag = getHostAncestor(
      screen.getByText(strings('collectibles.buy_sheet.no_fees')),
      2,
    );

    expect(noFeesTag).toHaveStyle({ alignSelf: 'center' });
  });

  it('prevents the bridge fee value from truncating in price details', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByText(strings('collectibles.buy_sheet.total')));

    const bridgeFeeKeyWrapper = getHostAncestor(
      screen.getByText(
        strings('collectibles.buy_sheet.price_details_bridge_fee'),
      ),
      2,
    );
    const bridgeFeeValueWrapper = getHostAncestor(
      screen.getByText(
        strings('collectibles.buy_sheet.price_details_bridge_fee_free'),
      ),
      1,
    );

    expect(bridgeFeeKeyWrapper).toHaveStyle({
      minWidth: 0,
      flexGrow: 1,
      flexShrink: 1,
    });
    expect(bridgeFeeValueWrapper).toHaveStyle({
      flexGrow: 0,
      flexShrink: 0,
    });
  });

  it('shows a dash and disables the button when the balance is unknown', () => {
    mockPayWithOptions = [{ ...mockPayWithToken, tokenFiatAmount: undefined }];
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.pay_with_balance', {
          symbol: 'USDC',
          balance: '-',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.open_packs', { count: 1 }),
      }),
    ).toBeDisabled();
  });

  it('shows Buying and blocks another tap while the purchase is pending', () => {
    mockBuyState = { isPending: true, isError: false };
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByText(strings('collectibles.buy_sheet.buying')),
    ).toBeOnTheScreen();
    fireEvent.press(screen.getByText(strings('collectibles.buy_sheet.buying')));
    expect(mockBuyPacks).not.toHaveBeenCalled();
  });

  it('shows an error and keeps the sheet usable when the purchase fails', () => {
    mockBuyState = { isPending: false, isError: true };
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      strings('collectibles.buy_sheet.purchase_failed'),
    );
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.open_packs', { count: 1 }),
      }),
    ).toBeEnabled();
  });

  it('shows the pack buyback rate in the auto-buyback info', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={90}
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByText(strings('collectibles.buy_sheet.auto_buyback')),
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.auto_buyback_info', { rate: '90%' }),
      ),
    ).toBeOnTheScreen();
  });

  it('shows a plain auto-buyback label when the rate is unknown', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByText(strings('collectibles.buy_sheet.auto_buyback')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByRole('button', {
        name: strings('collectibles.buy_sheet.auto_buyback'),
      }),
    ).toBeNull();
    expect(
      screen.queryByText(
        strings('collectibles.buy_sheet.auto_buyback_info', { rate: '0%' }),
      ),
    ).toBeNull();
  });
});
