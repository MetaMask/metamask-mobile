import React from 'react';
import { render, act } from '@testing-library/react-native';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import MoneyTabPressTracker from './MoneyTabPressTracker';
import { selectMoneyEntryContext } from '../../selectors/entry';
import Routes from '../../../../../constants/navigation/Routes';

jest.mock('../../../../../core/AppConstants', () => ({
  __esModule: true,
  default: {
    URLS: {
      MONEY_LANDING: 'https://mock.money.landing',
      MUSD_PRICE: 'https://mock.musd.price',
    },
    CARD: {
      CARD_FEES_URL: 'https://mock.card.fees',
    },
  },
}));

jest.mock('../../../../../constants/urls', () => ({
  METAMASK_SUPPORT_URL: 'https://mock.support',
}));

const mockTrackButtonClicked = jest.fn();
const mockUseSelector = jest.fn();
const mockGetCurrentRoute = jest.fn(() => ({ name: 'Wallet' }));

jest.mock('../../../../../core/NavigationService/NavigationService', () => ({
  __esModule: true,
  default: {
    navigation: {
      getCurrentRoute: () => mockGetCurrentRoute(),
    },
  },
}));

jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => mockUseSelector(selector),
}));

jest.mock('../../selectors/entry', () => ({
  selectMoneyEntryContext: jest.fn(),
}));

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

jest.mock('../../navigation/moneyHomeNavigationTrace', () => ({
  startMoneyHomeNavigationTrace: jest.fn(),
}));

const { startMoneyHomeNavigationTrace: mockStartMoneyHomeNavigationTrace } =
  jest.requireMock('../../navigation/moneyHomeNavigationTrace');

describe('MoneyTabPressTracker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetCurrentRoute.mockReturnValue({ name: 'Wallet' });
    (useMoneyAnalytics as jest.Mock).mockReturnValue({
      trackButtonClicked: mockTrackButtonClicked,
    });
    mockUseSelector.mockImplementation((selector: unknown) => {
      if (selector === selectMoneyEntryContext) {
        return {
          accessBlockReason: undefined,
          isSplashRedirectNeeded: false,
        };
      }
      return undefined;
    });
  });

  it('calls onRegister with a function on mount', () => {
    const onRegister = jest.fn();

    render(<MoneyTabPressTracker onRegister={onRegister} />);

    expect(onRegister).toHaveBeenCalledWith(expect.any(Function));
  });

  it('calls onRegister with null on unmount', () => {
    const onRegister = jest.fn();
    const { unmount } = render(
      <MoneyTabPressTracker onRegister={onRegister} />,
    );

    unmount();

    expect(onRegister).toHaveBeenCalledWith(null);
  });

  it('initialises useMoneyAnalytics with MONEY_HOME_TAB component_name', () => {
    const onRegister = jest.fn();
    render(<MoneyTabPressTracker onRegister={onRegister} />);

    expect(useMoneyAnalytics).toHaveBeenCalledWith({
      component_name: COMPONENT_NAMES.MONEY_HOME_TAB,
    });
  });

  describe('when the splash has been seen', () => {
    it('registered function calls trackButtonClicked with GO_TO_MONEY_HOME intent and MONEY_HOME redirect', () => {
      const onRegister = jest.fn();
      render(<MoneyTabPressTracker onRegister={onRegister} />);

      const registeredFn = onRegister.mock.calls[0][0] as () => void;
      act(() => {
        registeredFn();
      });

      expect(mockTrackButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_HOME,
        label_key: 'bottom_nav.money',
        redirect_target: SCREEN_NAMES.MONEY_HOME,
      });
      expect(mockStartMoneyHomeNavigationTrace).toHaveBeenCalledWith('tab');
    });

    it('does not start the trace when Money Home is already focused', () => {
      mockGetCurrentRoute.mockReturnValue({ name: Routes.MONEY.HOME });
      const onRegister = jest.fn();
      render(<MoneyTabPressTracker onRegister={onRegister} />);

      const registeredFn = onRegister.mock.calls[0][0] as () => void;
      act(() => {
        registeredFn();
      });

      expect(mockStartMoneyHomeNavigationTrace).not.toHaveBeenCalled();
    });
  });

  describe('when the splash has not been seen', () => {
    beforeEach(() => {
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectMoneyEntryContext) {
          return {
            accessBlockReason: undefined,
            isSplashRedirectNeeded: true,
          };
        }
        return undefined;
      });
    });

    it('registered function calls trackButtonClicked with GO_TO_MONEY_SPLASH intent and MONEY_SPLASH redirect', () => {
      const onRegister = jest.fn();
      render(<MoneyTabPressTracker onRegister={onRegister} />);

      const registeredFn = onRegister.mock.calls[0][0] as () => void;
      act(() => {
        registeredFn();
      });

      expect(mockTrackButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_SPLASH,
        label_key: 'bottom_nav.money',
        redirect_target: SCREEN_NAMES.MONEY_SPLASH,
      });
      expect(mockStartMoneyHomeNavigationTrace).not.toHaveBeenCalled();
    });
  });
});
