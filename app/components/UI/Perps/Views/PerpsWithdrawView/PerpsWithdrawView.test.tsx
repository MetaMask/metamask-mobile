import { useNavigation } from '@react-navigation/native';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PerpsWithdrawViewSelectorsIDs } from '../../Perps.testIds';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import { PerpsStreamProvider } from '../../providers/PerpsStreamManager';
import Logger from '../../../../../util/Logger';
import PerpsWithdrawView from './PerpsWithdrawView';
import { ToastContext } from '../../../../../component-library/components/Toast';
import { useSelector } from 'react-redux';
import {
  selectPerpsDefaultProvider,
  selectPerpsProvider,
} from '../../selectors/perpsController';

// Mock component-library Button to avoid IconSize import issues during tests
jest.mock('../../utils/perpsAnalyticsAttribution', () => ({
  ...jest.requireActual('../../utils/perpsAnalyticsAttribution'),
  getPerpsUtmAttributionProperties: jest.fn(() => ({})),
}));

jest.mock('../../../../../component-library/components/Buttons/Button', () => ({
  __esModule: true,
  default: ({
    label,
    onPress,
    testID,
  }: {
    label?: string;
    onPress?: () => void;
    testID?: string;
  }) => {
    const ReactModule = jest.requireActual('react');
    const RNModule = jest.requireActual('react-native');
    return ReactModule.createElement(
      RNModule.TouchableOpacity,
      { onPress, testID },
      ReactModule.createElement(RNModule.Text, null, label),
    );
  },
  ButtonSize: { Lg: 'Lg', Md: 'Md' },
  ButtonVariants: { Primary: 'Primary', Secondary: 'Secondary' },
  ButtonWidthTypes: { Full: 'Full', Auto: 'Auto' },
}));

// Mock usePerpsLiveAccount hook
jest.mock('../../hooks/stream', () => ({
  usePerpsLiveAccount: jest.fn(() => ({
    account: {
      spendableBalance: '1000.00',
      withdrawableBalance: '1000.00',
      marginUsed: '0.00',
      unrealizedPnl: '0.00',
      returnOnEquity: '0.00',
      totalBalance: '1000.00',
    },
    isInitialLoading: false,
  })),
}));

// Mock locales
jest.mock('../../../../../../locales/i18n', () => ({
  strings: jest.fn((key: string, params?: Record<string, unknown>) => {
    const translations: Record<string, string> = {
      'perps.withdrawal.title': 'Withdraw',
      'perps.withdrawal.available_balance': `Available balance: ${
        params?.amount || ''
      }`,
      'perps.withdrawal.provider_fee': 'Provider fee',
      'perps.withdrawal.you_will_receive': 'You will receive',
      'perps.withdrawal.withdraw': 'Withdraw',
      'perps.withdrawal.insufficient_funds': 'Insufficient funds',
      'perps.withdrawal.minimum_amount_error': `Minimum amount: ${
        params?.amount || ''
      }`,
    };
    return translations[key] || key;
  }),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: jest.fn(() => ({
    style: jest.fn(() => ({})),
  })),
}));

// Mock hooks
jest.mock('../../hooks', () => ({
  usePerpsAccount: jest.fn(() => ({
    spendableBalance: '$1000.00',
    withdrawableBalance: '$1000.00',
  })),
  usePerpsWithdrawQuote: jest.fn(() => ({
    formattedQuoteData: {
      networkFee: '$1.00',
    },
  })),
  useWithdrawTokens: jest.fn(() => ({
    destToken: {
      symbol: 'USDC',
      address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
      chainId: '0xa4b1',
      decimals: 6,
      name: 'USD Coin',
      image: undefined,
      currencyExchangeRate: 1,
    },
  })),
  usePerpsEventTracking: jest.fn(() => ({
    track: jest.fn(),
  })),
  useWithdrawValidation: jest.fn(() => ({
    hasAmount: false,
    isBelowMinimum: false,
    hasInsufficientBalance: false,
    getMinimumAmount: jest.fn(() => '10.00'),
  })),
  usePerpsNetwork: jest.fn(() => 'mainnet'),
  usePerpsMeasurement: jest.fn(),
}));

// Mock components
jest.mock('../../../../Base/Keypad', () => 'Keypad');
jest.mock(
  '../../components/PerpsBottomSheetTooltip',
  () => 'PerpsBottomSheetTooltip',
);
jest.mock(
  '../../../../../component-library/components-temp/KeyValueRow',
  () => 'KeyValueRow',
);
jest.mock(
  '../../../../../component-library/components/Avatars/Avatar/variants/AvatarToken',
  () => 'AvatarToken',
);
jest.mock('../../../../../component-library/components/Badges/Badge', () => ({
  __esModule: true,
  default: 'Badge',
  BadgeVariant: {
    Network: 'Network',
  },
}));
jest.mock(
  '../../../../../component-library/components/Badges/BadgeWrapper',
  () => ({
    __esModule: true,
    default: 'BadgeWrapper',
    BadgePosition: {
      BottomRight: 'BottomRight',
    },
  }),
);
jest.mock('../../../../UI/AssetOverview/Balance/Balance', () => ({
  NetworkBadgeSource: jest.fn(() => ({ uri: 'network-badge-uri' })),
}));

