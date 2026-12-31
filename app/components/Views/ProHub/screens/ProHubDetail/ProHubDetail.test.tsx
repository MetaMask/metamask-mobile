import React from 'react';
import { Provider } from 'react-redux';
import { AccessibilityInfo, Linking, StyleSheet } from 'react-native';
import { IconName } from '@metamask/design-system-react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import type { Subscription } from '@metamask/subscription-controller';
import BigNumber from 'bignumber.js';
import {
  MembershipValue,
  MoneyEarnings,
  CardEarnings,
  SwapsEarnings,
  PredictEarnings,
  PerpsEarnings,
  PrioritySupport,
  TransactionProtection,
} from '.';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';
import Logger from '../../../../../util/Logger';
import { METAMASK_EXTENSION_DOWNLOAD_URL } from '../../ProHub.constants';
import configureStore from '../../../../../util/test/configureStore';
import type { ProHubEarnings } from '../../hooks/useProHubEarnings';
import {
  MoneyAccountPlusBenefitsStatus,
  type MoneyAccountPlusBenefits,
} from '../../hooks/useMoneyAccountPlusBenefits';

// ─── Navigation ───────────────────────────────────────────────────────────────

let mockGoBack: jest.Mock;
let mockNavigate: jest.Mock;
const mockDispatch = jest.fn();
const mockSetOptions = jest.fn();
const mockIsFocused = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: mockNavigate,
      dispatch: mockDispatch,
      getState: () => ({
        index: 1,
        routes: [
          {
            key: 'main',
            name: 'HomeNav',
            state: {
              index: 1,
              routes: [
                { key: 'home', name: 'Home' },
                { key: 'menu', name: 'SettingsView' },
              ],
            },
          },
          { key: 'hub', name: 'ProHub' },
        ],
      }),
      setOptions: mockSetOptions,
      isFocused: mockIsFocused,
    }),
  };
});

// ─── Data and entry hooks ─────────────────────────────────────────────────────

let mockEarnings: ProHubEarnings;
let mockSubscription: Partial<Subscription> | undefined;
let mockBenefits: Partial<MoneyAccountPlusBenefits>;

jest.mock('../../hooks/useProHubEarnings', () => ({
  useProHubEarnings: () => mockEarnings,
}));

jest.mock('../../hooks/useMoneyAccountPlusBenefits', () => ({
  ...jest.requireActual('../../hooks/useMoneyAccountPlusBenefits'),
  useMoneyAccountPlusBenefits: () => mockBenefits,
}));

jest.mock('../../hooks/useMembershipBannerModel', () => ({
  useMembershipBannerModel: () => ({
    model: undefined,
    subscription: mockSubscription,
  }),
}));

const mockGoToSwaps = jest.fn();
jest.mock('../../../../UI/Bridge/hooks/useSwapBridgeNavigation', () => ({
  ...jest.requireActual('../../../../UI/Bridge/hooks/useSwapBridgeNavigation'),
  useSwapBridgeNavigation: () => ({ goToSwaps: mockGoToSwaps }),
}));

const mockOpenPredict = jest.fn();
jest.mock('../../../../UI/PredictNext', () => ({
  PredictEventValues: { ENTRY_POINT: { HOMESCREEN_PILL: 'homescreen_pill' } },
  usePredictEntryActions: () => ({ openPredict: mockOpenPredict }),
}));

let mockRate: { ratePercentFormatted?: string; ratePercent?: number };
jest.mock('../../../../UI/Money/hooks/useMoneyPremiumVaultRate', () => ({
  __esModule: true,
  default: () => mockRate,
}));

let mockMoneyBalance: { tokenTotal?: BigNumber };
jest.mock('../../../../UI/Money/hooks/useMoneyAccountBalance', () => ({
  __esModule: true,
  default: () => mockMoneyBalance,
}));

const mockSetString = jest.fn().mockResolvedValue(undefined);
jest.mock('../../../../../core/ClipboardManager', () => ({
  __esModule: true,
  default: { setString: (value: string) => mockSetString(value) },
}));

const mockOpenSupport = jest.fn();
jest.mock('../../../../UI/SocialFeed/hooks/useOpenSocialSupport', () => ({
  useOpenSocialSupport: () => mockOpenSupport,
}));

const mockSelectPerpsEnabledFlag = jest.fn(() => true);
jest.mock('../../../../UI/Perps/selectors/featureFlags', () => ({
  ...jest.requireActual('../../../../UI/Perps/selectors/featureFlags'),
  selectPerpsEnabledFlag: () => mockSelectPerpsEnabledFlag(),
}));

// ─── Helpers ──────────────────────────────────────────────────────────────────

const renderScreen = (Screen: React.ComponentType) =>
  render(
    <Provider store={configureStore({})}>
      <Screen />
    </Provider>,
  );

