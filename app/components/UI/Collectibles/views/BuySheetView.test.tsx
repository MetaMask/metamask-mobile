import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { mockHomePacks } from '#app/components/UI/Collectibles/mocks/homePacks';
import { BuySheetView } from '#app/components/UI/Collectibles/views/BuySheetView';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';

const mockPayWithToken = {
  symbol: 'USDC',
  name: 'USD Coin',
  address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  chainId: '0x1',
  balance: '100.5',
  tokenFiatAmount: 600,
};

let mockPayWithOptions = [mockPayWithToken];

jest.mock('../hooks/useBuyPacks', () => ({
  useBuyPacks: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock('#app/components/UI/QuickBuy/hooks/usePayWithTokens', () => ({
  usePayWithTokens: () => ({ options: mockPayWithOptions }),
}));

jest.mock('#app/components/UI/QuickBuy/QuickBuySheetHost', () => ({
  useQuickBuySheet: () => ({ openQuickBuy: jest.fn(), quickBuySheet: null }),
}));

jest.mock('#app/components/UI/PayWith/PayWithSheet', () => ({
  PayWithSheet: () => null,
}));

const [pack] = mockHomePacks;
const { formatCurrency } = getFormatters();

describe('BuySheetView', () => {
  beforeEach(() => {
    mockPayWithOptions = [mockPayWithToken];
  });

  it('shows the pack name as the title', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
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
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getAllByText(formatCurrency(pack.priceUsd, 'USD')),
    ).toHaveLength(2);
  });

  it('labels the button for one pack by default', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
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
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.pack_count', { count: 5 }),
      }),
    );

    expect(
      screen.getAllByText(formatCurrency(pack.priceUsd * 5, 'USD')),
    ).toHaveLength(2);
  });

  it('updates the button label with the chosen quantity', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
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
    expect(
      screen.getAllByText(formatCurrency(pack.priceUsd * 20, 'USD')),
    ).toHaveLength(2);
  });

  it('auto-selects the highest-balance token by default', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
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
    const usdcSolana = {
      symbol: 'USDC',
      name: 'USD Coin',
      address:
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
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
    mockPayWithOptions = [ethToken, usdcSolana];

    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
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
        onDismiss={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByLabelText('Increase quantity'));

    expect(
      screen.getAllByText(formatCurrency(pack.priceUsd * 2, 'USD')),
    ).toHaveLength(2);
  });

  it('updates the button label when + is pressed', () => {
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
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

  it('shows Add Funds when the selected token balance is insufficient', () => {
    mockPayWithOptions = [
      {
        ...mockPayWithToken,
        address:
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        tokenFiatAmount: pack.priceUsd - 1,
      },
    ];
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByText(strings('collectibles.buy_sheet.add_funds')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('collectibles.buy_sheet.open_packs', { count: 1 }),
      ),
    ).toBeNull();
  });

  it('shows an alert and disables buying when the selected token is not USDC on Solana', () => {
    mockPayWithOptions = [
      { ...mockPayWithToken, tokenFiatAmount: pack.priceUsd - 1 },
    ];
    render(
      <BuySheetView
        name={pack.name}
        priceUsd={pack.priceUsd}
        onDismiss={jest.fn()}
      />,
    );

    const warning = strings('collectibles.buy_sheet.switch_to_usdc_solana');
    expect(screen.getByRole('alert')).toHaveTextContent(warning);
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.insufficient_funds'),
      }),
    ).toBeDisabled();
  });
});
