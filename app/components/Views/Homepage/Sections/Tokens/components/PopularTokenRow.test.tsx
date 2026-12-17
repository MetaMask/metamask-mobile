import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import PopularTokenRow from './PopularTokenRow';
import type { PopularToken } from '../hooks/usePopularTokens';
import { TokenDetailsSource } from '../../../../../UI/TokenDetails/constants/constants';
import I18n from '../../../../../../../locales/i18n';

const mockNavigate = jest.fn();
const mockGoToBuy = jest.fn();
const mockTrackBuyButtonClicked = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

jest.mock('../../../../../UI/Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: () => ({
    goToBuy: mockGoToBuy,
  }),
}));

jest.mock('../hooks', () => ({
  useRampsButtonClickedEvent: () => ({
    trackBuyButtonClicked: mockTrackBuyButtonClicked,
  }),
}));

jest.mock('../../../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(() => 'usd'),
}));

// Mock AvatarToken to avoid deep selector dependencies
jest.mock(
  '../../../../../../component-library/components/Avatars/Avatar/variants/AvatarToken',
  () => {
    const { View } = jest.requireActual('react-native');
    return ({
      name,
      testID,
    }: {
      name: string;
      testID?: string;
      imageSource?: { uri: string };
      size?: string;
    }) => <View testID={testID || `avatar-${name}`} />;
  },
);

const createMockToken = (
  overrides: Partial<PopularToken> = {},
): PopularToken => ({
  assetId: 'eip155:1/erc20:0x1234567890abcdef1234567890abcdef12345678',
  name: 'Test Token',
  symbol: 'TEST',
  iconUrl: 'https://example.com/icon.png',
  price: 100.5,
  priceChange1d: 5.25,
  ...overrides,
});

