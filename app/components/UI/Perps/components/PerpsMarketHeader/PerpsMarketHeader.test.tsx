import React from 'react';
import { Text } from '@metamask/design-system-react-native';
import { act, fireEvent, within } from '@testing-library/react-native';
import { Image } from 'expo-image';
import {
  METAMASK_PERPS_ICONS_BASE_URL,
  PerpsMode,
  type PerpsMarketData,
} from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import {
  PerpsMarketHeaderSelectorsIDs,
  PerpsModeToggleSelectorsIDs,
  PerpsProMarketViewSelectorsIDs,
} from '../../Perps.testIds';
import PerpsMarketHeader from './PerpsMarketHeader';
import { FLOATING_HEADER_FADE_TEST_ID } from '../../../../../component-library/components-temp/HeaderGlass';
import { createProMarketHeaderTestIDs } from './perpsMarketHeaderTestIds';
import { GLOW_TOTAL_MS } from '../PerpsModeToggle/PerpsModeSwitchPill';
import {
  ImpactMoment,
  playImpact,
  playSelection,
} from '../../../../../util/haptics';

const walletButtonTestID = createProMarketHeaderTestIDs()
  .walletButton as string;

jest.mock('../../providers/PerpsStreamManager');

jest.mock('../../hooks/stream', () => ({
  usePerpsLivePrices: jest.fn(() => ({
    BTC: {
      symbol: 'BTC',
      price: '45000',
      percentChange24h: '2.5',
      timestamp: 1700000000000,
      isTradable: true,
    },
  })),
}));
jest.mock('../../../../../util/haptics');

let mockIsMultiProviderEnabled = false;
jest.mock('../../hooks/usePerpsProvider', () => ({
  usePerpsProvider: () => ({
    isMultiProviderEnabled: mockIsMultiProviderEnabled,
  }),
}));

let mockIsBrandRefresh = false;
jest.mock(
  '../../../../../selectors/featureFlagController/perpsBrandRefresh',
  () => ({
    selectPerpsBrandRefreshEnabled: () => mockIsBrandRefresh,
  }),
);

const mockMarket: PerpsMarketData = {
  symbol: 'BTC',
  name: 'Bitcoin',
  price: '$45,000.00',
  change24h: '+$1,125.00',
  change24hPercent: '+2.50%',
  volume: '$1.23B',
  maxLeverage: '40x',
};

const initialState = {
  engine: {
    backgroundState,
  },
};

const renderHeader = (
  overrides: Partial<React.ComponentProps<typeof PerpsMarketHeader>> = {},
) =>
  renderWithProvider(
    <PerpsMarketHeader
      market={mockMarket}
      testIDs={createProMarketHeaderTestIDs()}
      mode={PerpsMode.Pro}
      {...overrides}
    />,
    { state: initialState },
  );

