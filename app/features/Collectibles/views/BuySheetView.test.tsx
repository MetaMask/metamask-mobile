import React from 'react';
import type { UsdcBalance } from '../providers/pack-partner/hooks/useUsdcBalance';
import { formatUsdcAmount as mockFormatUsdcAmount } from '../providers/pack-partner/utils/format';
import { View } from 'react-native';
import type { WalletPayToken } from '#app/selectors/payTokens';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../locales/i18n';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { createPackTypeItem } from '#app/features/Collectibles/testUtils/packPartnerFixtures';
import { BuySheetView } from '#app/features/Collectibles/views/BuySheetView';
import { usdcSolanaAsset } from '#app/components/UI/PayWith/constants';
import type { useBuyPacks } from '#app/features/Collectibles/hooks/useBuyPacks';
import { DEVNET_ASSET } from '#app/features/Collectibles/testUtils/settlement';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';

let mockWalletTokens: WalletPayToken[];
const walletUsdc = {
  ...usdcSolanaAsset,
  balance: { amount: '26.14207' },
  fiatValue: 26.16,
  balanceInSelectedCurrency: '€26.16',
};

const idleBuyState = { isPending: false };
let mockBuyState: typeof idleBuyState & {
  pendingMemo?: string;
  failure?: ReturnType<typeof useBuyPacks>['failure'];
  data?: {
    cardId: string;
    pendingMemo?: string;
    partialPurchase?: { purchased: number; quantity: number };
  };
} = idleBuyState;

const mockBuyPacks = jest.fn();
const mockUseBuyPacks = jest.fn();
const mockRefresh = jest.fn();
let mockBalance: Pick<UsdcBalance, 'status' | 'baseUnits'>;

jest.mock('../hooks/useBuyPacks', () => ({
  useBuyPacks: (...args: unknown[]) => {
    mockUseBuyPacks(...args);
    return { mutate: mockBuyPacks, reset: jest.fn(), ...mockBuyState };
  },
}));

jest.mock('../providers/pack-partner/hooks/useUsdcBalance', () => ({
  useUsdcBalance: () => ({
    ...mockBalance,
    formatted:
      mockBalance.baseUnits === undefined
        ? undefined
        : mockFormatUsdcAmount(mockBalance.baseUnits),
    refresh: mockRefresh,
  }),
}));

jest.mock('#app/selectors/payTokens', () => ({
  selectWalletPayTokens: () => mockWalletTokens,
}));

let mockQuickBuySheet: React.ReactNode = null;

jest.mock('#app/components/UI/QuickBuy/QuickBuySheetHost', () => ({
  useQuickBuySheet: () => ({
    openQuickBuy: jest.fn(),
    closeQuickBuy: jest.fn(),
    isQuickBuyOpen: mockQuickBuySheet !== null,
    quickBuySheet: mockQuickBuySheet,
  }),
}));