describe('PopularTokenRow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders token name and symbol', () => {
      const token = createMockToken({ name: 'Ethereum', symbol: 'ETH' });

      renderWithProvider(<PopularTokenRow token={token} />);

      expect(screen.getByText('Ethereum')).toBeOnTheScreen();
    });

    it('renders price with currency formatting', () => {
      const token = createMockToken({ price: 1234.56 });

      renderWithProvider(<PopularTokenRow token={token} />);

      // Price is rendered with dot separator when percentage exists (e.g. "$1,234.56 • +5.25%")
      expect(screen.getByText(/\$1,234\.56/)).toBeOnTheScreen();
    });

    it('renders dash when price is undefined', () => {
      const token = createMockToken({ price: undefined });

      renderWithProvider(<PopularTokenRow token={token} />);

      // Dash is rendered; with default percentage we get "— • +5.25%"
      expect(screen.getByText(/—/)).toBeOnTheScreen();
    });

    it('renders positive percentage change with plus sign', () => {
      const token = createMockToken({ priceChange1d: 5.25 });

      renderWithProvider(<PopularTokenRow token={token} />);

      expect(screen.getByText('+5.25%')).toBeOnTheScreen();
    });

    it('renders negative percentage change', () => {
      const token = createMockToken({ priceChange1d: -3.5 });

      renderWithProvider(<PopularTokenRow token={token} />);

      expect(screen.getByText('-3.50%')).toBeOnTheScreen();
    });

    it('renders zero percentage change with plus sign', () => {
      const token = createMockToken({ priceChange1d: 0 });

      renderWithProvider(<PopularTokenRow token={token} />);

      expect(screen.getByText('+0.00%')).toBeOnTheScreen();
    });

    it('does not render percentage when undefined', () => {
      const token = createMockToken({ priceChange1d: undefined });

      renderWithProvider(<PopularTokenRow token={token} />);

      // No percentage should be shown
      expect(screen.queryByText(/[+-]?\d+\.\d+%/)).toBeNull();
      // Price only, no trailing bullet
      expect(screen.getByText('$100.50')).toBeOnTheScreen();
    });

    it('does not render trailing bullet when percentage change is undefined', () => {
      const token = createMockToken({
        price: 99.99,
        priceChange1d: undefined,
      });

      renderWithProvider(<PopularTokenRow token={token} />);

      // Price without trailing bullet (no "•" after it)
      expect(screen.getByText('$99.99')).toBeOnTheScreen();
      expect(screen.queryByText(/\$\d+\.\d+\s+•\s*$/)).toBeNull();
    });

    it('formats the price and change in the app language with a plain $', () => {
      const originalLocale = I18n.locale;
      I18n.locale = 'es';
      const token = createMockToken({ price: 1234.56, priceChange1d: 5.25 });

      renderWithProvider(<PopularTokenRow token={token} />);

      I18n.locale = originalLocale;
      expect(screen.getByText(/^1234,56\s\$/)).toBeOnTheScreen();
      expect(screen.getByText(/^\+5,25\s%$/)).toBeOnTheScreen();
    });

    it('reformats the price and change when the app language changes', () => {
      const originalLocale = I18n.locale;
      const token = createMockToken({ price: 1234.56, priceChange1d: 5.25 });
      const { rerender } = renderWithProvider(
        <PopularTokenRow token={token} />,
      );
      expect(screen.getByText(/^\$1,234\.56/)).toBeOnTheScreen();

      try {
        I18n.locale = 'es';
        rerender(<PopularTokenRow token={token} />);

        expect(screen.getByText(/^1234,56\s\$/)).toBeOnTheScreen();
        expect(screen.getByText(/^\+5,25\s%$/)).toBeOnTheScreen();
      } finally {
        I18n.locale = originalLocale;
      }
    });

    it('renders Buy button', () => {
      const token = createMockToken();

      renderWithProvider(<PopularTokenRow token={token} />);

      expect(screen.getByText('Buy')).toBeOnTheScreen();
    });
  });

  describe('navigation', () => {
    it('navigates to Asset screen on row press with EVM ERC20 token', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0xabcdef1234567890abcdef1234567890abcdef12',
        name: 'USD Coin',
        symbol: 'USDC',
      });

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('USD Coin'));

      expect(mockNavigate).toHaveBeenCalledWith('Asset', {
        chainId: '0x1',
        address: '0xabcdef1234567890abcdef1234567890abcdef12',
        symbol: 'USDC',
        isNative: false,
        source: TokenDetailsSource.MobileTokenList,
      });
    });

    it('navigates with zero address for native EVM tokens', () => {
      const token = createMockToken({
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
      });

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('Test Token').parent?.parent as never);

      expect(mockNavigate).toHaveBeenCalledWith('Asset', {
        chainId: '0x1',
        address: '0x0000000000000000000000000000000000000000',
        symbol: 'ETH',
        isNative: true,
        source: TokenDetailsSource.MobileTokenList,
      });
    });

    it('navigates with CAIP format for non-EVM chains', () => {
      const token = createMockToken({
        assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
        symbol: 'SOL',
      });

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('Test Token').parent?.parent as never);

      expect(mockNavigate).toHaveBeenCalledWith('Asset', {
        chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        address: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
        symbol: 'SOL',
        isNative: true,
        source: TokenDetailsSource.MobileTokenList,
      });
    });

    it('passes source as MobileTokenList for analytics tracking', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0xabcdef1234567890abcdef1234567890abcdef12',
        symbol: 'USDC',
      });

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('Test Token'));

      expect(mockNavigate).toHaveBeenCalledWith(
        'Asset',
        expect.objectContaining({
          source: TokenDetailsSource.MobileTokenList,
        }),
      );
    });

    it('does not navigate for invalid CAIP-19 format', () => {
      const token = createMockToken({
        assetId: 'invalid-asset-id',
        symbol: 'INVALID',
      });

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('Test Token'));

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('buy button', () => {
    it('calls goToBuy with assetId when Buy button is pressed', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x1234567890abcdef1234567890abcdef12345678',
      });

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('Buy'));

      expect(mockGoToBuy).toHaveBeenCalledWith(
        {
          assetId: 'eip155:1/erc20:0x1234567890abcdef1234567890abcdef12345678',
        },
        { buyFlowOrigin: 'homeTokenList' },
      );
    });

    it('fires Ramps Button Clicked analytics event when Buy is pressed', () => {
      const token = createMockToken();

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('Buy'));

      expect(mockTrackBuyButtonClicked).toHaveBeenCalledTimes(1);
    });

    it('passes the token symbol to the analytics event when Buy is pressed', () => {
      const token = createMockToken({ symbol: 'USDC' });

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('Buy'));

      expect(mockTrackBuyButtonClicked).toHaveBeenCalledWith('USDC');
    });
  });

  describe('edge cases', () => {
    it('handles BNB chain correctly (chainId 56 -> 0x38)', () => {
      const token = createMockToken({
        assetId: 'eip155:56/slip44:714',
        symbol: 'BNB',
      });

      renderWithProvider(<PopularTokenRow token={token} />);

      fireEvent.press(screen.getByText('Test Token').parent?.parent as never);

      expect(mockNavigate).toHaveBeenCalledWith('Asset', {
        chainId: '0x38',
        address: '0x0000000000000000000000000000000000000000',
        symbol: 'BNB',
        isNative: true,
        source: TokenDetailsSource.MobileTokenList,
      });
    });

    it('handles Infinity price change gracefully', () => {
      const token = createMockToken({ priceChange1d: Infinity });

      renderWithProvider(<PopularTokenRow token={token} />);

      // Should not render percentage for Infinity; price only, no trailing bullet
      expect(screen.queryByText('Infinity%')).toBeNull();
      expect(screen.getByText('$100.50')).toBeOnTheScreen();
    });

    it('handles NaN price change gracefully', () => {
      const token = createMockToken({ priceChange1d: NaN });

      renderWithProvider(<PopularTokenRow token={token} />);

      // Should not render percentage for NaN; price only, no trailing bullet
      expect(screen.queryByText('NaN%')).toBeNull();
      expect(screen.getByText('$100.50')).toBeOnTheScreen();
    });
  });
});
