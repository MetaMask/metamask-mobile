import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import renderWithProvider from '../../../util/test/renderWithProvider';
import CashTokensFullView from './CashTokensFullView';
import { selectMoneyHubEnabledFlag } from '../../UI/Money/selectors/featureFlags';
import { CashTokensFullViewTestIds } from './CashTokensFullView.testIds';
import { CashTokensFullViewSkeletonTestIds } from './CashTokensFullViewSkeleton';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { SCREEN_TRANSITION_FALLBACK_MS } from '../../hooks/useScreenTransitionComplete';

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockIsFocused = jest.fn(() => true);

type TransitionListener = (event: { data?: { closing?: boolean } }) => void;

const mockTransitionListeners = new Set<TransitionListener>();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
    navigate: mockNavigate,
    isFocused: () => mockIsFocused(),
    addListener: (event: string, listener: TransitionListener) => {
      if (event === 'transitionEnd') {
        mockTransitionListeners.add(listener);
      }
      return () => {
        mockTransitionListeners.delete(listener);
      };
    },
  }),
}));

const completeScreenTransition = () => {
  act(() => {
    mockTransitionListeners.forEach((listener) => {
      listener({ data: { closing: false } });
    });
  });
};

const mockUseMusdBalance = jest.fn(() => ({
  hasMusdBalanceOnAnyChain: false,
  tokenBalanceByChain: {},
}));
jest.mock('../../UI/Earn/hooks/useMusdBalance', () => ({
  useMusdBalance: () => mockUseMusdBalance(),
}));

jest.mock('../../../core/NavigationService', () => ({
  __esModule: true,
  default: { navigation: { navigate: jest.fn() } },
}));
jest.mock('../../UI/Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: () => ({ goToBuy: jest.fn() }),
}));
jest.mock('../../UI/Bridge/hooks/useSwapBridgeNavigation', () => ({
  useSwapBridgeNavigation: () => ({ goToSwaps: jest.fn() }),
  SwapBridgeNavigationLocation: { MainView: 'MainView' },
}));
jest.mock('../../../core/Engine', () => ({
  context: {},
}));
jest.mock('../../Views/confirmations/hooks/useNetworkName', () => ({
  useNetworkName: () => 'Ethereum Mainnet',
}));
jest.mock('../../UI/Money/selectors/featureFlags', () => ({
  selectMoneyHubEnabledFlag: jest.fn(() => false),
}));
jest.mock('../../UI/Money/components/MoneyMusdEmptyBalanceRow', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ onPress }: { onPress?: () => void }) => (
      <Pressable testID="money-musd-empty-balance-row" onPress={onPress}>
        <Text>MetaMask USD empty</Text>
      </Pressable>
    ),
  };
});
jest.mock('./useCashTokensRefresh', () => ({
  useCashTokensRefresh: () => ({ refreshing: false, onRefresh: jest.fn() }),
}));
jest.mock('../../UI/Tokens', () => {
  const { createElement } = jest.requireActual('react');
  const { View, Text } = jest.requireActual('react-native');
  const MockTokens = ({
    isFullView,
    showOnlyMusd,
    listHeaderComponent,
  }: {
    isFullView?: boolean;
    showOnlyMusd?: boolean;
    listHeaderComponent?: React.ReactElement;
  }) =>
    createElement(
      View,
      { testID: 'tokens-cash-view' },
      createElement(
        Text,
        { testID: 'tokens-props' },
        `isFullView=${isFullView} showOnlyMusd=${showOnlyMusd}`,
      ),
      listHeaderComponent,
    );
  return { __esModule: true, default: MockTokens };
});