describe('PerpsMarketHeader', () => {
  beforeEach(() => {
    jest.mocked(playImpact).mockClear();
    jest.mocked(playSelection).mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
    mockIsBrandRefresh = false;
    mockIsMultiProviderEnabled = false;
  });

  describe('token logo', () => {
    const lighterGold = {
      ...mockMarket,
      symbol: 'XAU',
      providerId: 'lighter' as const,
      marketKey: 'xyz:GOLD',
    };

    it.each([true, false])(
      'resolves the Lighter icon from the marketKey (multi-provider %s)',
      (isMultiProvider) => {
        mockIsMultiProviderEnabled = isMultiProvider;

        const { UNSAFE_getAllByType } = renderHeader({ market: lighterGold });

        // The token image renders first; the venue badge adds a later one.
        expect(UNSAFE_getAllByType(Image)[0].props.source.uri).toBe(
          `${METAMASK_PERPS_ICONS_BASE_URL}hip3:xyz_GOLD.svg`,
        );
      },
    );
  });

  describe('venue badge', () => {
    const badgeTestID = `${PerpsProMarketViewSelectorsIDs.HEADER_ASSET_ICON}-venue-badge`;

    it('shows the badge from the market venue when multi-provider is on', () => {
      mockIsMultiProviderEnabled = true;

      const { getByTestId } = renderHeader({
        market: { ...mockMarket, providerId: 'lighter' },
      });

      expect(getByTestId(badgeTestID)).toHaveProp(
        'accessibilityLabel',
        'Lighter',
      );
    });

    it('prefers an explicit providerId over the market venue', () => {
      mockIsMultiProviderEnabled = true;

      const { getByTestId } = renderHeader({
        market: { ...mockMarket, providerId: 'lighter' },
        providerId: 'hyperliquid',
      });

      expect(getByTestId(badgeTestID)).toHaveProp(
        'accessibilityLabel',
        'HyperLiquid',
      );
    });

    it('falls back to the default venue when the market has none', () => {
      mockIsMultiProviderEnabled = true;

      const { getByTestId } = renderHeader();

      expect(getByTestId(badgeTestID)).toHaveProp(
        'accessibilityLabel',
        'HyperLiquid',
      );
    });

    it('hides the badge when multi-provider is off', () => {
      const { queryByTestId } = renderHeader({
        market: { ...mockMarket, providerId: 'lighter' },
        providerId: 'lighter',
      });

      expect(queryByTestId(badgeTestID)).toBeNull();
    });
  });

  it('renders the asset name, leverage, and ticker subtitle', () => {
    const { getByTestId, getByText } = renderHeader();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SYMBOL),
    ).toHaveTextContent('Bitcoin');
    expect(getByText('40x')).toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SUBTITLE),
    ).toHaveTextContent('BTC-USD perp');
  });

  it('falls back to the display symbol when the market has no name', () => {
    const { getByTestId, queryByText } = renderHeader({
      market: { symbol: 'ETH', maxLeverage: '25x' },
    });

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SYMBOL),
    ).toHaveTextContent('ETH');
    expect(queryByText('Bitcoin')).not.toBeOnTheScreen();
  });

  it('hides the leverage tag when maxLeverage is missing', () => {
    const { getByTestId, queryByText } = renderHeader({
      market: { symbol: 'BTC', name: 'Bitcoin' },
    });

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SYMBOL),
    ).toHaveTextContent('Bitcoin');
    expect(queryByText('40x')).not.toBeOnTheScreen();
  });

  it('strips HIP-3 dex prefixes from the ticker subtitle', () => {
    const { getByTestId } = renderHeader({
      market: { symbol: 'xyz:TSLA', name: 'Tesla', maxLeverage: '10x' },
    });

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SYMBOL),
    ).toHaveTextContent('Tesla');
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SUBTITLE),
    ).toHaveTextContent('TSLA-USD perp');
  });

  it('fires onBackPress from the back button', () => {
    const onBackPress = jest.fn();
    const { getByTestId } = renderHeader({ onBackPress });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_BACK_BUTTON),
    );

    expect(onBackPress).toHaveBeenCalledTimes(1);
  });

  it('plays PageNavigation when back is pressed with enableHaptics', () => {
    const onBackPress = jest.fn();
    const { getByTestId } = renderHeader({ onBackPress, enableHaptics: true });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_BACK_BUTTON),
    );

    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
    expect(onBackPress).toHaveBeenCalledTimes(1);
  });

  it('does not play a haptic on back press when enableHaptics is omitted', () => {
    const onBackPress = jest.fn();
    const { getByTestId } = renderHeader({ onBackPress });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_BACK_BUTTON),
    );

    expect(playImpact).not.toHaveBeenCalled();
    expect(playSelection).not.toHaveBeenCalled();
  });

  it('omits the back button when onBackPress is not provided', () => {
    const { queryByTestId } = renderHeader();

    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER_BACK_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('fires onIdentityPress from the market identity and shows the caret', () => {
    const onIdentityPress = jest.fn();
    const { getByTestId } = renderHeader({ onIdentityPress });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_MARKET_LIST_BUTTON),
    );

    expect(onIdentityPress).toHaveBeenCalledTimes(1);
  });

  it('renders a non-interactive identity when onIdentityPress is omitted', () => {
    const { queryByTestId, getByTestId } = renderHeader();

    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER_MARKET_LIST_BUTTON),
    ).not.toBeOnTheScreen();
    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SYMBOL),
    ).toBeOnTheScreen();
  });

  it('hides the market identity for the Lite header layout', () => {
    const { queryByTestId } = renderHeader({
      showMarketIdentity: false,
    });

    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER_SYMBOL),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER_ASSET_ICON),
    ).not.toBeOnTheScreen();
  });

  it('fires onWalletPress from the wallet button', () => {
    const onWalletPress = jest.fn();
    const { getByTestId } = renderHeader({ onWalletPress });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON),
    );

    expect(onWalletPress).toHaveBeenCalledTimes(1);
  });

  it('fires onFavoritePress from the favorite button', () => {
    const onFavoritePress = jest.fn();
    const { getByTestId } = renderHeader({ onFavoritePress });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_FAVORITE_BUTTON),
    );

    expect(onFavoritePress).toHaveBeenCalledTimes(1);
  });

  it('plays selection when favorite is pressed with enableHaptics', () => {
    const onFavoritePress = jest.fn();
    const { getByTestId } = renderHeader({
      onFavoritePress,
      enableHaptics: true,
    });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_FAVORITE_BUTTON),
    );

    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('plays PageNavigation when wallet is pressed with enableHaptics', () => {
    const onWalletPress = jest.fn();
    const { getByTestId } = renderHeader({
      onWalletPress,
      enableHaptics: true,
    });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON),
    );

    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
  });

  it('plays TabChange as soon as a mode-pill switch is accepted', async () => {
    jest.useFakeTimers();
    const onModeChange = jest.fn();
    const { getByTestId } = renderHeader({
      onModeChange,
      enableHaptics: true,
    });

    await act(async () => {
      fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT));
    });

    expect(onModeChange).toHaveBeenCalledWith(PerpsMode.Lite);
    expect(playImpact).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.TabChange);

    // Drain the shimmer timer so it cannot leak into later tests.
    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
    });

    expect(playImpact).toHaveBeenCalledTimes(1);
  });

  it('keeps other Lite header actions silent when mode haptics are enabled', async () => {
    jest.useFakeTimers();
    const onBackPress = jest.fn();
    const onModeChange = jest.fn();
    const { getByTestId } = renderHeader({
      mode: PerpsMode.Lite,
      onBackPress,
      onModeChange,
      enableModeHaptics: true,
    });

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_BACK_BUTTON),
    );
    expect(playImpact).not.toHaveBeenCalled();

    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT));

    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
      await Promise.resolve();
    });

    expect(onModeChange).toHaveBeenCalledWith(PerpsMode.Pro);
    expect(playImpact).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.TabChange);
  });

  it.each([
    {
      isFavorite: true,
      accessibilityLabel: strings('perps.market_details.remove_from_watchlist'),
    },
    {
      isFavorite: false,
      accessibilityLabel: strings('perps.market_details.add_to_watchlist'),
    },
  ])(
    'exposes $accessibilityLabel when isFavorite is $isFavorite',
    ({ isFavorite, accessibilityLabel }) => {
      const { getByTestId } = renderHeader({
        onFavoritePress: jest.fn(),
        isFavorite,
      });

      const favoriteButton = getByTestId(
        PerpsProMarketViewSelectorsIDs.HEADER_FAVORITE_BUTTON,
      );

      expect(favoriteButton).toBeOnTheScreen();
      expect(favoriteButton.props.accessibilityLabel).toBe(accessibilityLabel);
    },
  );

  it('fires onModeChange from the active Pro mode pill without waiting for the shimmer', () => {
    jest.useFakeTimers();
    const onModeChange = jest.fn();
    const { getByTestId } = renderHeader({ onModeChange });

    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT));

    expect(onModeChange).toHaveBeenCalledWith(PerpsMode.Lite);

    // Drain the shimmer timer so it cannot leak into later tests.
    act(() => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
    });

    expect(onModeChange).toHaveBeenCalledTimes(1);
  });

  it('omits the mode pill when mode is not provided', () => {
    const { queryByTestId } = renderHeader({
      mode: undefined,
      onModeChange: jest.fn(),
    });

    expect(
      queryByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT),
    ).not.toBeOnTheScreen();
  });

  it('exposes accessibility labels on back and wallet buttons', () => {
    const { getByLabelText } = renderHeader({
      onBackPress: jest.fn(),
      onWalletPress: jest.fn(),
    });

    expect(
      getByLabelText(strings('perps.market_details.back')),
    ).toBeOnTheScreen();
    expect(
      getByLabelText(strings('perps.market_details.wallet')),
    ).toBeOnTheScreen();
  });

  it.each(['warning', 'danger'] as const)(
    'badges the wallet button and names the account ratio for %s',
    (walletRiskTone) => {
      const { getByTestId, getByLabelText } = renderHeader({
        onWalletPress: jest.fn(),
        walletRiskTone,
      });

      expect(
        getByTestId(`${walletButtonTestID}-risk-badge`, {
          includeHiddenElements: true,
        }),
      ).toBeOnTheScreen();
      expect(
        getByLabelText(
          `${strings('perps.market_details.wallet')}, ${strings(
            'perps.crossMarginSummary.account_ratio',
          )}`,
        ),
      ).toBeOnTheScreen();
    },
  );

  it.each([['safe' as const], [undefined]])(
    'leaves the wallet button plain for the %s risk level',
    (walletRiskTone) => {
      const { queryByTestId, getByLabelText } = renderHeader({
        onWalletPress: jest.fn(),
        walletRiskTone,
      });

      expect(
        queryByTestId(`${walletButtonTestID}-risk-badge`, {
          includeHiddenElements: true,
        }),
      ).not.toBeOnTheScreen();
      expect(
        getByLabelText(strings('perps.market_details.wallet')),
      ).toBeOnTheScreen();
    },
  );

  it('omits end actions when their handlers are not provided', () => {
    const { queryByTestId } = renderHeader();

    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER_FAVORITE_BUTTON),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT),
    ).not.toBeOnTheScreen();
  });

  it('renders wallet and favorite actions when handlers exist even without testIDs', () => {
    const onWalletPress = jest.fn();
    const onFavoritePress = jest.fn();
    const {
      walletButton: _walletButton,
      favoriteButton: _favoriteButton,
      ...testIDsWithoutActions
    } = createProMarketHeaderTestIDs();
    const { getByLabelText } = renderHeader({
      testIDs: testIDsWithoutActions,
      onWalletPress,
      onFavoritePress,
    });

    fireEvent.press(getByLabelText('Perps balance'));
    fireEvent.press(getByLabelText('Add to watchlist'));

    expect(onWalletPress).toHaveBeenCalledTimes(1);
    expect(onFavoritePress).toHaveBeenCalledTimes(1);
  });

  it('renders endAccessory instead of default actions when provided', () => {
    const onFavoritePress = jest.fn();
    const { getByTestId, queryByTestId } = renderHeader({
      onFavoritePress,
      endAccessory: <Text testID="lite-custom-actions">custom</Text>,
    });

    expect(getByTestId('lite-custom-actions')).toBeOnTheScreen();
    expect(
      queryByTestId(PerpsMarketHeaderSelectorsIDs.FAVORITE_BUTTON),
    ).toBeNull();
    expect(
      queryByTestId(PerpsProMarketViewSelectorsIDs.HEADER_FAVORITE_BUTTON),
    ).toBeNull();
  });

  it('displays the chart-synced currentPrice instead of the live stream price', () => {
    const { getByTestId } = renderHeader({ currentPrice: 51000 });

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_PRICE),
    ).toHaveTextContent('$51,000');
  });

  it('falls back to the live stream price when currentPrice is omitted', () => {
    const { getByTestId } = renderHeader();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_PRICE),
    ).toHaveTextContent('$45,000');
  });

  it('displays a placeholder when the chart-synced currentPrice is 0', () => {
    const { getByTestId } = renderHeader({ currentPrice: 0 });

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_PRICE),
    ).toHaveTextContent('$---');
  });

  describe('brand refresh', () => {
    const testIDs = createProMarketHeaderTestIDs();
    const glassTestID = `${testIDs.container}-glass`;

    beforeEach(() => {
      mockIsBrandRefresh = true;
    });

    it('floats over the content on the glass backdrop', () => {
      const { getByTestId } = renderHeader();

      expect(getByTestId(glassTestID)).toBeOnTheScreen();
      expect(getByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
    });

    it('pads the status bar by topInset', () => {
      const { getByTestId } = renderHeader({ topInset: 47 });

      expect(getByTestId(glassTestID)).toHaveStyle({ paddingTop: 47 });
    });

    it('groups the wallet and favorite icons in one capsule', () => {
      const { getByTestId } = renderHeader({
        onWalletPress: jest.fn(),
        onFavoritePress: jest.fn(),
      });

      const capsule = getByTestId(`${testIDs.container}-actions-capsule`);
      expect(
        within(capsule).getByTestId(testIDs.walletButton as string),
      ).toBeOnTheScreen();
      expect(
        within(capsule).getByTestId(`${testIDs.walletButton}-wrapper`),
      ).toHaveStyle({ alignSelf: 'center' });
      expect(
        within(capsule).getByTestId(testIDs.favoriteButton as string),
      ).toBeOnTheScreen();
    });

    it('keeps the plain in-flow header when the flag is off', () => {
      mockIsBrandRefresh = false;

      const { queryByTestId } = renderHeader({
        onWalletPress: jest.fn(),
        onFavoritePress: jest.fn(),
      });

      expect(queryByTestId(glassTestID)).toBeNull();
      expect(queryByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeNull();
      expect(queryByTestId(`${testIDs.container}-actions-capsule`)).toBeNull();
    });
  });
});
