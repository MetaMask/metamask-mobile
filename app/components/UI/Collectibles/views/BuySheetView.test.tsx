import React from 'react';
import { View } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { createPackTypeItem } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { catalogPackFrom } from '#app/components/UI/Collectibles/utils/packTypes';
import devnetFixture from '#app/components/UI/Collectibles/services/clients/fixtures/devnet.json';
import { BuySheetView } from '#app/components/UI/Collectibles/views/BuySheetView';
import {
  usdcSolana,
  usdcSolanaAssetId,
} from '#app/components/UI/PayWith/constants';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';

const { formatToken } = getFormatters();
let mockSettlementBalance: bigint | undefined = 600000000n;

const mockBuyPacks = jest.fn();
let mockBuyState = { isPending: false, isError: false };

jest.mock('../hooks/useBuyPacks', () => ({
  useBuyPacks: () => ({ mutate: mockBuyPacks, ...mockBuyState }),
}));

jest.mock('../hooks/usePackSettlementBalance', () => ({
  usePackSettlementBalance: () => mockSettlementBalance,
}));

const mockOpenQuickBuy = jest.fn();
let mockQuickBuySheet: React.ReactNode = null;

jest.mock('#app/components/UI/QuickBuy/QuickBuySheetHost', () => ({
  useQuickBuySheet: () => ({
    openQuickBuy: mockOpenQuickBuy,
    closeQuickBuy: jest.fn(),
    isQuickBuyOpen: mockQuickBuySheet !== null,
    quickBuySheet: mockQuickBuySheet,
  }),
}));

const packItem = createPackTypeItem({
  price: '25000000',
  assetId: usdcSolanaAssetId,
});
const cataloguePack = packItem.pack;
const pack = catalogPackFrom(packItem);
const { instantBuybackPercent } = cataloguePack;

describe('BuySheetView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSettlementBalance = 600000000n;
    mockBuyState = { isPending: false, isError: false };
    mockQuickBuySheet = null;
  });

  it('shows the pack name as the title', () => {
    render(
      <BuySheetView
        pack={cataloguePack}
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getByText(pack.name)).toBeOnTheScreen();
  });

  it('labels the button for one pack by default', () => {
    render(
      <BuySheetView
        pack={cataloguePack}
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

  it('updates the button label with the chosen quantity', () => {
    render(
      <BuySheetView
        pack={cataloguePack}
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

  it('shows the direct Solana USDC balance', () => {
    render(
      <BuySheetView
        pack={cataloguePack}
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
          balance: '600.00',
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('turns skip reveals on when switched', () => {
    render(
      <BuySheetView
        pack={cataloguePack}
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

  it('updates the button label when + is pressed', () => {
    render(
      <BuySheetView
        pack={cataloguePack}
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
        pack={cataloguePack}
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
        pack={cataloguePack}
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
        pack={cataloguePack}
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
    mockSettlementBalance = BigInt(cataloguePack.priceAmount) - 1000000n;
    render(
      <BuySheetView
        pack={cataloguePack}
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
          amount: formatToken(1, 'USDC', { maximumFractionDigits: 6 }),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('does not offer mainnet QuickBuy for a devnet settlement', () => {
    const { assetId } = devnetFixture.catalogue.items[0].pack;
    mockSettlementBalance = 0n;

    render(
      <BuySheetView
        pack={{ ...cataloguePack, assetId }}
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.insufficient_funds'),
      }),
    ).toBeDisabled();
    expect(mockOpenQuickBuy).not.toHaveBeenCalled();
  });

  it('shows a zero USDC balance and Add funds when the account holds no USDC', () => {
    mockSettlementBalance = 0n;
    render(
      <BuySheetView
        pack={cataloguePack}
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
          balance: '0.00',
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
    mockSettlementBalance = BigInt(cataloguePack.priceAmount) - 1000000n;
    render(
      <BuySheetView
        pack={cataloguePack}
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

  it('shows the Quick Buy sheet once it is opened', () => {
    mockQuickBuySheet = <View testID="quick-buy-sheet" />;

    render(
      <BuySheetView
        pack={cataloguePack}
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getByTestId('quick-buy-sheet')).toBeOnTheScreen();
  });

  it('calls onClose when the close button is pressed', () => {
    const onClose = jest.fn();

    render(
      <BuySheetView
        pack={cataloguePack}
        name={pack.name}
        priceUsd={pack.priceUsd}
        buybackPercent={instantBuybackPercent}
        onDismiss={onClose}
      />,
    );

    fireEvent.press(screen.getByTestId(collectiblesTestIds.buySheetClose));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the No fees chip for a Solana pack settlement', () => {
    render(
      <BuySheetView
        pack={cataloguePack}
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

  it('shows a dash and disables the button when the balance is unknown', () => {
    mockSettlementBalance = undefined;
    render(
      <BuySheetView
        pack={cataloguePack}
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
        pack={cataloguePack}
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
        pack={cataloguePack}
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

  it('shows a plain auto-buyback label when the rate is unknown', () => {
    render(
      <BuySheetView
        pack={cataloguePack}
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