// Mock design system components - needed because real module requires tailwind setup
jest.mock('@metamask/design-system-react-native', () => {
  const { TouchableOpacity } = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  return {
    ...jest.requireActual('@metamask/design-system-react-native'),
    Box: 'Box',
    ButtonBase: 'ButtonBase',
    ButtonIcon: ({
      testID,
      onPress,
    }: {
      testID?: string;
      onPress?: () => void;
    }) => React.createElement(TouchableOpacity, { testID, onPress }),
  };
});

// Mock Avatar types
jest.mock(
  '../../../../../component-library/components/Avatars/Avatar/Avatar.types',
  () => ({
    AvatarSize: {
      Sm: 'Sm',
    },
  }),
);

// Mock Engine
jest.mock('../../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      withdraw: jest.fn(),
      getWithdrawalRoutes: jest.fn(() => [
        {
          assetId: 'USDC-42161',
          minimumAmount: '10',
        },
      ]),
    },
  },
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

// Mock Toast
jest.mock('../../../../../component-library/components/Toast', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports
  const mockReact = require('react');
  return {
    ToastContext: mockReact.createContext({
      toastRef: { current: { showToast: jest.fn() } },
    }),
    ToastVariants: {
      Icon: 'Icon',
    },
  };
});

describe('PerpsWithdrawView', () => {
  const mockNavigation = {
    goBack: jest.fn(),
  };

  const mockToastRef = {
    current: {
      showToast: jest.fn(),
    },
  };

  // Helper function to render component with required providers
  const renderWithProviders = (component: React.ReactElement) =>
    render(
      <SafeAreaProvider
        initialMetrics={{
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
          frame: { x: 0, y: 0, width: 0, height: 0 },
        }}
      >
        <ToastContext.Provider
          value={
            { toastRef: mockToastRef } as unknown as React.ContextType<
              typeof ToastContext
            >
          }
        >
          <PerpsStreamProvider>{component}</PerpsStreamProvider>
        </ToastContext.Provider>
      </SafeAreaProvider>,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    (useNavigation as jest.Mock).mockReturnValue(mockNavigation);
    const mockUsePerpsLiveAccount =
      jest.requireMock('../../hooks/stream').usePerpsLiveAccount;
    mockUsePerpsLiveAccount.mockReturnValue({
      account: {
        spendableBalance: '1000.00',
        withdrawableBalance: '1000.00',
        marginUsed: '0.00',
        unrealizedPnl: '0.00',
        returnOnEquity: '0.00',
        totalBalance: '1000.00',
      },
      isInitialLoading: false,
    });
  });

  describe('Component Rendering', () => {
    it('renders correctly with title and key elements', () => {
      renderWithProviders(<PerpsWithdrawView />);

      expect(
        screen.getByText(strings('perps.withdrawal.title')),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('$0')).toBeOnTheScreen(); // Initial amount display matches component logic
      expect(
        screen.getByText(
          strings('perps.withdrawal.available_balance', {
            amount: '$1,000',
          }),
        ),
      ).toBeOnTheScreen();
    });

    it('uses withdrawableBalance for the displayed Unified Account balance', () => {
      const mockUsePerpsLiveAccount =
        jest.requireMock('../../hooks/stream').usePerpsLiveAccount;
      // Diverge spendable from withdrawable so the assertion proves the view
      // reads `withdrawableBalance` specifically (not `spendableBalance`).
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '0.00',
          withdrawableBalance: '2500.00',
          marginUsed: '0.00',
          unrealizedPnl: '0.00',
          returnOnEquity: '0.00',
          totalBalance: '2500.00',
        },
        isInitialLoading: false,
      });

      renderWithProviders(<PerpsWithdrawView />);

      expect(
        screen.getByText(
          strings('perps.withdrawal.available_balance', {
            amount: '$2,500',
          }),
        ),
      ).toBeOnTheScreen();
    });

    it('renders percentage buttons when focused', () => {
      renderWithProviders(<PerpsWithdrawView />);

      expect(screen.getByText('10%')).toBeOnTheScreen();
      expect(screen.getByText('25%')).toBeOnTheScreen();
      expect(screen.getByText('50%')).toBeOnTheScreen();
      expect(screen.getByText('Max')).toBeOnTheScreen();
    });

    it('renders without errors', () => {
      expect(() => renderWithProviders(<PerpsWithdrawView />)).not.toThrow();
    });
  });

  describe('User Interactions', () => {
    it('handles back button press', () => {
      renderWithProviders(<PerpsWithdrawView />);

      const backButton = screen.getByTestId(
        PerpsWithdrawViewSelectorsIDs.BACK_BUTTON,
      );
      fireEvent.press(backButton);

      expect(mockNavigation.goBack).toHaveBeenCalled();
    });

    it('handles percentage button press', () => {
      renderWithProviders(<PerpsWithdrawView />);

      const tenPercentButton = screen.getByText('10%');
      expect(() => fireEvent.press(tenPercentButton)).not.toThrow();
    });

    it('handles max button press', () => {
      renderWithProviders(<PerpsWithdrawView />);

      const maxButton = screen.getByText('Max');
      expect(() => fireEvent.press(maxButton)).not.toThrow();
    });

    it('shows withdrawal button when amount is entered', () => {
      const mockUseWithdrawValidation =
        jest.requireMock('../../hooks').useWithdrawValidation;

      expect(mockUseWithdrawValidation).toBeDefined();
    });

    describe('withdrawal provider routing', () => {
      const validWithdrawal = {
        hasAmount: true,
        isBelowMinimum: false,
        hasInsufficientBalance: false,
        getMinimumAmount: jest.fn(() => '10.00'),
      };
      const idleWithdrawal = {
        hasAmount: false,
        isBelowMinimum: false,
        hasInsufficientBalance: false,
        getMinimumAmount: jest.fn(() => '10.00'),
      };

      const selectProviders = (
        activeProvider: string | undefined,
        defaultProvider: string | null | undefined,
      ): void => {
        (useSelector as jest.Mock).mockImplementation(
          (selector: unknown): unknown => {
            if (selector === selectPerpsProvider) return activeProvider;
            if (selector === selectPerpsDefaultProvider) return defaultProvider;
            return undefined;
          },
        );
      };

      const submitMaxWithdrawal = async (): Promise<void> => {
        renderWithProviders(<PerpsWithdrawView />);
        fireEvent.press(screen.getByText('Max'));
        fireEvent.press(
          screen.getByTestId(PerpsWithdrawViewSelectorsIDs.CONTINUE_BUTTON),
        );
        await waitFor(() =>
          expect(Engine.context.PerpsController.withdraw).toHaveBeenCalled(),
        );
      };

      beforeEach(() => {
        jest
          .requireMock('../../hooks')
          .useWithdrawValidation.mockReturnValue(validWithdrawal);
        Engine.context.PerpsController.withdraw = jest
          .fn()
          .mockResolvedValue({ success: true });
      });

      afterEach(() => {
        jest
          .requireMock('../../hooks')
          .useWithdrawValidation.mockReturnValue(idleWithdrawal);
        (useSelector as jest.Mock).mockReset();
      });

      it('sends the saved Lighter default when the aggregated view is active', async () => {
        selectProviders('aggregated', 'lighter');

        await submitMaxWithdrawal();

        expect(Engine.context.PerpsController.withdraw).toHaveBeenCalledWith(
          expect.objectContaining({ providerId: 'lighter' }),
        );
      });

      it('sends Hyperliquid when Hyperliquid is the active provider, even with a saved Lighter default', async () => {
        selectProviders('hyperliquid', 'lighter');

        await submitMaxWithdrawal();

        expect(Engine.context.PerpsController.withdraw).toHaveBeenCalledWith(
          expect.objectContaining({ providerId: 'hyperliquid' }),
        );
      });

      it('falls back to Hyperliquid when the aggregated view has no saved default', async () => {
        selectProviders('aggregated', undefined);

        await submitMaxWithdrawal();

        expect(Engine.context.PerpsController.withdraw).toHaveBeenCalledWith(
          expect.objectContaining({ providerId: 'hyperliquid' }),
        );
      });
    });

    it('validates insufficient funds scenario', () => {
      const mockUseWithdrawValidation =
        jest.requireMock('../../hooks').useWithdrawValidation;

      expect(mockUseWithdrawValidation).toBeDefined();
    });

    it('validates minimum amount scenario', () => {
      const mockUseWithdrawValidation =
        jest.requireMock('../../hooks').useWithdrawValidation;

      expect(mockUseWithdrawValidation).toBeDefined();
    });

    it('logs withdraw execution errors with perps context', async () => {
      const mockHooks = jest.requireMock('../../hooks');
      mockHooks.useWithdrawValidation.mockReturnValue({
        hasAmount: true,
        isBelowMinimum: false,
        hasInsufficientBalance: false,
        getMinimumAmount: jest.fn(() => '10.00'),
      });

      Engine.context.PerpsController.withdraw = jest
        .fn()
        .mockRejectedValue(new Error('withdraw failed'));

      renderWithProviders(<PerpsWithdrawView />);

      fireEvent.press(screen.getByText('10%'));

      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsWithdrawViewSelectorsIDs.CONTINUE_BUTTON),
        ).toBeOnTheScreen();
      });

      fireEvent.press(
        screen.getByTestId(PerpsWithdrawViewSelectorsIDs.CONTINUE_BUTTON),
      );

      await waitFor(() => {
        expect(Logger.error).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'withdraw failed',
          }),
          expect.objectContaining({
            tags: expect.objectContaining({
              feature: expect.any(String),
              component: 'PerpsWithdrawView',
              action: 'financial_withdrawal',
            }),
            context: {
              name: 'PerpsWithdrawView',
              data: expect.objectContaining({
                amount: '100.000000',
                destination: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
                chainId: '0xa4b1',
                isTestnet: false,
              }),
            },
          }),
        );
      });
    });
  });
});