const earningsScreens = [
  {
    name: 'Money earnings',
    Screen: MoneyEarnings,
    testId: ProHubDetailTestIds.MONEY_EARNINGS,
    title: 'pro_hub.details.money_earnings',
    cta: 'pro_hub.details.go_to_money',
  },
  {
    name: 'Card earnings',
    Screen: CardEarnings,
    testId: ProHubDetailTestIds.CARD_EARNINGS,
    title: 'pro_hub.details.card_earnings',
    cta: 'pro_hub.details.get_orange_card',
  },
  {
    name: 'Swaps earnings',
    Screen: SwapsEarnings,
    testId: ProHubDetailTestIds.SWAPS_EARNINGS,
    title: 'pro_hub.details.swaps_earnings',
    cta: 'pro_hub.details.go_to_swaps',
  },
  {
    name: 'Predict earnings',
    Screen: PredictEarnings,
    testId: ProHubDetailTestIds.PREDICT_EARNINGS,
    title: 'pro_hub.details.predict_earnings',
    cta: 'pro_hub.details.go_to_predict',
  },
  {
    name: 'Perps earnings',
    Screen: PerpsEarnings,
    testId: ProHubDetailTestIds.PERPS_EARNINGS,
    title: 'pro_hub.details.perps_earnings',
    cta: 'pro_hub.details.go_to_perps',
  },
  {
    name: 'Priority support',
    Screen: PrioritySupport,
    testId: ProHubDetailTestIds.PRIORITY_SUPPORT,
    title: 'pro_hub.also_included.priority_support.title',
    cta: 'pro_hub.details.contact_support',
  },
  {
    name: 'Transaction protection',
    Screen: TransactionProtection,
    testId: ProHubDetailTestIds.TRANSACTION_PROTECTION,
    title: 'pro_hub.also_included.transaction_protection.title',
    cta: 'pro_hub.details.learn_more',
  },
];

// CV cannot cover these screens yet: they are placeholder UI with mocked
// entry hooks, so focused unit tests remain the coverage layer.