describe('CashTokensFullView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    mockTransitionListeners.clear();
    mockIsFocused.mockReturnValue(true);
    mockUseMusdBalance.mockReturnValue({
      hasMusdBalanceOnAnyChain: false,
      tokenBalanceByChain: {},
    });
  });

  it('renders mUSD title', () => {
    renderWithProvider(<CashTokensFullView />);
    expect(screen.getByText('Money')).toBeOnTheScreen();
  });

  it('renders the empty mUSD balance row when user has no mUSD', () => {
    mockUseMusdBalance.mockReturnValue({
      hasMusdBalanceOnAnyChain: false,
      tokenBalanceByChain: {},
    });
    renderWithProvider(<CashTokensFullView />);
    expect(
      screen.getByTestId('money-musd-empty-balance-row'),
    ).toBeOnTheScreen();
  });

  it('keeps the token list behind the skeleton until the push transition ends', () => {
    mockUseMusdBalance.mockReturnValue({
      hasMusdBalanceOnAnyChain: true,
      tokenBalanceByChain: { '0x1': '1000' },
    });

    renderWithProvider(<CashTokensFullView />);

    expect(
      screen.getByTestId(CashTokensFullViewSkeletonTestIds.CONTAINER),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('tokens-cash-view')).toBeNull();

    completeScreenTransition();

    expect(screen.getByTestId('tokens-cash-view')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(CashTokensFullViewSkeletonTestIds.CONTAINER),
    ).toBeNull();
  });

  it('drops the token list and screen-viewed event when leaving before the transition ends', () => {
    jest.mocked(selectMoneyHubEnabledFlag).mockReturnValue(true);
    mockUseMusdBalance.mockReturnValue({
      hasMusdBalanceOnAnyChain: true,
      tokenBalanceByChain: { '0x1': '1000' },
    });
    const { createEventBuilder } = useAnalytics();

    const { unmount } = renderWithProvider(<CashTokensFullView />);
    const pendingListeners = [...mockTransitionListeners];

    expect(
      screen.getByTestId(CashTokensFullViewSkeletonTestIds.CONTAINER),
    ).toBeOnTheScreen();

    unmount();
    act(() => {
      pendingListeners.forEach((listener) => {
        listener({ data: { closing: false } });
      });
    });

    expect(createEventBuilder).not.toHaveBeenCalledWith(
      MetaMetricsEvents.MONEY_HUB_SCREEN_VIEWED,
    );
  });

  it('keeps the token list hidden when the transition fallback fires after blur', () => {
    jest.useFakeTimers();
    mockIsFocused.mockReturnValue(false);
    mockUseMusdBalance.mockReturnValue({
      hasMusdBalanceOnAnyChain: true,
      tokenBalanceByChain: { '0x1': '1000' },
    });

    try {
      renderWithProvider(<CashTokensFullView />);

      act(() => {
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
      });

      expect(
        screen.getByTestId(CashTokensFullViewSkeletonTestIds.CONTAINER),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId('tokens-cash-view')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('renders Tokens with isFullView and showOnlyMusd when user has mUSD', () => {
    mockUseMusdBalance.mockReturnValue({
      hasMusdBalanceOnAnyChain: true,
      tokenBalanceByChain: { '0x1': '1000' },
    });
    renderWithProvider(<CashTokensFullView />);
    completeScreenTransition();
    expect(screen.getByTestId('tokens-cash-view')).toBeOnTheScreen();
    expect(
      screen.getByText('isFullView=true showOnlyMusd=true'),
    ).toBeOnTheScreen();
  });

  it('navigates back when back button is pressed', () => {
    renderWithProvider(<CashTokensFullView />);
    fireEvent.press(screen.getByTestId('cash-tokens-full-view-back-button'));
    expect(mockGoBack).toHaveBeenCalled();
  });

  describe('Money Hub enabled', () => {
    beforeEach(() => {
      (selectMoneyHubEnabledFlag as unknown as jest.Mock).mockReturnValue(true);
      mockUseMusdBalance.mockReturnValue({
        hasMusdBalanceOnAnyChain: false,
        tokenBalanceByChain: {},
      });
    });

    it('renders the empty Money Hub layout (heading, mUSD row)', () => {
      renderWithProvider(<CashTokensFullView />);
      expect(
        screen.getByTestId(CashTokensFullViewTestIds.HEADING),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId('money-musd-empty-balance-row'),
      ).toBeOnTheScreen();
    });

    it('renders the empty mUSD row before the push transition ends', () => {
      renderWithProvider(<CashTokensFullView />);

      expect(
        screen.getByTestId('money-musd-empty-balance-row'),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId('tokens-cash-view')).toBeNull();
    });

    it('tracks screen viewed after the push transition ends for users without mUSD', () => {
      const { createEventBuilder } = useAnalytics();

      renderWithProvider(<CashTokensFullView />);
      completeScreenTransition();

      expect(createEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.MONEY_HUB_SCREEN_VIEWED,
      );
    });

    it('renders Your balance heading when user has mUSD', () => {
      mockUseMusdBalance.mockReturnValue({
        hasMusdBalanceOnAnyChain: true,
        tokenBalanceByChain: { '0x1': '1000' },
      });
      renderWithProvider(<CashTokensFullView />);
      expect(
        screen.getByTestId(CashTokensFullViewTestIds.HEADING),
      ).toBeOnTheScreen();
    });

    it('navigates to the mUSD asset details when the empty balance row is pressed', () => {
      renderWithProvider(<CashTokensFullView />);
      fireEvent.press(screen.getByTestId('money-musd-empty-balance-row'));
      expect(mockNavigate).toHaveBeenCalledWith(
        'Asset',
        expect.objectContaining({ symbol: 'mUSD' }),
      );
    });

    it('renders the Swap/Buy footer', () => {
      renderWithProvider(<CashTokensFullView />);
      expect(
        screen.getByTestId(CashTokensFullViewTestIds.SWAP_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CashTokensFullViewTestIds.BUY_BUTTON),
      ).toBeOnTheScreen();
      expect(() => {
        fireEvent.press(
          screen.getByTestId(CashTokensFullViewTestIds.SWAP_BUTTON),
        );
        fireEvent.press(
          screen.getByTestId(CashTokensFullViewTestIds.BUY_BUTTON),
        );
      }).not.toThrow();
    });
  });
});
