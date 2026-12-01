import React from 'react';
import { Provider } from 'react-redux';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import type { Subscription } from '@metamask/subscription-controller';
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
import configureStore from '../../../../../util/test/configureStore';

// ─── Navigation ───────────────────────────────────────────────────────────────

let mockGoBack: jest.Mock;
let mockNavigate: jest.Mock;

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate }),
  };
});

// ─── Data and entry hooks ─────────────────────────────────────────────────────

let mockTotalEarnings = '$192.34';
let mockSubscription: Partial<Subscription> | undefined;

jest.mock('../../hooks/useProHubTotalEarnings', () => ({
  useProHubTotalEarnings: () => mockTotalEarnings,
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

const mockOpenSupport = jest.fn();
jest.mock('../../../../UI/SocialFeed/hooks/useOpenSocialSupport', () => ({
  useOpenSocialSupport: () => mockOpenSupport,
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
    cta: 'pro_hub.details.go_to_card',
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
    mockTotalEarnings = '$192.34';
    mockSubscription = { currentPeriodStart: '2027-01-15T10:00:00.000Z' };
  });

  describe.each(earningsScreens)('$name', ({ Screen, testId, title, cta }) => {
    it('shows the title, the placeholder, and the bottom button', () => {
      const { getByText, getByTestId } = renderScreen(Screen);

      expect(getByTestId(testId)).toBeOnTheScreen();
      expect(getByText(strings(title))).toBeOnTheScreen();
      expect(
        getByTestId(ProHubDetailTestIds.PLACEHOLDER(testId)),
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

    it('opens Card from Card earnings', () => {
      pressCta(CardEarnings, ProHubDetailTestIds.CARD_EARNINGS);

      expect(mockNavigate).toHaveBeenCalledWith(Routes.ONBOARDING.HOME_NAV, {
        screen: Routes.CARD.ROOT,
      });
    });

    it('opens Swaps from Swaps earnings', () => {
      pressCta(SwapsEarnings, ProHubDetailTestIds.SWAPS_EARNINGS);

      expect(mockGoToSwaps).toHaveBeenCalledTimes(1);
    });

    it('opens Predict home from Predict earnings', () => {
      pressCta(PredictEarnings, ProHubDetailTestIds.PREDICT_EARNINGS);

      expect(mockOpenPredict).toHaveBeenCalledWith({
        type: 'home',
        entryPoint: 'homescreen_pill',
      });
    });

    it('opens the Perps market list from Perps earnings', () => {
      pressCta(PerpsEarnings, ProHubDetailTestIds.PERPS_EARNINGS);

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_LIST,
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

  describe('MembershipValue', () => {
    it('shows the title, the total earned, and the join month', () => {
      const { getByText, getByTestId } = renderScreen(MembershipValue);

      expect(getByText(strings('pro_hub.membership_value'))).toBeOnTheScreen();
      expect(getByTestId(ProHubDetailTestIds.TOTAL_LABEL)).toHaveTextContent(
        strings('pro_hub.details.total_earned'),
      );
      expect(getByTestId(ProHubDetailTestIds.TOTAL_VALUE)).toHaveTextContent(
        '+$192.34',
      );
      expect(getByTestId(ProHubDetailTestIds.MEMBER_SINCE)).toHaveTextContent(
        strings('pro_hub.details.member_since', { date: 'January 2027' }),
      );
    });

    it('shows the heading, the placeholder, and the note', () => {
      const { getByTestId } = renderScreen(MembershipValue);

      expect(getByTestId(ProHubDetailTestIds.MAXIMIZE_TITLE)).toHaveTextContent(
        strings('pro_hub.details.maximize_title'),
      );
      expect(
        getByTestId(
          ProHubDetailTestIds.PLACEHOLDER(ProHubDetailTestIds.MEMBERSHIP_VALUE),
        ),
      ).toBeOnTheScreen();
      expect(getByTestId(ProHubDetailTestIds.VALUES_NOTE)).toHaveTextContent(
        strings('pro_hub.details.values_note'),
      );
    });

    it('does not show a sign on a zero total', () => {
      mockTotalEarnings = '$0.00';

      const { getByTestId } = renderScreen(MembershipValue);

      expect(getByTestId(ProHubDetailTestIds.TOTAL_VALUE)).toHaveTextContent(
        '$0.00',
      );
    });

    it('shows a total above zero in a different color than a zero total', () => {
      const getColor = (total: string) => {
        mockTotalEarnings = total;
        const { getByTestId, unmount } = renderScreen(MembershipValue);
        const color = StyleSheet.flatten(
          getByTestId(ProHubDetailTestIds.TOTAL_VALUE).props.style,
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