const cataloguePack = createPackTypeItem({ price: '25000000' }).pack;
const { formatCurrency } = getFormatters();
describe('BuySheetView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockWalletTokens = [{ ...walletUsdc, balance: { amount: '600' } }];
    mockBalance = { status: 'ready', baseUnits: 600_000_000n };
    mockBuyState = idleBuyState;
    mockQuickBuySheet = null;
  });

  it('shows the pack name as the title', () => {
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(screen.getByText(cataloguePack.name)).toBeOnTheScreen();
  });

  it('labels the button for one pack by default', () => {
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.open_packs', {
          count: 1,
          price: formatCurrency(25, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('updates the button label and exact total with the chosen quantity', () => {
    const pack = createPackTypeItem({ price: '24490000' }).pack;
    render(<BuySheetView pack={pack} onDismiss={jest.fn()} />);

    fireEvent.press(
      screen.getByRole('button', {
        name: '10',
      }),
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.open_packs', {
          count: 10,
          price: formatCurrency(244.9, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: '10',
      }),
    ).toBeSelected();
    expect(
      screen.getAllByText(formatCurrency(244.9, 'USD'))[0],
    ).toBeOnTheScreen();
  });

  it('uses the settlement balance even when the wallet reports zero for hidden USDC', () => {
    mockWalletTokens = [
      {
        ...walletUsdc,
        balance: { amount: '0' },
        balanceInSelectedCurrency: formatCurrency(0, 'USD'),
      },
    ];
    mockBalance = { status: 'ready', baseUnits: 30_000_000n };
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);
    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.pay_with_balance', {
          symbol: 'USDC',
          balance: '30',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.open_packs', {
          count: 1,
          price: formatCurrency(25, 'USD'),
        }),
      }),
    ).toBeEnabled();
  });

  it('uses the Devnet settlement asset to buy a Devnet pack', () => {
    const pack = { ...cataloguePack, assetId: DEVNET_ASSET };
    mockBalance = { status: 'ready', baseUnits: 25_000_000n };
    render(<BuySheetView pack={pack} onDismiss={jest.fn()} />);
    expect(mockUseBuyPacks).toHaveBeenCalledWith(
      pack,
      DEVNET_ASSET,
      mockRefresh,
    );
    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.open_packs', {
          count: 1,
          price: formatCurrency(25, 'USD'),
        }),
      }),
    );
    expect(mockBuyPacks).toHaveBeenCalledWith(
      { quantity: 1 },
      expect.any(Object),
    );
  });

  it('disables checkout without offering Mainnet funding for a Devnet shortfall', () => {
    mockBalance = { status: 'ready', baseUnits: 24_999_999n };
    render(
      <BuySheetView
        pack={{ ...cataloguePack, assetId: DEVNET_ASSET }}
        onDismiss={jest.fn()}
      />,
    );
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.insufficient_funds'),
      }),
    ).toBeDisabled();
    expect(
      screen.queryByText(strings('collectibles.buy_sheet.add_funds')),
    ).toBeNull();
  });

  it('blocks purchase without an alert while loading and shows an alert after failure', () => {
    mockBalance = { status: 'loading', baseUnits: 100_000_000n };
    const props = { pack: cataloguePack, onDismiss: jest.fn() };
    render(<BuySheetView {...props} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.open_packs', {
          count: 1,
          price: formatCurrency(25, 'USD'),
        }),
      }),
    ).toBeDisabled();
    mockBalance = { status: 'unavailable', baseUnits: 100_000_000n };
    screen.rerender(<BuySheetView {...props} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      strings('collectibles.buy_sheet.payment_token_unavailable'),
    );
  });

  it('disables checkout when the selected token cannot cover the total', () => {
    const token = {
      ...walletUsdc,
      id: 'eip155:1/slip44:60' as const,
      chainId: 'eip155:1' as const,
      balance: { amount: '1' },
      metadata: {
        ...walletUsdc.metadata,
        type: 'native',
        symbol: 'ETH',
        name: 'Ether',
      },
      price: { ...walletUsdc.price, usdPrice: 1 },
    };
    mockWalletTokens = [walletUsdc, token];
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    fireEvent.press(screen.getByTestId(collectiblesTestIds.payWithRow));
    fireEvent.press(screen.getByText('Ether'));

    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.insufficient_funds'),
      }),
    ).toBeDisabled();
  });

  it('shows a status check action after a partial purchase', () => {
    const partialPurchase = { purchased: 1, quantity: 2 };
    mockBuyState = {
      ...idleBuyState,
      data: { cardId: 'first-card', partialPurchase, pendingMemo: 'remaining' },
    };

    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      strings('collectibles.buy_sheet.partial_purchase', partialPurchase),
    );
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.check_purchase_status'),
      }),
    ).toBeEnabled();
  });

  it('updates the button label when + is pressed', () => {
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    fireEvent.press(screen.getByLabelText('Increase quantity'));

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.open_packs', {
          count: 2,
          price: formatCurrency(50, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('updates the stepper label when a chip is pressed', () => {
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    fireEvent.press(
      screen.getByRole('button', {
        name: '10',
      }),
    );

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.pack_count', { count: 10 }),
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '10' })).toBeSelected();
  });

  it('selects the 20 packs chip at the cap', () => {
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    fireEvent.press(
      screen.getByRole('button', {
        name: '20',
      }),
    );

    expect(
      screen.getAllByRole('button', {
        name: '20',
      })[0],
    ).toBeSelected();
  });

  it('does not select the 10 packs chip at the cap', () => {
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    fireEvent.press(
      screen.getByRole('button', {
        name: '20',
      }),
    );

    expect(
      screen.getByRole('button', {
        name: '10',
      }),
    ).not.toBeSelected();
  });

  it('offers Add Funds when the selected USDC on Solana balance is insufficient', () => {
    mockBalance = { status: 'ready', baseUnits: 24_000_000n };
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.add_funds'),
      }),
    ).toBeEnabled();
    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.add_funds_shortfall', {
          amount: formatCurrency(1, 'USD', { maximumFractionDigits: 6 }),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('defaults to USDC on Solana with a zero balance when no token is held', () => {
    mockWalletTokens = [];
    mockBalance = { status: 'ready', baseUnits: 0n };
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />, {
      state: {
        engine: {
          backgroundState: { AssetsController: { selectedCurrency: 'eur' } },
        },
      },
    });

    expect(
      screen.getByText(
        strings('collectibles.buy_sheet.pay_with_balance', {
          symbol: 'USDC',
          balance: formatCurrency(0, 'EUR'),
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.add_funds'),
      }),
    ).toBeEnabled();
  });

  it('shows Quick Buy and blocks purchase while funds are being added', () => {
    mockQuickBuySheet = <View testID="quick-buy-sheet" />;

    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(screen.getByTestId('quick-buy-sheet')).toBeOnTheScreen();
    expect(screen.getByTestId(collectiblesTestIds.payWithRow)).toBeDisabled();
  });

  it('shows No fees for the supported Solana settlement', () => {
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(
      screen.getByText(strings('collectibles.buy_sheet.no_fees')),
    ).toBeOnTheScreen();
  });

  it('disables checkout for a selected token without a USD price', () => {
    mockWalletTokens = [
      walletUsdc,
      {
        ...walletUsdc,
        id: 'eip155:1/slip44:60',
        chainId: 'eip155:1',
        metadata: {
          ...walletUsdc.metadata,
          type: 'native',
          symbol: 'ETH',
          name: 'Ether',
        },
        balanceInSelectedCurrency: undefined,
      },
    ];
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    fireEvent.press(screen.getByTestId(collectiblesTestIds.payWithRow));
    fireEvent.press(screen.getByText('Ether'));

    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.open_packs', {
          count: 1,
          price: formatCurrency(25, 'USD'),
        }),
      }),
    ).toBeDisabled();
  });

  it('shows Buying and locks the form while the purchase is pending', () => {
    mockBuyState = { isPending: true };
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(
      screen.getByText(strings('collectibles.buy_sheet.buying')),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Increase quantity')).toBeDisabled();
    expect(
      screen.getByRole('button', {
        name: '5',
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole('switch', {
        name: strings('collectibles.buy_sheet.auto_buyback'),
      }),
    ).toBeDisabled();
    expect(screen.getByTestId(collectiblesTestIds.payWithRow)).toBeDisabled();
  });

  it('shows the error and retry action when a status check fails', () => {
    mockBuyState = {
      ...idleBuyState,
      failure: 'purchaseFailed',
      pendingMemo: 'submitted-payment',
    };
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      strings('collectibles.buy_sheet.purchase_status_failed'),
    );
    expect(
      screen.getByRole('button', {
        name: strings('collectibles.buy_sheet.check_purchase_status'),
      }),
    ).toBeEnabled();
  });

  it('shows a payment-method error when checkout rejects the selected asset', () => {
    mockBuyState = { ...idleBuyState, failure: 'unsupportedPaymentAsset' };
    render(<BuySheetView pack={cataloguePack} onDismiss={jest.fn()} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      strings('collectibles.buy_sheet.payment_asset_rejected'),
    );
  });

  it('shows a plain auto-buyback label when the rate is unknown', () => {
    const { pack } = createPackTypeItem({
      instantBuybackPercent: undefined,
    });
    render(<BuySheetView pack={pack} onDismiss={jest.fn()} />);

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
