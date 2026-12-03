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
import type { ProHubEarnings } from '../../hooks/useProHubEarnings';
import type { MoneyAccountPlusBenefits } from '../../hooks/useMoneyAccountPlusBenefits';

// ─── Navigation ───────────────────────────────────────────────────────────────

let mockGoBack: jest.Mock;
let mockNavigate: jest.Mock;
const mockDispatch = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: mockNavigate,
      dispatch: mockDispatch,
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

const mockOpenSupport = jest.fn();
jest.mock('../../../../UI/SocialFeed/hooks/useOpenSocialSupport', () => ({
  useOpenSocialSupport: () => mockOpenSupport,
}));

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Matches text that holds `text` anywhere. A plain string must match all. */
const contains = (text: string) =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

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
    mockEarnings = {
      money: '$192.34',
      card: '$0.00',
      swaps: '$26.42',
      perps: '$12.60',
      predict: '$8.24',
    };
    mockBenefits = {
      items: [
        { id: 'swaps', used: 120, allowance: 500, kind: 'currency' },
        { id: 'perps', used: 600, allowance: 1000, kind: 'currency' },
        { id: 'predict', used: 0, allowance: 1, kind: 'count' },
      ],
      resetsOn: 'Jul 20, 2027',
    };
    mockSubscription = { currentPeriodStart: '2027-01-15T10:00:00.000Z' };
  });

  describe.each(earningsScreens)('$name', ({ Screen, testId, title, cta }) => {
    it('shows the title, the body text, and the bottom button', () => {
      const { getByText, getByTestId } = renderScreen(Screen);

      expect(getByTestId(testId)).toBeOnTheScreen();
      expect(getByText(strings(title))).toBeOnTheScreen();
      expect(getByTestId(ProHubDetailTestIds.BODY(testId))).toBeOnTheScreen();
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

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockGoToSwaps).toHaveBeenCalledTimes(1);
      expect(mockGoToSwaps).toHaveBeenCalledWith();
    });

    it('opens Predict home from Predict earnings', () => {
      pressCta(PredictEarnings, ProHubDetailTestIds.PREDICT_EARNINGS);

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockOpenPredict).toHaveBeenCalledWith(
        { type: 'home', entryPoint: 'homescreen_pill' },
        { pop: true },
      );
    });

    it('opens the Perps market list from Perps earnings', () => {
      pressCta(PerpsEarnings, ProHubDetailTestIds.PERPS_EARNINGS);

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.PERPS.ROOT,
        { screen: Routes.PERPS.MARKET_LIST },
        { pop: true },
      );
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

  describe('earnings body text', () => {
    const bodyOf = (Screen: React.ComponentType, testId: string) =>
      renderScreen(Screen).getByTestId(ProHubDetailTestIds.BODY(testId));

    it('shows the Money filled copy with the total and the risk note', () => {
      const body = bodyOf(MoneyEarnings, ProHubDetailTestIds.MONEY_EARNINGS);

      expect(body).toHaveTextContent(
        contains("you've earned $192.34 in extra interest"),
      );
      expect(body).toHaveTextContent(
        contains(strings('pro_hub.details.money_risk')),
      );
    });

    it('shows the Money empty copy when nothing is earned', () => {
      mockEarnings.money = '$0.00';

      const body = bodyOf(MoneyEarnings, ProHubDetailTestIds.MONEY_EARNINGS);

      expect(body).toHaveTextContent(
        contains("You haven't earned any extra interest"),
      );
    });

    it('shows the Card empty copy when nothing is earned', () => {
      const body = bodyOf(CardEarnings, ProHubDetailTestIds.CARD_EARNINGS);

      expect(body).toHaveTextContent(
        contains("You haven't earned any MetaMask USD"),
      );
      expect(body).toHaveTextContent(
        contains(strings('pro_hub.details.card_fees')),
      );
    });

    it('shows the Card filled copy with the spend so far', () => {
      mockEarnings.card = '$206.80';

      const body = bodyOf(CardEarnings, ProHubDetailTestIds.CARD_EARNINGS);

      expect(body).toHaveTextContent(contains("you've earned $206.80"));
      expect(body).toHaveTextContent(
        contains('of $12,000 in eligible purchases'),
      );
    });

    it('shows the Swaps usage and the reset date', () => {
      const body = bodyOf(SwapsEarnings, ProHubDetailTestIds.SWAPS_EARNINGS);

      expect(body).toHaveTextContent(contains("you've saved +$26.42"));
      expect(body).toHaveTextContent(
        contains("you've swapped $120 of your $500, so you have $380 left"),
      );
      expect(body).toHaveTextContent(contains('resets on Jul 20, 2027'));
    });

    it('shows the Swaps empty copy and a generic reset when there is no date', () => {
      mockEarnings.swaps = '$0.00';
      mockBenefits = { items: [], resetsOn: undefined };

      const body = bodyOf(SwapsEarnings, ProHubDetailTestIds.SWAPS_EARNINGS);

      expect(body).toHaveTextContent(contains('your full $500 is available'));
      expect(body).toHaveTextContent(
        contains('resets at the start of your next billing period'),
      );
    });

    it('shows the Perps usage', () => {
      const body = bodyOf(PerpsEarnings, ProHubDetailTestIds.PERPS_EARNINGS);

      expect(body).toHaveTextContent(
        contains("you've traded $600 of your $1,000, so you have $400 left"),
      );
    });

    it('shows the Predict copy for an unused and a used trade', () => {
      expect(
        bodyOf(PredictEarnings, ProHubDetailTestIds.PREDICT_EARNINGS),
      ).toHaveTextContent(
        contains("You haven't used this month's fee-free trade yet"),
      );

      mockBenefits = {
        items: [{ id: 'predict', used: 1, allowance: 1, kind: 'count' }],
        resetsOn: 'Jul 20, 2027',
      };

      expect(
        bodyOf(PredictEarnings, ProHubDetailTestIds.PREDICT_EARNINGS),
      ).toHaveTextContent(contains("You've used this month's fee-free trade"));
    });

    it('shows the Predict empty copy when nothing is saved', () => {
      mockEarnings.predict = '$0.00';

      expect(
        bodyOf(PredictEarnings, ProHubDetailTestIds.PREDICT_EARNINGS),
      ).toHaveTextContent(contains("You haven't used it yet"));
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
      ).toHaveTextContent(strings('pro_hub.details.total_saved'));
      expect(
        labelOf(MoneyEarnings, ProHubDetailTestIds.MONEY_EARNINGS),
      ).toHaveTextContent(strings('pro_hub.details.total_earned'));
    });
  });

  describe('included benefit body text', () => {
    it('shows the membership ID on Priority support', () => {
      mockSubscription = { id: 'sub_123' };

      const { getByTestId } = renderScreen(PrioritySupport);

      expect(
        getByTestId(
          ProHubDetailTestIds.BODY(ProHubDetailTestIds.PRIORITY_SUPPORT),
        ),
      ).toHaveTextContent(contains('share sub_123.'));
    });

    it('hides the membership ID line when there is no subscription', () => {
      mockSubscription = undefined;

      const { getByTestId } = renderScreen(PrioritySupport);

      expect(
        getByTestId(
          ProHubDetailTestIds.BODY(ProHubDetailTestIds.PRIORITY_SUPPORT),
        ),
      ).not.toHaveTextContent(contains('membership ID'));
    });

    it('shows the limit reset date on Transaction protection', () => {
      const { getByTestId } = renderScreen(TransactionProtection);

      expect(
        getByTestId(
          ProHubDetailTestIds.BODY(ProHubDetailTestIds.TRANSACTION_PROTECTION),
        ),
      ).toHaveTextContent(contains('Your limit resets on Jul 20, 2027.'));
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

    it('shows earned amounts on rows that have earnings', () => {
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
    });

    it('shows the amount and the benefit line on rows that have earnings', () => {
      const { getByTestId } = renderScreen(MembershipValue);

      expect(getByTestId(ProHubDetailTestIds.ROW('money'))).toHaveTextContent(
        strings('pro_hub.details.apy_title'),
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
      ).toHaveTextContent('Up to $500/m');
      expect(getByTestId(ProHubDetailTestIds.ROW('perps'))).toHaveTextContent(
        strings('pro_hub.details.perps_earnings'),
        { exact: false },
      );
      expect(
        getByTestId(ProHubDetailTestIds.ROW_SUBTITLE('perps')),
      ).toHaveTextContent('Up to $1,000/m');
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