describe('ProHubDetail screens', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGoBack = jest.fn();
    mockNavigate = jest.fn();
    mockIsFocused.mockReturnValue(true);
    mockEarnings = {
      money: '$192.34',
      card: '$0.00',
      swaps: '$26.42',
      perps: '$12.60',
      predict: '$8.24',
    };
    mockBenefits = {
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: [
        { id: 'swaps', used: 120, allowance: 500, kind: 'currency' },
        { id: 'perps', used: 600, allowance: 1000, kind: 'currency' },
        { id: 'predict', used: 0, allowance: 1, kind: 'count' },
      ],
      resetsOn: 'Jul 20, 2027',
      benefitsPaused: false,
      isRefreshing: false,
    };
    mockSubscription = { currentPeriodStart: '2027-01-15T10:00:00.000Z' };
    mockRate = { ratePercentFormatted: '7%', ratePercent: 7 };
    mockMoneyBalance = { tokenTotal: new BigNumber(100) };
  });

  describe.each(earningsScreens)('$name', ({ Screen, testId, title, cta }) => {
    it('shows the title, the body text, and the bottom button', () => {
      const { getAllByText, getByTestId } = renderScreen(Screen);

      expect(getByTestId(testId)).toBeOnTheScreen();
      expect(getAllByText(strings(title)).length).toBeGreaterThan(0);
      expect(
        getByTestId(ProHubDetailTestIds.OFFER_TITLE(testId)),
      ).toBeOnTheScreen();
      expect(
        getByTestId(ProHubDetailTestIds.CTA_BUTTON(testId)),
      ).toHaveTextContent(strings(cta));
    });

    it('goes back when the back button is pressed', () => {
      const { getByTestId } = renderScreen(Screen);

      fireEvent.press(getByTestId(ProHubDetailTestIds.BACK_BUTTON(testId)));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('bottom button actions', () => {
    const pressCta = (Screen: React.ComponentType, testId: string) => {
      const { getByTestId } = renderScreen(Screen);

      fireEvent.press(getByTestId(ProHubDetailTestIds.CTA_BUTTON(testId)));
    };

    it('opens the Money home from Money earnings', () => {
      pressCta(MoneyEarnings, ProHubDetailTestIds.MONEY_EARNINGS);

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        {
          screen: Routes.MONEY.ROOT,
          params: { screen: Routes.MONEY.HOME },
        },
        { pop: true },
      );
    });

    describe('leaving Pro Hub', () => {
      beforeEach(() => {
        jest.useFakeTimers();
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      // The screen closes without a slide, then the next frame opens the page.
      const runNextFrame = () => {
        act(() => {
          jest.advanceTimersByTime(20);
        });
      };

      // Each screen closes without a slide, then opens its page on the next
      // frame. The mock getter reads the current mock, because beforeEach
      // creates new mocks.
      it.each([
        {
          name: 'Card',
          Screen: CardEarnings,
          testId: ProHubDetailTestIds.CARD_EARNINGS,
          getMock: () => mockNavigate,
          args: [
            Routes.ONBOARDING.HOME_NAV,
            { screen: Routes.CARD.ROOT },
            { pop: true },
          ],
        },
        {
          name: 'Swaps',
          Screen: SwapsEarnings,
          testId: ProHubDetailTestIds.SWAPS_EARNINGS,
          getMock: () => mockGoToSwaps,
          args: [],
        },
        {
          name: 'Predict',
          Screen: PredictEarnings,
          testId: ProHubDetailTestIds.PREDICT_EARNINGS,
          getMock: () => mockOpenPredict,
          args: [
            { type: 'home', entryPoint: 'homescreen_pill' },
            { pop: true },
          ],
        },
        {
          name: 'Perps',
          Screen: PerpsEarnings,
          testId: ProHubDetailTestIds.PERPS_EARNINGS,
          getMock: () => mockNavigate,
          args: [
            Routes.PERPS.ROOT,
            { screen: Routes.PERPS.MARKET_LIST },
            { pop: true },
          ],
        },
      ])(
        'opens the $name screen from its earnings screen',
        ({ Screen, testId, getMock, args }) => {
          pressCta(Screen, testId);

          expect(mockSetOptions).toHaveBeenCalledWith({ animation: 'none' });
          expect(getMock()).not.toHaveBeenCalled();

          runNextFrame();

          expect(mockDispatch).toHaveBeenCalledTimes(1);
          expect(getMock()).toHaveBeenCalledTimes(1);
          expect(getMock()).toHaveBeenCalledWith(...args);
        },
      );

      it('gives the slide back if the screen stays open', () => {
        pressCta(SwapsEarnings, ProHubDetailTestIds.SWAPS_EARNINGS);
        runNextFrame();

        act(() => {
          jest.advanceTimersByTime(1000);
        });

        expect(mockSetOptions).toHaveBeenLastCalledWith({
          animation: undefined,
        });
      });

      it('keeps the slide off if the screen already closed', () => {
        mockIsFocused.mockReturnValue(false);
        pressCta(SwapsEarnings, ProHubDetailTestIds.SWAPS_EARNINGS);
        runNextFrame();

        act(() => {
          jest.advanceTimersByTime(1000);
        });

        expect(mockSetOptions).toHaveBeenCalledTimes(1);
      });
    });

    it('opens support from Priority support', () => {
      pressCta(PrioritySupport, ProHubDetailTestIds.PRIORITY_SUPPORT);

      expect(mockOpenSupport).toHaveBeenCalledTimes(1);
    });

    it('opens the help center from Transaction protection', () => {
      pressCta(
        TransactionProtection,
        ProHubDetailTestIds.TRANSACTION_PROTECTION,
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.WEBVIEW.MAIN, {
        screen: Routes.WEBVIEW.SIMPLE,
        params: {
          url: METAMASK_SUPPORT_URL,
          title: strings('pro_hub.also_included.transaction_protection.title'),
        },
      });
    });
  });

  describe('earnings screens', () => {
    const rowValue = (screenId: string, rowId: string) =>
      screen.getByTestId(ProHubDetailTestIds.DETAIL_ROW_VALUE(screenId, rowId));

    const progressOf = (screenId: string) =>
      screen.getByTestId(ProHubDetailTestIds.PROGRESS(screenId));

    it('shows the Money offer, the live rates and the earned month when money is earned', () => {
      mockRate = { ratePercentFormatted: '7.1%', ratePercent: 7.1 };
      renderScreen(MoneyEarnings);
      const id = ProHubDetailTestIds.MONEY_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent('You’re earning up to 7.1% APY on MetaMask Money');
      expect(screen.queryByTestId(ProHubDetailTestIds.BODY(id))).toBeNull();
      expect(
        screen.getByTestId(ProHubDetailTestIds.TOTAL_LABEL(id)),
      ).toHaveTextContent(strings('pro_hub.details.earned_with_orange'));
      expect(rowValue(id, 'standard')).toHaveTextContent('Up to 4% APY');
      expect(rowValue(id, 'member')).toHaveTextContent('Up to 7.1% APY');
      expect(rowValue(id, 'month')).toHaveTextContent('$12.40');
      expect(
        screen.queryByTestId(ProHubDetailTestIds.HERO_HINT(id)),
      ).toBeNull();
      expect(
        screen.getByTestId(ProHubDetailTestIds.FOOTNOTE(id)),
      ).toHaveTextContent(strings('pro_hub.details.money_risk'));
      expect(
        screen.getByTestId(ProHubDetailTestIds.CTA_HINT(id)),
      ).toHaveTextContent(strings('pro_hub.details.money_cta_hint'));
    });

    it('names no number on the Money screen when the rate is not loaded', () => {
      mockRate = {};
      renderScreen(MoneyEarnings);
      const id = ProHubDetailTestIds.MONEY_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent(
        strings('pro_hub.details.money_offer_title_unavailable'),
      );
      expect(screen.queryByTestId(ProHubDetailTestIds.BODY(id))).toBeNull();
      expect(rowValue(id, 'member')).toHaveTextContent('—');
    });

    it('says the member could be earning when the balance is zero, even with past interest', () => {
      mockRate = { ratePercentFormatted: '7.1%', ratePercent: 7.1 };
      mockEarnings.money = '$192.34';
      mockMoneyBalance = { tokenTotal: new BigNumber(0) };
      renderScreen(MoneyEarnings);
      const id = ProHubDetailTestIds.MONEY_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent(
        'You could be earning up to 7.1% APY on MetaMask Money',
      );
      expect(
        screen.getByTestId(ProHubDetailTestIds.BODY(id)),
      ).toHaveTextContent(strings('pro_hub.details.money_offer_body_empty'));
    });

    it('shows the Money empty state and hides the earned month when nothing is earned', () => {
      mockEarnings.money = '$0.00';
      mockMoneyBalance = { tokenTotal: new BigNumber(0) };
      renderScreen(MoneyEarnings);
      const id = ProHubDetailTestIds.MONEY_EARNINGS;

      expect(
        screen.queryByTestId(ProHubDetailTestIds.HERO_HINT(id)),
      ).toBeNull();
      expect(
        screen.getByTestId(ProHubDetailTestIds.BODY(id)),
      ).toHaveTextContent(strings('pro_hub.details.money_offer_body_empty'));
      expect(
        screen.queryByTestId(ProHubDetailTestIds.DETAIL_ROW(id, 'month')),
      ).toBeNull();
      expect(screen.queryByTestId(ProHubDetailTestIds.CTA_HINT(id))).toBeNull();
    });

    it('shows the Card offer, the monthly spend tracker and progress when earned', () => {
      mockRate = { ratePercentFormatted: '7.1%', ratePercent: 7.1 };
      mockEarnings.card = '$23.78';
      renderScreen(CardEarnings);
      const id = ProHubDetailTestIds.CARD_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent('You’re earning 3% mUSD back on card purchases');
      expect(screen.queryByTestId(ProHubDetailTestIds.BODY(id))).toBeNull();
      expect(rowValue(id, 'left')).toHaveTextContent('$939.52');
      expect(rowValue(id, 'resets')).toHaveTextContent('Jul 20, 2027');
      expect(rowValue(id, 'purchases')).toHaveTextContent('$60.48 / $1,000.00');
      expect(progressOf(id).props.accessibilityValue).toEqual({
        min: 0,
        max: 100,
        now: 6,
      });
      expect(
        screen.queryByTestId(ProHubDetailTestIds.FEES_TITLE(id)),
      ).toBeNull();
      expect(screen.queryByTestId(ProHubDetailTestIds.FOOTNOTE(id))).toBeNull();
    });

    it('names no number on the Card offer when the rate is not loaded', () => {
      mockRate = {};
      renderScreen(CardEarnings);

      expect(
        screen.getByTestId(
          ProHubDetailTestIds.BODY(ProHubDetailTestIds.CARD_EARNINGS),
        ),
      ).toHaveTextContent(
        strings('pro_hub.details.card_offer_body_unavailable'),
      );
    });

    it('hides the purchases row and the bar on Card when nothing is earned', () => {
      renderScreen(CardEarnings);
      const id = ProHubDetailTestIds.CARD_EARNINGS;

      expect(
        screen.queryByTestId(ProHubDetailTestIds.HERO_HINT(id)),
      ).toBeNull();
      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent(
        'You could be earning 3% mUSD back on card purchases',
      );
      expect(rowValue(id, 'monthly')).toHaveTextContent('Up to $1,000 a month');
      expect(rowValue(id, 'annual')).toHaveTextContent('Up to $12,000 a year');
      expect(
        screen.getByTestId(ProHubDetailTestIds.FEES_TITLE(id)),
      ).toHaveTextContent(strings('pro_hub.details.card_fees_title'));
      expect(
        screen.getByTestId(ProHubDetailTestIds.FOOTNOTE(id)),
      ).toHaveTextContent(strings('pro_hub.details.card_region_note'));
      expect(
        screen.queryByTestId(ProHubDetailTestIds.DETAIL_ROW(id, 'purchases')),
      ).toBeNull();
      expect(screen.queryByTestId(ProHubDetailTestIds.PROGRESS(id))).toBeNull();
    });

    it('falls back to earned copy when the balance fetch fails for a funded member', () => {
      mockMoneyBalance = { tokenTotal: undefined };
      renderScreen(MoneyEarnings);
      const id = ProHubDetailTestIds.MONEY_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent(
        strings('pro_hub.details.money_offer_title', { rate: '7%' }),
      );
      expect(
        screen.queryByText(strings('pro_hub.details.money_offer_body_empty')),
      ).toBeNull();
    });

    it('shows a skeleton instead of a zero allowance while the benefits load', () => {
      mockBenefits = {
        status: MoneyAccountPlusBenefitsStatus.Loading,
        items: [],
        resetsOn: undefined,
        benefitsPaused: false,
        isRefreshing: false,
      };
      renderScreen(SwapsEarnings);
      const id = ProHubDetailTestIds.SWAPS_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.EARNINGS_SKELETON(id)),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toBeNull();
      expect(
        screen.queryByTestId(ProHubDetailTestIds.DETAIL_ROW(id, 'left')),
      ).toBeNull();
    });

    it('shows unavailable pricing instead of a zero Swaps allowance', () => {
      mockBenefits = {
        ...mockBenefits,
        status: MoneyAccountPlusBenefitsStatus.Unavailable,
        items: [],
      };
      renderScreen(SwapsEarnings);
      expect(
        screen.getByText(strings('pro_hub.member_pricing.unavailable')),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          ProHubDetailTestIds.DETAIL_ROW(
            ProHubDetailTestIds.SWAPS_EARNINGS,
            'left',
          ),
        ),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          ProHubDetailTestIds.OFFER_TITLE(ProHubDetailTestIds.SWAPS_EARNINGS),
        ),
      ).toBeNull();
    });

    it('shows a skeleton instead of the offer while the Money balance loads', () => {
      mockMoneyBalance = { tokenTotal: undefined, isBalanceLoading: true } as {
        tokenTotal?: BigNumber;
      };
      renderScreen(MoneyEarnings);
      const id = ProHubDetailTestIds.MONEY_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.EARNINGS_SKELETON(id)),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toBeNull();
    });

    it('shows the Swaps allowance, the reset date and the used share', () => {
      renderScreen(SwapsEarnings);
      const id = ProHubDetailTestIds.SWAPS_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent('Swap with no MetaMask fee');
      expect(
        screen.getByTestId(ProHubDetailTestIds.BODY(id)),
      ).toHaveTextContent(
        'You have $380 left this month before MetaMask fees apply again.',
        { exact: false },
      );
      expect(
        screen.getByTestId(ProHubDetailTestIds.TOTAL_LABEL(id)),
      ).toHaveTextContent(strings('pro_hub.details.saved_with_orange'));
      expect(rowValue(id, 'left')).toHaveTextContent('$380.00');
      expect(rowValue(id, 'resets')).toHaveTextContent('Jul 20, 2027');
      expect(rowValue(id, 'used')).toHaveTextContent('$120.00 / $500.00');
      expect(progressOf(id).props.accessibilityValue.now).toBe(24);
    });

    it('shows the full Swaps allowance and a generic reset when nothing is used', () => {
      mockEarnings.swaps = '$0.00';
      mockBenefits = {
        status: MoneyAccountPlusBenefitsStatus.Ready,
        items: [],
        resetsOn: undefined,
        benefitsPaused: false,
        isRefreshing: false,
      };
      renderScreen(SwapsEarnings);
      const id = ProHubDetailTestIds.SWAPS_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.HERO_HINT(id)),
      ).toHaveTextContent(strings('pro_hub.details.swaps_empty_hint'));
      expect(rowValue(id, 'left')).toHaveTextContent('$500.00');
      expect(
        screen.queryByTestId(ProHubDetailTestIds.DETAIL_ROW(id, 'resets')),
      ).toBeNull();
      expect(rowValue(id, 'used')).toHaveTextContent('$0.00 / $500.00');
      expect(progressOf(id).props.accessibilityValue.now).toBe(0);
    });

    it('shows the Perps allowance and the used share', () => {
      renderScreen(PerpsEarnings);
      const id = ProHubDetailTestIds.PERPS_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent('Trade perps with no MetaMask fee');
      expect(
        screen.getByTestId(ProHubDetailTestIds.BODY(id)),
      ).toHaveTextContent(
        'You have $400 left this month before MetaMask fees apply again. Other trading fees still apply.',
      );
      expect(rowValue(id, 'left')).toHaveTextContent('$400.00');
      expect(rowValue(id, 'used')).toHaveTextContent('$600.00 / $1,000.00');
      expect(progressOf(id).props.accessibilityValue.now).toBe(60);
    });

    it('keeps the Perps earnings but hides the button when Perps is disabled', () => {
      mockSelectPerpsEnabledFlag.mockReturnValueOnce(false);
      renderScreen(PerpsEarnings);
      const id = ProHubDetailTestIds.PERPS_EARNINGS;

      expect(rowValue(id, 'left')).toHaveTextContent('$400.00');
      expect(
        screen.queryByTestId(ProHubDetailTestIds.CTA_BUTTON(id)),
      ).toBeNull();
    });

    it('shows the Perps empty offer copy when nothing is saved', () => {
      mockEarnings.perps = '$0.00';
      renderScreen(PerpsEarnings);
      const id = ProHubDetailTestIds.PERPS_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.BODY(id)),
      ).toHaveTextContent(
        'On up to $1,000 a month. Other trading fees still apply.',
      );
    });

    it('shows a skeleton on Perps while cached benefits refresh', () => {
      mockBenefits = {
        ...mockBenefits,
        status: MoneyAccountPlusBenefitsStatus.Ready,
        isRefreshing: true,
      };
      renderScreen(PerpsEarnings);
      const id = ProHubDetailTestIds.PERPS_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.EARNINGS_SKELETON(id)),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toBeNull();
    });

    it('shows a skeleton on Perps while a provisional membership is pending', () => {
      mockBenefits = {
        status: MoneyAccountPlusBenefitsStatus.Pending,
        items: [],
        resetsOn: undefined,
        benefitsPaused: false,
        isRefreshing: false,
      };
      renderScreen(PerpsEarnings);
      const id = ProHubDetailTestIds.PERPS_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.EARNINGS_SKELETON(id)),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toBeNull();
    });

    it('shows the Predictions trade left and the note', () => {
      renderScreen(PredictEarnings);
      const id = ProHubDetailTestIds.PREDICT_EARNINGS;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent('Pay no MetaMask fee on one prediction each month');
      expect(rowValue(id, 'allowance')).toHaveTextContent('1 every month');
      expect(rowValue(id, 'left')).toHaveTextContent('1 trade available');
      expect(progressOf(id).props.accessibilityValue.now).toBe(0);
      expect(
        screen.getByTestId(ProHubDetailTestIds.FOOTNOTE(id)),
      ).toHaveTextContent(strings('pro_hub.details.predict_footnote'));
    });

    it('shows no trade left on Predictions when the trade is used', () => {
      mockBenefits = {
        items: [{ id: 'predict', used: 1, allowance: 1, kind: 'count' }],
        resetsOn: 'Jul 20, 2027',
        isRefreshing: false,
      };
      renderScreen(PredictEarnings);
      const id = ProHubDetailTestIds.PREDICT_EARNINGS;

      expect(rowValue(id, 'left')).toHaveTextContent('0 trades available');
      expect(progressOf(id).props.accessibilityValue.now).toBe(100);
    });

    it('shows the Predictions hint when nothing is saved', () => {
      mockEarnings.predict = '$0.00';
      renderScreen(PredictEarnings);

      expect(
        screen.getByTestId(
          ProHubDetailTestIds.HERO_HINT(ProHubDetailTestIds.PREDICT_EARNINGS),
        ),
      ).toHaveTextContent(strings('pro_hub.details.predict_empty_hint'));
    });

    it('shows a grey zero total and a green saved total', () => {
      const getColor = (swaps: string) => {
        mockEarnings.swaps = swaps;
        const { getByTestId, unmount } = renderScreen(SwapsEarnings);
        const color = StyleSheet.flatten(
          getByTestId(
            ProHubDetailTestIds.TOTAL_VALUE(ProHubDetailTestIds.SWAPS_EARNINGS),
          ).props.style,
        )?.color;
        unmount();
        return color;
      };

      expect(getColor('$26.42')).not.toBe(getColor('$0.00'));
    });

    it('uses the saved label for trade screens and the earned label for Money', () => {
      const labelOf = (Screen: React.ComponentType, testId: string) =>
        renderScreen(Screen).getByTestId(
          ProHubDetailTestIds.TOTAL_LABEL(testId),
        );

      expect(
        labelOf(SwapsEarnings, ProHubDetailTestIds.SWAPS_EARNINGS),
      ).toHaveTextContent(strings('pro_hub.details.saved_with_orange'));
      expect(
        labelOf(MoneyEarnings, ProHubDetailTestIds.MONEY_EARNINGS),
      ).toHaveTextContent(strings('pro_hub.details.earned_with_orange'));
    });
  });

  describe('included benefit screens', () => {
    const idRowId = ProHubDetailTestIds.DETAIL_ROW(
      ProHubDetailTestIds.PRIORITY_SUPPORT,
      'id',
    );

    it('shows the Priority support intro', () => {
      renderScreen(PrioritySupport);
      const id = ProHubDetailTestIds.PRIORITY_SUPPORT;

      expect(
        screen.getByTestId(ProHubDetailTestIds.TOTAL_LABEL(id)),
      ).toHaveTextContent(strings('pro_hub.details.included_with_orange'));
      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent('Faster help from a real person');
      expect(
        screen.getByTestId(ProHubDetailTestIds.BODY(id)),
      ).toHaveTextContent(strings('pro_hub.details.priority_support_body'));
    });

    it('shows the membership ID and the hint on Priority support', () => {
      mockSubscription = { id: 'sub_123' };

      renderScreen(PrioritySupport);

      expect(
        screen.getByTestId(
          ProHubDetailTestIds.DETAIL_ROW_VALUE(
            ProHubDetailTestIds.PRIORITY_SUPPORT,
            'id',
          ),
        ),
      ).toHaveTextContent('sub_123');
      expect(
        screen.getByTestId(
          ProHubDetailTestIds.MEMBERSHIP_ID_HINT(
            ProHubDetailTestIds.PRIORITY_SUPPORT,
          ),
        ),
      ).toHaveTextContent(strings('pro_hub.details.membership_id_hint'));
    });

    it('copies the membership ID and shows a check when the row is pressed', async () => {
      const announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => undefined);
      mockSubscription = { id: 'sub_123' };
      renderScreen(PrioritySupport);

      fireEvent.press(screen.getByTestId(idRowId));

      await waitFor(() =>
        expect(mockSetString).toHaveBeenCalledWith('sub_123'),
      );
      await waitFor(() =>
        expect(announce).toHaveBeenCalledWith(
          strings('pro_hub.details.membership_id_copied'),
        ),
      );
      expect(
        screen.UNSAFE_queryAllByProps({ name: IconName.Check }).length,
      ).toBeGreaterThan(0);
    });

    it('logs an error and does not show a check when copying the membership ID fails', async () => {
      const errorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);
      const copyError = new Error('clipboard unavailable');
      mockSetString.mockRejectedValueOnce(copyError);
      mockSubscription = { id: 'sub_123' };
      renderScreen(PrioritySupport);

      fireEvent.press(screen.getByTestId(idRowId));

      await waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith(
          copyError,
          'PrioritySupport: failed to copy membership ID',
        ),
      );
      expect(
        screen.UNSAFE_queryAllByProps({ name: IconName.Check }),
      ).toHaveLength(0);
    });

    it('hides the membership ID row when there is no subscription', () => {
      mockSubscription = undefined;

      renderScreen(PrioritySupport);

      expect(screen.queryByTestId(idRowId)).toBeNull();
      expect(
        screen.queryByTestId(
          ProHubDetailTestIds.MEMBERSHIP_ID_HINT(
            ProHubDetailTestIds.PRIORITY_SUPPORT,
          ),
        ),
      ).toBeNull();
    });

    it('shows the protection limits and the reset date on Transaction protection', () => {
      renderScreen(TransactionProtection);
      const id = ProHubDetailTestIds.TRANSACTION_PROTECTION;

      expect(
        screen.getByTestId(ProHubDetailTestIds.OFFER_TITLE(id)),
      ).toHaveTextContent('Up to $10,000 in protection');
      expect(
        screen.getByTestId(
          ProHubDetailTestIds.DETAIL_ROW_VALUE(id, 'transactions'),
        ),
      ).toHaveTextContent('Up to 100 a month');
      expect(
        screen.getByTestId(ProHubDetailTestIds.DETAIL_ROW_VALUE(id, 'resets')),
      ).toHaveTextContent('Jul 20, 2027');
    });

    it('lists what is covered', () => {
      renderScreen(TransactionProtection);
      const id = ProHubDetailTestIds.TRANSACTION_PROTECTION;

      expect(
        screen.getByTestId(ProHubDetailTestIds.COVERED_TITLE(id)),
      ).toHaveTextContent(strings('pro_hub.details.whats_covered'));
      expect(
        screen.getByTestId(ProHubDetailTestIds.COVERED_ITEM(id, 'defi')),
      ).toHaveTextContent('DeFi swaps');
      expect(
        screen.getByTestId(ProHubDetailTestIds.COVERED_ITEM(id, 'nft')),
      ).toHaveTextContent('NFT mints');
      expect(
        screen.getByTestId(ProHubDetailTestIds.COVERED_ITEM(id, 'airdrop')),
      ).toHaveTextContent('Airdrop claims');
      expect(
        screen.getByTestId(ProHubDetailTestIds.COVERED_NOTE(id)),
      ).toHaveTextContent(
        `${strings('pro_hub.details.protection_note')} ${strings(
          'pro_hub.details.terms_apply',
        )}.`,
      );
    });

    it('opens the help center from the terms link', () => {
      renderScreen(TransactionProtection);

      fireEvent.press(
        screen.getByTestId(
          ProHubDetailTestIds.TERMS_LINK(
            ProHubDetailTestIds.TRANSACTION_PROTECTION,
          ),
        ),
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.WEBVIEW.MAIN, {
        screen: Routes.WEBVIEW.SIMPLE,
        params: {
          url: METAMASK_SUPPORT_URL,
          title: strings('pro_hub.details.terms_apply'),
        },
      });
    });

    it('opens the extension download page from the banner', () => {
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      renderScreen(TransactionProtection);

      fireEvent.press(
        screen.getByText(strings('pro_hub.details.get_extension')),
      );

      expect(openURL).toHaveBeenCalledWith(METAMASK_EXTENSION_DOWNLOAD_URL);
      expect(
        screen.getByTestId(
          ProHubDetailTestIds.EXTENSION_BANNER(
            ProHubDetailTestIds.TRANSACTION_PROTECTION,
          ),
        ),
      ).toBeOnTheScreen();
    });

    it('logs an error when opening the extension download page fails', async () => {
      const errorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);
      const openError = new Error('cannot open url');
      jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(openError);
      renderScreen(TransactionProtection);

      fireEvent.press(
        screen.getByText(strings('pro_hub.details.get_extension')),
      );

      await waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith(
          openError,
          'TransactionProtection: failed to open extension download URL',
        ),
      );
    });
  });

  describe('MembershipValue', () => {
    const totalValueId = ProHubDetailTestIds.TOTAL_VALUE(
      ProHubDetailTestIds.MEMBERSHIP_VALUE,
    );

    it('shows the title, the total earned, and the join month', () => {
      const { getByText, getByTestId } = renderScreen(MembershipValue);

      expect(getByText(strings('pro_hub.membership_value'))).toBeOnTheScreen();
      expect(
        getByTestId(
          ProHubDetailTestIds.TOTAL_LABEL(ProHubDetailTestIds.MEMBERSHIP_VALUE),
        ),
      ).toHaveTextContent(strings('pro_hub.details.total_earned'));
      expect(getByTestId(totalValueId)).toHaveTextContent('+$192.34');
      expect(getByTestId(ProHubDetailTestIds.MEMBER_SINCE)).toHaveTextContent(
        strings('pro_hub.details.member_since', { date: 'January 2027' }),
      );
    });

    it('shows the live rate on the Money row', () => {
      mockRate = { ratePercentFormatted: '7.1%', ratePercent: 7.1 };

      const { getByTestId } = renderScreen(MembershipValue);

      expect(getByTestId(ProHubDetailTestIds.ROW('money'))).toHaveTextContent(
        'Up to 7.1% APY',
        { exact: false },
      );
    });

    it('names the member rate on the Money row when the rate is not loaded', () => {
      mockRate = {};

      const { getByTestId } = renderScreen(MembershipValue);

      expect(getByTestId(ProHubDetailTestIds.ROW('money'))).toHaveTextContent(
        strings('pro_hub.details.member_rate'),
        { exact: false },
      );
    });

    it('shows earned amounts and benefit lines on rows that have earnings', () => {
      const { getByTestId } = renderScreen(MembershipValue);

      expect(
        getByTestId(ProHubDetailTestIds.ROW_VALUE('money')),
      ).toHaveTextContent('+$192.34');
      expect(
        getByTestId(ProHubDetailTestIds.ROW_VALUE('swaps')),
      ).toHaveTextContent('+$26.42');
      expect(
        getByTestId(ProHubDetailTestIds.ROW_VALUE('perps')),
      ).toHaveTextContent('+$12.60');
      expect(
        getByTestId(ProHubDetailTestIds.MEMBERSHIP_TITLE),
      ).toHaveTextContent(strings('pro_hub.details.membership_so_far_title'));
      expect(getByTestId(ProHubDetailTestIds.ROW('money'))).toHaveTextContent(
        strings('pro_hub.details.apy_title', { rate: '7%' }),
        { exact: false },
      );
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('money')),
      ).toHaveTextContent(strings('pro_hub.details.money_subtitle_filled'));
      expect(getByTestId(ProHubDetailTestIds.ROW('swaps'))).toHaveTextContent(
        strings('pro_hub.details.swaps_earnings'),
        { exact: false },
      );
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('swaps')),
      ).toHaveTextContent('Up to $500/mo');
      expect(getByTestId(ProHubDetailTestIds.ROW('perps'))).toHaveTextContent(
        strings('pro_hub.details.perps_earnings'),
        { exact: false },
      );
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('perps')),
      ).toHaveTextContent('Up to $1,000/mo');
      expect(getByTestId(ProHubDetailTestIds.ROW('predict'))).toHaveTextContent(
        strings('pro_hub.details.predictions_title'),
        { exact: false },
      );
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('predict')),
      ).toHaveTextContent('1 per month');
    });

    it('shows no amount and asks the user to start on rows with no earnings', () => {
      mockEarnings = {
        money: '$0.00',
        card: '$0.00',
        swaps: '$0.00',
        perps: '$0.00',
        predict: '$0.00',
      };

      const { getByTestId, queryByTestId } = renderScreen(MembershipValue);

      ['money', 'card', 'swaps', 'perps', 'predict'].forEach((id) => {
        expect(queryByTestId(ProHubDetailTestIds.ROW_VALUE(id))).toBeNull();
      });
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('money')),
      ).toHaveTextContent(strings('pro_hub.details.money_subtitle_empty'));
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('card')),
      ).toHaveTextContent(strings('pro_hub.details.card_subtitle_empty'));
      expect(getByTestId(ProHubDetailTestIds.ROW('swaps'))).toHaveTextContent(
        strings('pro_hub.details.go_to_swaps'),
        { exact: false },
      );
      expect(getByTestId(ProHubDetailTestIds.ROW('perps'))).toHaveTextContent(
        strings('pro_hub.details.go_to_perps'),
        { exact: false },
      );
      expect(getByTestId(ProHubDetailTestIds.ROW('predict'))).toHaveTextContent(
        strings('pro_hub.details.go_to_predict'),
        { exact: false },
      );
      expect(
        getByTestId(ProHubDetailTestIds.MEMBERSHIP_TITLE),
      ).toHaveTextContent(strings('pro_hub.details.maximize_title'));
    });

    it('groups the product rows under their section headings', () => {
      const { getByTestId } = renderScreen(MembershipValue);

      expect(
        getByTestId(ProHubDetailTestIds.SECTION_HEADING('benefits')),
      ).toHaveTextContent(strings('pro_hub.your_benefits.title'));
      expect(
        getByTestId(ProHubDetailTestIds.SECTION_HEADING('fees')),
      ).toHaveTextContent(strings('pro_hub.details.no_fees_title'));
      expect(
        getByTestId(ProHubDetailTestIds.SECTION_HEADING('included')),
      ).toHaveTextContent(strings('pro_hub.also_included.title'));
    });

    it('separates the no fees section from the benefits section with a divider', () => {
      const { getByTestId, queryByTestId } = renderScreen(MembershipValue);

      expect(
        getByTestId(ProHubDetailTestIds.SECTION_DIVIDER('fees')),
      ).toBeOnTheScreen();
      // The first section sits under the hero divider, so it has none of its own.
      expect(
        queryByTestId(ProHubDetailTestIds.SECTION_DIVIDER('benefits')),
      ).toBeNull();
    });

    it('shows the Orange Card row as included when the user has earnings', () => {
      const { getByTestId } = renderScreen(MembershipValue);

      expect(
        getByTestId(ProHubDetailTestIds.ROW('orange_card')),
      ).toHaveTextContent(strings('pro_hub.details.orange_card_title'), {
        exact: false,
      });
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('orange_card')),
      ).toHaveTextContent(strings('pro_hub.details.orange_card_subtitle'));
    });

    it('shows the physical card row as coming soon when the user has no earnings', () => {
      mockEarnings = {
        money: '$0.00',
        card: '$0.00',
        swaps: '$0.00',
        perps: '$0.00',
        predict: '$0.00',
      };

      const { getByTestId } = renderScreen(MembershipValue);

      expect(
        getByTestId(ProHubDetailTestIds.ROW('orange_card')),
      ).toHaveTextContent(strings('pro_hub.details.physical_card_title'), {
        exact: false,
      });
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('orange_card')),
      ).toHaveTextContent(strings('pro_hub.details.physical_card_subtitle'));
    });

    it('shows no value on the included benefit rows', () => {
      const { queryByTestId } = renderScreen(MembershipValue);

      expect(
        queryByTestId(ProHubDetailTestIds.ROW_VALUE('transaction_protection')),
      ).toBeNull();
      expect(
        queryByTestId(ProHubDetailTestIds.ROW_VALUE('priority_support')),
      ).toBeNull();
    });

    it.each([
      ['money', Routes.PRO_HUB.MONEY_EARNINGS],
      ['card', Routes.PRO_HUB.CARD_EARNINGS],
      ['swaps', Routes.PRO_HUB.SWAPS_EARNINGS],
      ['perps', Routes.PRO_HUB.PERPS_EARNINGS],
      ['predict', Routes.PRO_HUB.PREDICT_EARNINGS],
      ['transaction_protection', Routes.PRO_HUB.TRANSACTION_PROTECTION],
      ['priority_support', Routes.PRO_HUB.PRIORITY_SUPPORT],
      ['orange_card', Routes.PRO_HUB.CARD_EARNINGS],
    ])('opens the %s detail screen from its row', (id, route) => {
      const { getByTestId } = renderScreen(MembershipValue);

      fireEvent.press(getByTestId(ProHubDetailTestIds.ROW(id)));

      expect(mockNavigate).toHaveBeenCalledWith(route);
    });

    it('shows the values note', () => {
      const { getByTestId } = renderScreen(MembershipValue);

      expect(getByTestId(ProHubDetailTestIds.VALUES_NOTE)).toHaveTextContent(
        strings('pro_hub.details.values_note'),
      );
    });

    it('does not show a sign on a zero total', () => {
      mockEarnings.money = '$0.00';

      const { getByTestId } = renderScreen(MembershipValue);

      expect(getByTestId(totalValueId)).toHaveTextContent('$0.00');
    });

    it('shows a total above zero in a different color than a zero total', () => {
      const getColor = (total: string) => {
        mockEarnings.money = total;
        const { getByTestId, unmount } = renderScreen(MembershipValue);
        const color = StyleSheet.flatten(
          getByTestId(totalValueId).props.style,
        )?.color;
        unmount();
        return color;
      };

      const positiveColor = getColor('$192.34');
      const zeroColor = getColor('$0.00');

      expect(positiveColor).toBeDefined();
      expect(zeroColor).toBeDefined();
      expect(zeroColor).not.toBe(positiveColor);
    });

    it('hides the join month when the subscription has no date', () => {
      mockSubscription = undefined;

      const { queryByTestId } = renderScreen(MembershipValue);

      expect(queryByTestId(ProHubDetailTestIds.MEMBER_SINCE)).toBeNull();
    });

    it('has no bottom button', () => {
      const { queryByTestId } = renderScreen(MembershipValue);

      expect(
        queryByTestId(
          ProHubDetailTestIds.CTA_BUTTON(ProHubDetailTestIds.MEMBERSHIP_VALUE),
        ),
      ).toBeNull();
    });

    it('goes back when the back button is pressed', () => {
      const { getByTestId } = renderScreen(MembershipValue);

      fireEvent.press(
        getByTestId(
          ProHubDetailTestIds.BACK_BUTTON(ProHubDetailTestIds.MEMBERSHIP_VALUE),
        ),
      );

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });
});
