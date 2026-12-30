import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { DiscountType } from '@metamask/bridge-controller';
import Routes from '../../../constants/navigation/Routes';
import { MembershipVipBadgeSelectorsIDs } from '../shared/MembershipVipBadge/MembershipVipBadge';
import QuickBuyQuoteDetailsScreen from './QuickBuyQuoteDetailsScreen';
import { useQuickBuyContext } from './useQuickBuyContext';

jest.mock('./useQuickBuyContext', () => ({
  useQuickBuyContext: jest.fn(),
}));

jest.mock('../Rewards/hooks/useVipTier', () => ({
  useVipTier: () => 1,
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock('./components/QuickBuySubScreenHeader', () => {
  const ReactMock = jest.requireActual('react');
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ title, onBack }: { title: string; onBack: () => void }) =>
      ReactMock.createElement(
        ReactMock.Fragment,
        null,
        ReactMock.createElement(Text, { testID: 'mock-header-title' }, title),
        ReactMock.createElement(
          TouchableOpacity,
          { testID: 'mock-back-button', onPress: onBack },
          null,
        ),
      ),
  };
});

jest.mock('./components/QuickBuyQuoteCountdown', () => {
  const ReactMock = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () =>
      ReactMock.createElement(Text, { testID: 'mock-countdown' }, 'countdown'),
  };
});

// Render children as ReactNodes so testIDs inside them are accessible.
jest.mock('../../../component-library/components-temp/KeyValueRow', () => {
  const ReactMock = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const passThrough = ({ children }: { children?: React.ReactNode }) =>
    ReactMock.createElement(View, null, children);
  const Label = ({ label }: { label: unknown }) =>
    ReactMock.isValidElement(label)
      ? label
      : ReactMock.createElement(View, null);
  return {
    __esModule: true,
    KeyValueRowStubs: { Root: passThrough, Section: passThrough, Label },
    TooltipSizes: { Sm: 'sm' },
    KeyValueRowSectionAlignments: { RIGHT: 'right' },
  };
});

const buildContext = (overrides = {}) => ({
  sourceToken: undefined,
  destToken: undefined,
  activeQuote: { quote: {} },
  hasValidAmount: true,
  formattedNetworkFee: '$1.23',
  formattedSlippage: '0.5%',
  formattedMinimumReceived: '0.99 ETH',
  formattedMinimumReceivedFiat: '$3,200',
  formattedRate: '1 USDC = 0.0003 ETH',
  formattedPriceImpact: '-',
  isPriceImpactError: false,
  quotesLastFetchedAt: Date.now(),
  quoteRefreshRateMs: 30000,
  setActiveScreen: jest.fn(),
  ...overrides,
});

describe('QuickBuyQuoteDetailsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useQuickBuyContext as jest.Mock).mockReturnValue(buildContext());
  });

  it('renders the quote details title in the sub-screen header', () => {
    render(<QuickBuyQuoteDetailsScreen />);
    expect(screen.getByTestId('mock-header-title')).toHaveTextContent(
      'social_leaderboard.quick_buy.quote_details_title',
    );
  });

  it('always renders the countdown timer inline with the rate row', () => {
    render(<QuickBuyQuoteDetailsScreen />);
    expect(screen.getByTestId('mock-countdown')).toBeOnTheScreen();
  });

  it('names the tooltip control with its title and a localized hint', () => {
    render(<QuickBuyQuoteDetailsScreen />);

    expect(screen.getByLabelText('bridge.slippage_info_title')).toHaveProp(
      'accessibilityHint',
      'bridge.tooltip_accessibility_hint',
    );
  });

  it('opens the tooltip when a dotted label is pressed', () => {
    render(<QuickBuyQuoteDetailsScreen />);

    fireEvent.press(screen.getByText('social_leaderboard.quick_buy.slippage'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.TOOLTIP_MODAL,
      params: {
        title: 'bridge.slippage_info_title',
        tooltip: 'bridge.slippage_info_description',
        footerText: undefined,
        buttonText: undefined,
        onButtonPress: undefined,
        dismissOnButtonPress: undefined,
      },
    });
  });

  it('shows a loading state while the first quote is blocking', () => {
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({ isBlockingQuoteLoad: true }),
    );

    render(<QuickBuyQuoteDetailsScreen />);

    expect(
      screen.getByText('social_leaderboard.quick_buy.loading'),
    ).toBeOnTheScreen();
  });

  it('calls setActiveScreen("selectQuote") when the rate row is pressed', () => {
    const setActiveScreen = jest.fn();
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({ setActiveScreen }),
    );
    render(<QuickBuyQuoteDetailsScreen />);
    fireEvent.press(screen.getByTestId('quick-buy-rate-row'));
    expect(setActiveScreen).toHaveBeenCalledWith('selectQuote');
  });

  it('navigates to slippage modal with token chainIds (including CAIP)', () => {
    const sourceChainId = '0x1' as const;
    const destChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({
        sourceToken: { chainId: sourceChainId },
        destToken: { chainId: destChainId },
      }),
    );
    render(<QuickBuyQuoteDetailsScreen />);
    fireEvent.press(screen.getByTestId('quick-buy-edit-slippage'));
    expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
      screen: Routes.BRIDGE.MODALS.SWAP_DEFAULT_SLIPPAGE_MODAL,
      params: { sourceChainId, destChainId },
    });
  });

  it('calls setActiveScreen("amount") when back is pressed', () => {
    const setActiveScreen = jest.fn();
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({ setActiveScreen }),
    );
    render(<QuickBuyQuoteDetailsScreen />);
    fireEvent.press(screen.getByTestId('mock-back-button'));
    expect(setActiveScreen).toHaveBeenCalledWith('amount');
  });

  it('does not show a "Get new quote" button', () => {
    render(<QuickBuyQuoteDetailsScreen />);
    expect(
      screen.queryByTestId('quick-buy-get-new-quote'),
    ).not.toBeOnTheScreen();
  });

  it('does not render the price impact row when isPriceImpactError is false', () => {
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({ isPriceImpactError: false }),
    );
    render(<QuickBuyQuoteDetailsScreen />);
    expect(
      screen.queryByText('bridge.price_impact_info_title'),
    ).not.toBeOnTheScreen();
  });

  it('renders the price impact row with formatted value when isPriceImpactError is true', () => {
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({
        isPriceImpactError: true,
        formattedPriceImpact: '25.00%',
      }),
    );
    render(<QuickBuyQuoteDetailsScreen />);
    expect(
      screen.getByText('bridge.price_impact_info_title'),
    ).toBeOnTheScreen();
    expect(screen.getByText('25.00%')).toBeOnTheScreen();
  });

  it('hides the Member badge for a subscription discount', () => {
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({
        discountBadge: { type: DiscountType.SUBSCRIPTION },
        baseFeePercentage: '0.875%',
        metamaskFeePercent: 0,
      }),
    );

    render(<QuickBuyQuoteDetailsScreen />);

    expect(
      screen.queryByTestId(MembershipVipBadgeSelectorsIDs.MEMBER_BADGE),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(MembershipVipBadgeSelectorsIDs.VIP_BADGE),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId('rewards-discount-badge'),
    ).not.toBeOnTheScreen();
    expect(screen.getByText('0.875%')).toBeOnTheScreen();
    expect(screen.getByText('0%')).toBeOnTheScreen();
  });

  it('shows the VIP badge for a VIP discount', () => {
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({
        discountBadge: { type: DiscountType.VIP },
        baseFeePercentage: '0.875%',
        metamaskFeePercent: 0.435,
      }),
    );

    render(<QuickBuyQuoteDetailsScreen />);

    expect(
      screen.getByTestId(MembershipVipBadgeSelectorsIDs.VIP_BADGE),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(MembershipVipBadgeSelectorsIDs.MEMBER_BADGE),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId('rewards-discount-badge'),
    ).not.toBeOnTheScreen();
  });

  it('shows the promo discount badge label', () => {
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({
        discountBadge: {
          type: DiscountType.PROMO,
          label: 'bridge.discount_badge_promo',
        },
      }),
    );

    render(<QuickBuyQuoteDetailsScreen />);

    expect(screen.getByTestId('rewards-discount-badge')).toHaveTextContent(
      'bridge.discount_badge_promo',
    );
    expect(
      screen.queryByTestId(MembershipVipBadgeSelectorsIDs.MEMBER_BADGE),
    ).not.toBeOnTheScreen();
  });

  it('shows the "enter an amount" empty state when there is no quote and no committed amount', () => {
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({ activeQuote: undefined, hasValidAmount: false }),
    );
    render(<QuickBuyQuoteDetailsScreen />);
    expect(
      screen.getByText(
        'social_leaderboard.quick_buy.quote_details_empty_no_amount',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('quick-buy-rate-row')).not.toBeOnTheScreen();
  });

  it('shows the "no quote" empty state when an amount is entered but no quote resolves', () => {
    (useQuickBuyContext as jest.Mock).mockReturnValue(
      buildContext({ activeQuote: undefined, hasValidAmount: true }),
    );
    render(<QuickBuyQuoteDetailsScreen />);
    expect(
      screen.getByText(
        'social_leaderboard.quick_buy.quote_details_empty_no_quote',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('quick-buy-rate-row')).not.toBeOnTheScreen();
  });
});
