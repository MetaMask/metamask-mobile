import React from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  render,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react-native';
import { IconColor } from '@metamask/design-system-react-native';
import BigNumber from 'bignumber.js';
import { Provider } from 'react-redux';
import {
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import { TransactionType } from '@metamask/transaction-controller';
import type { RootState } from '../../../reducers';
import configureStore from '../../../util/test/configureStore';
import ProHub from './ProHub';
import { ProHubTestIds } from './ProHub.testIds';
import { ResumeMembershipSheetTestIds } from './components/ResumeMembershipSheet';
import { PullToRefresh } from '../../../component-library/components-temp/PullToRefresh';
import {
  ALSO_INCLUDED_ITEMS,
  MOCK_PRO_HUB_STATS,
  MOCK_TRADE_ALLOWANCES,
  TRADE_ALLOWANCE_IDS,
} from './ProHub.constants';
import { MemberPricingOnTradesTestIds } from './components/MemberPricingOnTrades';
import {
  getMembershipBannerModel,
  MembershipAlertAction,
  MembershipStatusKind,
} from './components/MembershipBanner/MembershipBanner.utils';
import { useMembershipBannerModel } from './hooks/useMembershipBannerModel';
import { useProHubCardEarnings } from './hooks/useProHubCardEarnings';
import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import { MoneyAccountPlusAccess } from '../../../hooks/useMoneyAccountPlusAccess';
import {
  MoneyAccountPlusBenefitsStatus,
  useMoneyAccountPlusBenefits,
} from './hooks/useMoneyAccountPlusBenefits';
import { useMoneyAccountSinceInceptionInterest } from '../../UI/Money/hooks/useMoneyAccountInterest';
import useMoneyAccountBalance from '../../UI/Money/hooks/useMoneyAccountBalance';
import { useMoneyDepositTokens } from '../../UI/Money/hooks/useMoneyDepositTokens';
import useMoneyPremiumAccountInterest from '../../UI/Money/hooks/useMoneyPremiumAccountInterest';
import useMoneyPremiumVaultRate from '../../UI/Money/hooks/useMoneyPremiumVaultRate';
import type { MoneyDepositAsset } from '../../UI/Money/selectors/depositTokens';

const mockCheckMoneyAccountBalance = jest.fn();

jest.mock('../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      SubscriptionDelegationService: {
        checkMoneyAccountBalance: (...args: unknown[]) =>
          mockCheckMoneyAccountBalance(...args),
      },
    },
  },
}));

const mockInitiateDeposit = jest.fn().mockResolvedValue(undefined);

jest.mock('../../UI/Money/hooks/useMoneyAccount', () => ({
  useMoneyAccountDeposit: () => ({ initiateDeposit: mockInitiateDeposit }),
}));

// ─── Navigation ───────────────────────────────────────────────────────────────

let mockGoBack: jest.Mock;
let mockNavigate: jest.Mock;

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: mockNavigate,
      isFocused: () => true,
    }),
  };
});

// ─── Tailwind ─────────────────────────────────────────────────────────────────

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (..._args: unknown[]) => ({}),
  }),
}));

// ─── Plus access ──────────────────────────────────────────────────────────────

const mockUseMoneyAccountPlusAccess = jest.fn();
let mockSubscriptionsSettled: boolean | undefined;
jest.mock('../../../hooks/useMoneyAccountPlusAccess', () => ({
  ...jest.requireActual('../../../hooks/useMoneyAccountPlusAccess'),
  useMoneyAccountPlusAccess: () => mockUseMoneyAccountPlusAccess(),
  useMoneyAccountPlusAccessState: () => {
    const access = mockUseMoneyAccountPlusAccess();
    return {
      access,
      isSubscriptionsSettled: mockSubscriptionsSettled ?? access !== 'unknown',
    };
  },
}));

const mockUseMoneyAccountPlusBenefits = jest.mocked(
  useMoneyAccountPlusBenefits,
);
jest.mock('./hooks/useMoneyAccountPlusBenefits', () => ({
  ...jest.requireActual('./hooks/useMoneyAccountPlusBenefits'),
  useMoneyAccountPlusBenefits: jest.fn(),
}));

const mockUseMoneyPremiumAccountInterest = jest.mocked(
  useMoneyPremiumAccountInterest,
);
jest.mock('../../UI/Money/hooks/useMoneyPremiumAccountInterest', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockUseMoneyAccountSinceInceptionInterest = jest.mocked(
  useMoneyAccountSinceInceptionInterest,
);
jest.mock('../../UI/Money/hooks/useMoneyAccountInterest', () => ({
  __esModule: true,
  default: jest.fn(),
  useMoneyAccountSinceInceptionInterest: jest.fn(),
}));

const mockUseMoneyAccountBalance = jest.mocked(useMoneyAccountBalance);
jest.mock('../../UI/Money/hooks/useMoneyAccountBalance', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockUseMoneyPremiumVaultRate = jest.mocked(useMoneyPremiumVaultRate);
jest.mock('../../UI/Money/hooks/useMoneyPremiumVaultRate', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockUseMoneyDepositTokens = jest.mocked(useMoneyDepositTokens);
jest.mock('../../UI/Money/hooks/useMoneyDepositTokens', () => ({
  useMoneyDepositTokens: jest.fn(),
}));

const mockUseMembershipBannerModel = jest.mocked(useMembershipBannerModel);
jest.mock('./hooks/useMembershipBannerModel', () => ({
  useMembershipBannerModel: jest.fn(),
}));

const mockUseProHubCardEarnings = jest.mocked(useProHubCardEarnings);
jest.mock('./hooks/useProHubCardEarnings', () => ({
  useProHubCardEarnings: jest.fn(),
}));

let mockResumeMembership: jest.Mock;
let mockDismissResumedSheet: jest.Mock;
let mockIsResuming = false;
let mockResumeErrorMessage: string | null = null;
let mockIsResumedSheetVisible = false;

jest.mock('./hooks/useResumeMembership', () => ({
  useResumeMembership: () => ({
    resumeMembership: mockResumeMembership,
    isResuming: mockIsResuming,
    errorMessage: mockResumeErrorMessage,
    isResumedSheetVisible: mockIsResumedSheetVisible,
    dismissResumedSheet: mockDismissResumedSheet,
  }),
}));

const mockGetHardwareTier = jest.fn();
jest.mock('../../../util/deviceCapability', () => ({
  getHardwareTier: () => mockGetHardwareTier(),
}));

const mockUseNetworkTier = jest.fn();
jest.mock('../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockUseNetworkTier(),
}));

const mockOnRefresh = jest.fn().mockResolvedValue(undefined);

jest.mock('./hooks/useProHubRefresh', () => ({
  useProHubRefresh: () => ({
    refreshing: false,
    onRefresh: mockOnRefresh,
  }),
}));

// ─── Helpers ──────────────────────────────────────────────────────────────────

const createPlusSubscription = (
  status: Subscription['status'],
  trialPeriodDays?: number,
  interval: Subscription['interval'] = RECURRING_INTERVALS.year,
): Subscription =>
  ({
    id: 'sub-plus',
    products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
    status,
    interval,
    ...(trialPeriodDays === undefined ? {} : { trialPeriodDays }),
  }) as Subscription;

const createState = ({
  status = SUBSCRIPTION_STATUSES.active,
  trialPeriodDays,
  subscriptions,
  privacyMode = false,
}: {
  status?: Subscription['status'];
  trialPeriodDays?: number;
  subscriptions?: Subscription[];
  privacyMode?: boolean;
} = {}): RootState =>
  ({
    engine: {
      backgroundState: {
        PreferencesController: {
          privacyMode,
        },
        SubscriptionController: {
          subscriptions: subscriptions ?? [
            createPlusSubscription(status, trialPeriodDays),
          ],
          trialedProducts:
            status === SUBSCRIPTION_STATUSES.trialing ||
            (trialPeriodDays ?? 0) > 0
              ? [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]
              : [],
        },
      },
    },
  }) as unknown as RootState;

const renderProHub = ({
  isTrialing = false,
  status,
  trialPeriodDays,
  subscriptions,
  privacyMode = false,
}: {
  isTrialing?: boolean;
  status?: Subscription['status'];
  trialPeriodDays?: number;
  subscriptions?: Subscription[];
  privacyMode?: boolean;
} = {}) =>
  render(
    <Provider
      store={configureStore(
        createState({
          status:
            status ??
            (isTrialing
              ? SUBSCRIPTION_STATUSES.trialing
              : SUBSCRIPTION_STATUSES.active),
          trialPeriodDays,
          subscriptions,
          privacyMode,
        }),
      )}
    >
      <ProHub />
    </Provider>,
  );

/**
 * Escapes all regex special characters so a plain string can be used
 * as a partial-match pattern inside toHaveTextContent().
 */
const toRegex = (s: string) =>
  new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

const TRADE_ALLOWANCE_ID_LIST = Object.values(TRADE_ALLOWANCE_IDS);

const ACTIVE_MEMBERSHIP_BANNER = getMembershipBannerModel(
  createPlusSubscription(SUBSCRIPTION_STATUSES.active),
);

// Interest totals are covered by mocking useMoneyPremiumAccountInterest,
// useMoneyAccountSinceInceptionInterest, and useMoneyPremiumVaultRate.
// Access and benefits still depend on the subscriptions query, so this
// screen test mocks those hooks. The banner model and the
// displayed-subscription selector have their own unit tests.

// ─── Suite ────────────────────────────────────────────────────────────────────

const globalWithDev = global as typeof global & { __DEV__: boolean };
const originalDev = globalWithDev.__DEV__;
const setDevBuild = (isDev: boolean): void => {
  globalWithDev.__DEV__ = isDev;
};

describe('ProHub', () => {
  afterEach(() => {
    setDevBuild(originalDev);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetHardwareTier.mockReturnValue('HIGH');
    mockUseNetworkTier.mockReturnValue('WIFI');
    mockGoBack = jest.fn();
    mockNavigate = jest.fn();
    mockResumeMembership = jest.fn();
    mockDismissResumedSheet = jest.fn();
    mockIsResuming = false;
    mockResumeErrorMessage = null;
    mockIsResumedSheetVisible = false;
    mockSubscriptionsSettled = undefined;
    mockUseMoneyAccountPlusAccess.mockReturnValue(
      MoneyAccountPlusAccess.Subscriber,
    );
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: MOCK_TRADE_ALLOWANCES,
      resetsOn: 'Sep 15',
      retry: jest.fn(),
      benefitsPaused: false,
      isRefreshing: false,
    });
    mockUseMoneyPremiumAccountInterest.mockReturnValue({
      sinceInceptionQuery: {
        data: { interest_earned_usd: '12.5' },
        isError: false,
      },
      sinceInceptionInterest: '+$12.50',
    } as ReturnType<typeof useMoneyPremiumAccountInterest>);
    mockUseMoneyAccountSinceInceptionInterest.mockReturnValue({
      data: undefined,
      isError: false,
    } as ReturnType<typeof useMoneyAccountSinceInceptionInterest>);
    mockUseMoneyPremiumVaultRate.mockReturnValue({
      vaultRateQuery: { data: undefined },
      rate: '0.041',
      ratePercent: 4.1,
      ratePercentFormatted: '4.1%',
    } as ReturnType<typeof useMoneyPremiumVaultRate>);
    mockUseMembershipBannerModel.mockReturnValue({
      model: ACTIVE_MEMBERSHIP_BANNER,
      subscription: undefined,
    });
    mockUseProHubCardEarnings.mockReturnValue({
      amount: '$0.00',
      isLoading: false,
    });
    mockUseMoneyAccountBalance.mockReturnValue({
      totalFiatFormatted: '$948.86',
      tokenTotal: new BigNumber('948.86'),
    } as ReturnType<typeof useMoneyAccountBalance>);
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [
        {
          address: '0x1',
          chainId: '0x1',
          fiat: { balance: 15435.48, currency: 'usd' },
        } as unknown as MoneyDepositAsset,
      ],
      isNoFeeToken: jest.fn(() => false),
    });
  });

  // ── Access guard ───────────────────────────────────────────────────────────

  describe('Access guard', () => {
    it('navigates back when Pro is disabled', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Disabled,
      );

      renderProHub();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('navigates back when there is no Plus membership', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Eligible,
      );

      renderProHub({ subscriptions: [] });

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('stays open while an entitlement refetch has not settled', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Subscriber,
      );
      mockSubscriptionsSettled = false;

      const { queryByTestId } = renderProHub({ subscriptions: [] });

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(queryByTestId(ProHubTestIds.HERO)).toBeNull();
    });

    it('stays open while Plus access is unresolved', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Unknown,
      );

      const { queryByTestId } = renderProHub({ subscriptions: [] });

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(queryByTestId(ProHubTestIds.HERO)).toBeNull();
    });

    it('hides the status pill in the header while the hub is pending', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Unknown,
      );

      const { getByTestId, queryByTestId } = renderProHub({
        subscriptions: [],
      });

      expect(getByTestId(ProHubTestIds.HEADER_ROOT)).toBeOnTheScreen();
      expect(queryByTestId(ProHubTestIds.MEMBERSHIP_STATUS_PILL)).toBeNull();
    });

    it.each([
      SUBSCRIPTION_STATUSES.pastDue,
      SUBSCRIPTION_STATUSES.awaitingFunds,
      SUBSCRIPTION_STATUSES.unpaid,
    ])('shows the hub for a %s plan while access is unresolved', (status) => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Unknown,
      );

      const { getByTestId } = renderProHub({
        subscriptions: [createPlusSubscription(status)],
      });

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(getByTestId(ProHubTestIds.HERO)).toBeOnTheScreen();
    });

    it('stays open for an entitled subscriber', () => {
      renderProHub();

      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('leaves when only a cached plan remains after access lapses', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Eligible,
      );
      mockUseMembershipBannerModel.mockReturnValue({
        model: {
          statusKind: MembershipStatusKind.Cancelled,
          statusKey: 'pro_hub.membership_status.cancelled',
        },
        subscription: { id: 'sub-last' } as Subscription,
      });

      const { queryByTestId } = renderProHub({
        subscriptions: [createPlusSubscription(SUBSCRIPTION_STATUSES.canceled)],
      });

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(queryByTestId(ProHubTestIds.HERO)).toBeNull();
    });

    it('stays open for a paused plan without an entitlement', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Eligible,
      );

      const { getByTestId } = renderProHub({
        subscriptions: [createPlusSubscription(SUBSCRIPTION_STATUSES.paused)],
      });

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(getByTestId(ProHubTestIds.HERO)).toBeOnTheScreen();
    });

    it.each([
      SUBSCRIPTION_STATUSES.incomplete,
      SUBSCRIPTION_STATUSES.incompleteExpired,
    ])('leaves when the Plus plan is %s', (status) => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Eligible,
      );

      const { queryByTestId } = renderProHub({
        subscriptions: [createPlusSubscription(status)],
      });

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(queryByTestId(ProHubTestIds.HERO)).toBeNull();
    });

    it('leaves when Pro is disabled even if a plan is still displayed', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Disabled,
      );
      mockUseMembershipBannerModel.mockReturnValue({
        model: {
          statusKind: MembershipStatusKind.Cancelled,
          statusKey: 'pro_hub.membership_status.cancelled',
        },
        subscription: { id: 'sub-last' } as Subscription,
      });

      const { queryByTestId } = renderProHub();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(queryByTestId(ProHubTestIds.HERO)).toBeNull();
    });

    it('does not render subscriber content without a membership', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Eligible,
      );

      const { queryByTestId } = renderProHub({ subscriptions: [] });

      expect(queryByTestId(ProHubTestIds.HERO)).toBeNull();
    });
  });

  // ── Rendering ──────────────────────────────────────────────────────────────

  describe('Rendering', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('renders the pro hub container', () => {
      const { getByTestId } = renderProHub();

      const container = getByTestId(ProHubTestIds.CONTAINER);

      expect(container).toBeOnTheScreen();
    });

    it('renders the title from i18n in the hero', () => {
      const { getByTestId } = renderProHub();

      const heroTitle = getByTestId(ProHubTestIds.HERO_TITLE);

      expect(heroTitle).toHaveTextContent(strings('pro_hub.title'));
    });

    it('marks the section titles as headings for screen readers', () => {
      const { getByTestId } = renderProHub();

      [
        ProHubTestIds.HERO_TITLE,
        ProHubTestIds.UNLOCK_MORE_VALUE_TITLE,
        ProHubTestIds.YOUR_BENEFITS_TITLE,
      ].forEach((testID) => {
        expect(getByTestId(testID).props.accessibilityRole).toBe('header');
      });
    });

    it('drops the banner gradient on a low-end device', () => {
      mockGetHardwareTier.mockReturnValue('LOW');
      const { UNSAFE_queryByProps } = renderProHub();

      expect(
        UNSAFE_queryByProps({ name: 'orange-card-background' }),
      ).toBeNull();
    });

    it('renders the membership status pill in the header', () => {
      const { getByTestId } = renderProHub();

      const header = getByTestId(ProHubTestIds.HEADER_ROOT);
      const pill = getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_PILL);

      expect(header).toContainElement(pill);
      expect(
        getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_LABEL),
      ).toHaveTextContent(strings('pro_hub.membership_status.active'));
    });

    it('shows the membership value with a leading plus in the hero', () => {
      const { getByTestId } = renderProHub();

      const heroValue = getByTestId(ProHubTestIds.HERO_VALUE);

      expect(heroValue).toHaveTextContent('+$12.50');
      expect(getByTestId(ProHubTestIds.HERO)).toHaveTextContent(
        strings('pro_hub.membership_value'),
        { exact: false },
      );
    });

    it('renders the header bar', () => {
      const { getByTestId } = renderProHub();

      const header = getByTestId(ProHubTestIds.HEADER_ROOT);

      expect(header).toBeOnTheScreen();
    });

    it('renders the back button in the header', () => {
      const { getByTestId } = renderProHub();

      const backButton = getByTestId(ProHubTestIds.BACK_BUTTON);

      expect(backButton).toBeOnTheScreen();
    });

    it('renders the manage plans icon button', () => {
      const { getByTestId } = renderProHub();

      const managePlansButton = getByTestId(ProHubTestIds.MANAGE_PLANS_BUTTON);

      expect(managePlansButton).toBeOnTheScreen();
    });

    it('renders the benefit rows and no banner for a membership without an alert', () => {
      const { getByTestId, queryByTestId } = renderProHub();

      const moneyRow = ProHubTestIds.BENEFIT_ROW('money');
      const cardRow = ProHubTestIds.BENEFIT_ROW('card');

      expect(queryByTestId(ProHubTestIds.MEMBERSHIP_BANNER)).toBeNull();
      expect(getByTestId(ProHubTestIds.YOUR_BENEFITS_TITLE)).toHaveTextContent(
        strings('pro_hub.your_benefits.title'),
      );
      expect(getByTestId(`${moneyRow}-title`)).toHaveTextContent(
        strings('pro_hub.your_benefits.money'),
      );
      expect(getByTestId(`${moneyRow}-header-label`)).toHaveTextContent(
        strings('pro_hub.your_benefits.apy', { apy: '4.1%' }),
      );
      expect(getByTestId(`${moneyRow}-used`)).toHaveTextContent('$948.86');
      expect(getByTestId(`${moneyRow}-trailing`)).toHaveTextContent(
        strings('pro_hub.your_benefits.earned', { amount: '+$12.50' }),
      );
      expect(getByTestId(`${cardRow}-title`)).toHaveTextContent(
        strings('pro_hub.your_benefits.card'),
      );
      expect(getByTestId(`${cardRow}-header-label`)).toHaveTextContent(
        strings('pro_hub.your_benefits.back', {
          rate: `${MOCK_PRO_HUB_STATS.musdBackRate}%`,
        }),
      );
      // Card earnings are zero, so no earned label shows.
      expect(queryByTestId(`${cardRow}-trailing`)).toBeNull();
    });

    it('renders the earned label on the card row when card cashback is positive', () => {
      mockUseProHubCardEarnings.mockReturnValue({
        amount: '$12.50',
        isLoading: false,
      });
      const { getByTestId } = renderProHub();

      const cardRow = ProHubTestIds.BENEFIT_ROW('card');
      expect(getByTestId(`${cardRow}-trailing`)).toHaveTextContent(
        strings('pro_hub.your_benefits.earned', { amount: '+$12.50' }),
      );
    });

    describe('remaining assets and earnings', () => {
      beforeEach(() => {
        setDevBuild(false);
      });

      it.each([
        { positions: [], amount: '+$1,232' },
        {
          positions: [{ current_value_usd: '400', current_apy: '0.0203' }],
          amount: '+$1,032',
        },
        { positions: undefined, amount: '+$626.68/y' },
      ])(
        'uses vault earnings and the unrounded APY: $amount',
        ({ positions, amount }) => {
          mockUseMoneyPremiumVaultRate.mockReturnValue({
            rate: '0.0406',
            ratePercent: 4.1,
            ratePercentFormatted: '4.1%',
            vaultRateQuery: { data: positions && { positions } },
          } as ReturnType<typeof useMoneyPremiumVaultRate>);
          mockUseMoneyAccountBalance.mockReturnValue({
            totalFiatFormatted: '$500.00',
            tokenTotal: new BigNumber(500),
          } as ReturnType<typeof useMoneyAccountBalance>);
          mockUseMembershipBannerModel.mockReturnValue({
            model: ACTIVE_MEMBERSHIP_BANNER,
            subscription: {
              ...createPlusSubscription(SUBSCRIPTION_STATUSES.active),
              products: [
                {
                  name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
                  currency: 'usd',
                  unitAmount: 5000,
                  unitDecimals: 2,
                },
              ],
            },
          });

          const { getByTestId } = renderProHub();

          expect(
            getByTestId(`${ProHubTestIds.MONEY_UPSELL}-amount`),
          ).toHaveTextContent(amount);
          expect(
            getByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-used`),
          ).toHaveTextContent('$500.00');
          expect(
            getByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-available`),
          ).toHaveTextContent(
            strings('pro_hub.member_pricing.available_currency', {
              amount: '$15,435.48',
            }),
          );
        },
      );

      it('shows yearly earnings when the subscription price is unavailable', () => {
        const { getByTestId } = renderProHub();

        // 4.1% of $15,435.48 = $632.85/y.
        expect(getByTestId(ProHubTestIds.MONEY_UPSELL)).toHaveTextContent(
          'You could earn +$632.85/y if you add your idle assets',
        );
      });

      it('opens the add money sheet when the money message is pressed', () => {
        const { getByTestId } = renderProHub();

        fireEvent.press(getByTestId(ProHubTestIds.MONEY_UPSELL));

        expect(mockNavigate).toHaveBeenCalledWith(Routes.PRO_HUB.MONEY_MODALS, {
          screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
        });
      });

      it('shows the add funds message without an available line when there are no deposit tokens and Money is empty', () => {
        mockUseMoneyDepositTokens.mockReturnValue({
          tokens: [],
          isNoFeeToken: jest.fn(() => false),
        });
        mockUseMoneyAccountBalance.mockReturnValue({
          totalFiatFormatted: '$0.00',
          tokenTotal: new BigNumber('0'),
        } as ReturnType<typeof useMoneyAccountBalance>);

        const { getByTestId, queryByTestId } = renderProHub();

        expect(getByTestId(ProHubTestIds.MONEY_UPSELL)).toHaveTextContent(
          strings('pro_hub.money_upsell.add_funds'),
        );
        expect(
          queryByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-available`),
        ).toBeNull();
      });

      it('hides the message and available line when there are no deposit tokens and Money is funded', () => {
        mockUseMoneyDepositTokens.mockReturnValue({
          tokens: [],
          isNoFeeToken: jest.fn(() => false),
        });

        const { queryByTestId } = renderProHub();

        expect(queryByTestId(ProHubTestIds.MONEY_UPSELL)).toBeNull();
        expect(
          queryByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-available`),
        ).toBeNull();
      });
    });

    it('hides the money message when the live APY is zero', () => {
      mockUseMoneyPremiumVaultRate.mockReturnValue({
        vaultRateQuery: { data: undefined },
        rate: '0',
        ratePercent: 0,
        ratePercentFormatted: '0%',
      } as ReturnType<typeof useMoneyPremiumVaultRate>);

      const { queryByTestId } = renderProHub();

      expect(queryByTestId(ProHubTestIds.MONEY_UPSELL)).toBeNull();
    });

    it('hides the money message while the live APY loads', () => {
      mockUseMoneyPremiumVaultRate.mockReturnValue({
        vaultRateQuery: { data: undefined },
        rate: undefined,
        ratePercent: undefined,
        ratePercentFormatted: undefined,
      } as unknown as ReturnType<typeof useMoneyPremiumVaultRate>);

      const { queryByTestId } = renderProHub();

      expect(queryByTestId(ProHubTestIds.MONEY_UPSELL)).toBeNull();
    });

    it('hides the money message and available balance while the balance loads', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: undefined,
        tokenTotal: undefined,
      } as ReturnType<typeof useMoneyAccountBalance>);

      const { queryByTestId } = renderProHub();

      expect(queryByTestId(ProHubTestIds.MONEY_UPSELL)).toBeNull();
      expect(
        queryByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-available`),
      ).toBeNull();
    });

    it('shows a placeholder, not $0.00, while the balance loads', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: undefined,
        lastKnownTotalFiatFormatted: undefined,
        tokenTotal: undefined,
      } as ReturnType<typeof useMoneyAccountBalance>);

      const { getByTestId } = renderProHub();

      expect(
        getByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-used`),
      ).toHaveTextContent('—');
    });

    it('shows the last known balance when the balance fetch fails', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: undefined,
        lastKnownTotalFiatFormatted: '$500.00',
        tokenTotal: undefined,
      } as ReturnType<typeof useMoneyAccountBalance>);

      const { getByTestId } = renderProHub();

      expect(
        getByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-used`),
      ).toHaveTextContent('$500.00');
    });

    it('shows $12,000 available on the card row for an annual plan', () => {
      const { getByTestId } = renderProHub();

      expect(
        getByTestId(`${ProHubTestIds.BENEFIT_ROW('card')}-used`),
      ).toHaveTextContent('$12,000 available');
    });

    it('shows $1,000 available on the card row for a monthly plan', () => {
      const { getByTestId } = renderProHub({
        subscriptions: [
          createPlusSubscription(
            SUBSCRIPTION_STATUSES.active,
            undefined,
            RECURRING_INTERVALS.month,
          ),
        ],
      });

      expect(
        getByTestId(`${ProHubTestIds.BENEFIT_ROW('card')}-used`),
      ).toHaveTextContent('$1,000 available');
    });

    it('shows an empty balance and the start earning label when there are no funds', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: '$0.00',
        tokenTotal: new BigNumber(0),
      } as ReturnType<typeof useMoneyAccountBalance>);
      mockUseMoneyAccountSinceInceptionInterest.mockReturnValue({
        data: undefined,
        isError: false,
      } as ReturnType<typeof useMoneyAccountSinceInceptionInterest>);
      mockUseMoneyPremiumAccountInterest.mockReturnValue({
        sinceInceptionQuery: { data: undefined },
        sinceInceptionInterest: '$0.00',
      } as ReturnType<typeof useMoneyPremiumAccountInterest>);

      const { getByTestId } = renderProHub();
      const moneyRow = ProHubTestIds.BENEFIT_ROW('money');

      expect(getByTestId(`${moneyRow}-used`)).toHaveTextContent('$0.00');
      expect(getByTestId(`${moneyRow}-trailing`)).toHaveTextContent(
        strings('pro_hub.money_card.start_earning'),
      );
    });

    it('shows a locked label on the card row while a provisional free trial is still funding', () => {
      const { getByTestId } = renderProHub({
        status: SUBSCRIPTION_STATUSES.provisional,
        trialPeriodDays: 14,
      });

      expect(
        getByTestId(`${ProHubTestIds.BENEFIT_ROW('card')}-trailing`),
      ).toHaveTextContent(strings('pro_hub.musd_back_locked'));
      expect(
        getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE_DESCRIPTION),
      ).toHaveTextContent(
        strings('pro_hub.unlock_more_value.trial_description'),
      );
    });

    it('shows a locked label on the card row during a free trial', () => {
      const { getByTestId } = renderProHub({ isTrialing: true });

      expect(
        getByTestId(`${ProHubTestIds.BENEFIT_ROW('card')}-trailing`),
      ).toHaveTextContent(strings('pro_hub.musd_back_locked'));
    });

    it('hides the start earning label while earnings are loading', () => {
      mockUseMoneyPremiumAccountInterest.mockReturnValue({
        sinceInceptionQuery: { data: undefined, isLoading: true },
        sinceInceptionInterest: '$0.00',
      } as ReturnType<typeof useMoneyPremiumAccountInterest>);

      const { queryByTestId } = renderProHub();

      expect(
        queryByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-trailing`),
      ).toBeNull();
    });

    it('shows the start earning label when funded and nothing is earned yet', () => {
      mockUseMoneyPremiumAccountInterest.mockReturnValue({
        sinceInceptionQuery: { data: undefined },
        sinceInceptionInterest: '$0.00',
      } as ReturnType<typeof useMoneyPremiumAccountInterest>);

      const { getByTestId } = renderProHub();

      expect(
        getByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-trailing`),
      ).toHaveTextContent(strings('pro_hub.money_card.start_earning'));
    });

    it('shows a placeholder APY and the start earning label while premium interest and vault rate are unavailable', () => {
      mockUseMoneyPremiumAccountInterest.mockReturnValue({
        sinceInceptionQuery: { data: undefined },
        sinceInceptionInterest: '$0.00',
      } as ReturnType<typeof useMoneyPremiumAccountInterest>);
      mockUseMoneyPremiumVaultRate.mockReturnValue({
        vaultRateQuery: { data: undefined },
        rate: undefined,
        ratePercent: undefined,
        ratePercentFormatted: undefined,
      } as ReturnType<typeof useMoneyPremiumVaultRate>);

      const { getByTestId, queryByTestId } = renderProHub();
      const moneyRow = ProHubTestIds.BENEFIT_ROW('money');

      expect(getByTestId(`${moneyRow}-header-label`)).toHaveTextContent(
        strings('pro_hub.your_benefits.apy', { apy: '—' }),
      );
      // A zero amount has nothing earned to show.
      expect(getByTestId(`${moneyRow}-trailing`)).toHaveTextContent(
        strings('pro_hub.money_card.start_earning'),
      );
      expect(getByTestId(ProHubTestIds.HERO_VALUE)).toHaveTextContent(
        /^\$0\.00$/,
      );
    });

    it('shows premium plus base interest on the hero and the money row', () => {
      mockUseMoneyAccountSinceInceptionInterest.mockReturnValue({
        data: { interest_earned_usd: '2.5' },
        isError: false,
      } as ReturnType<typeof useMoneyAccountSinceInceptionInterest>);

      const { getByTestId } = renderProHub();
      const moneyRow = ProHubTestIds.BENEFIT_ROW('money');

      expect(getByTestId(ProHubTestIds.HERO_VALUE)).toHaveTextContent(
        '+$15.00',
      );
      expect(getByTestId(`${moneyRow}-trailing`)).toHaveTextContent(
        strings('pro_hub.your_benefits.earned', { amount: '+$15.00' }),
      );
    });

    it('shows an em dash on the hero and no earned label when base-vault interest failed', () => {
      mockUseMoneyAccountSinceInceptionInterest.mockReturnValue({
        data: undefined,
        isError: true,
      } as ReturnType<typeof useMoneyAccountSinceInceptionInterest>);

      const { getByTestId, queryByTestId } = renderProHub();

      expect(getByTestId(ProHubTestIds.HERO_VALUE)).toHaveTextContent('—');
      expect(
        queryByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-trailing`),
      ).toBeNull();
    });

    it('renders an active plan without a membership alert', () => {
      const { queryByTestId } = renderProHub();

      expect(
        queryByTestId(
          ProHubTestIds.MEMBERSHIP_ALERT_BANNER(MembershipStatusKind.Overdue),
        ),
      ).toBeNull();
      expect(
        queryByTestId(
          ProHubTestIds.MEMBERSHIP_ALERT_BANNER(
            MembershipStatusKind.Deactivated,
          ),
        ),
      ).toBeNull();
    });

    it('opens a membership top-up for the shortfall when the overdue alert action is pressed', async () => {
      mockCheckMoneyAccountBalance.mockResolvedValueOnce({
        hasSufficientBalance: false,
        balance: '4989989',
        requiredBalance: '4990000',
      });
      const subscription: Subscription = {
        ...createPlusSubscription(
          SUBSCRIPTION_STATUSES.pastDue,
          undefined,
          RECURRING_INTERVALS.month,
        ),
        paymentMethod: {
          type: PAYMENT_TYPES.byCrypto,
          crypto: {
            payerAddress: '0x1111111111111111111111111111111111111111',
            chainId: '0x1',
            tokenSymbol: 'mUSD',
          },
        },
      };
      mockUseMembershipBannerModel.mockReturnValue({
        model: {
          statusKind: MembershipStatusKind.Overdue,
          statusKey: 'pro_hub.membership_status.overdue',
          iconColor: IconColor.ErrorDefault,
          alert: {
            severity: 'danger' as const,
            titleKey: 'pro_hub.membership_alert.payment_failed.title',
            descriptionKey:
              'pro_hub.membership_alert.payment_failed.description',
            actionKey: 'pro_hub.membership_alert.payment_failed.action',
            action: 'addFunds' as const,
          },
        },
        subscription,
      });

      const { getByTestId } = renderProHub();

      fireEvent.press(
        getByTestId(
          ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Overdue),
        ),
      );

      await waitFor(() => {
        expect(mockInitiateDeposit).toHaveBeenCalledWith({
          amount: '0.01',
          transactionType: TransactionType.membershipSubscription,
          forceBottomSheet: true,
        });
      });
    });

    it('opens the subscription flow when the renew action is pressed', () => {
      mockUseMembershipBannerModel.mockReturnValue({
        model: {
          statusKind: MembershipStatusKind.Cancelled,
          statusKey: 'pro_hub.membership_status.cancelled',
          alert: {
            severity: 'warning' as const,
            titleKey: 'pro_hub.membership_alert.cancelled.title',
            descriptionKey: 'pro_hub.membership_alert.cancelled.description',
            actionKey: 'pro_hub.membership_alert.cancelled.action',
            action: 'renew' as const,
          },
        },
        subscription: { id: 'sub-last' } as Subscription,
      });

      const { getByTestId } = renderProHub();

      fireEvent.press(
        getByTestId(
          ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Cancelled),
        ),
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PRO_SUBSCRIPTION.ROOT);
      expect(mockResumeMembership).not.toHaveBeenCalled();
    });

    it('resumes a pending cancellation instead of opening the subscription screen', () => {
      mockUseMembershipBannerModel.mockReturnValue({
        model: {
          statusKind: MembershipStatusKind.Active,
          statusKey: 'pro_hub.membership_status.active',
          alert: {
            severity: 'warning' as const,
            titleKey: 'pro_hub.membership_alert.cancelled.title',
            descriptionKey: 'pro_hub.membership_alert.cancelled.description',
            actionKey: 'pro_hub.membership.resume_membership',
            action: MembershipAlertAction.Resume,
          },
        },
        subscription: { id: 'sub-pending' } as Subscription,
      });

      const { getByTestId } = renderProHub();

      fireEvent.press(
        getByTestId(
          ProHubTestIds.MEMBERSHIP_ALERT_ACTION(MembershipStatusKind.Active),
        ),
      );

      expect(mockResumeMembership).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.PRO_SUBSCRIPTION.ROOT,
      );
    });

    it('shows the resume confirmation sheet when visible and closes it on Let’s go', () => {
      mockIsResumedSheetVisible = true;
      const { getByTestId } = renderProHub();

      expect(getByTestId(ResumeMembershipSheetTestIds.TITLE)).toHaveTextContent(
        strings('pro_hub.membership.resume_sheet.title'),
      );

      fireEvent.press(getByTestId(ResumeMembershipSheetTestIds.BUTTON));

      expect(mockDismissResumedSheet).toHaveBeenCalledTimes(1);
    });

    it('announces resume and shows the failure on the banner', () => {
      const announceSpy = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      mockIsResuming = true;
      mockResumeErrorMessage = strings('pro_hub.membership.resume_failed');
      mockUseMembershipBannerModel.mockReturnValue({
        model: {
          statusKind: MembershipStatusKind.Active,
          statusKey: 'pro_hub.membership_status.active',
          alert: {
            severity: 'warning' as const,
            titleKey: 'pro_hub.membership_alert.cancelled.title',
            actionKey: 'pro_hub.membership.resume_membership',
            action: MembershipAlertAction.Resume,
          },
        },
        subscription: { id: 'sub-pending' } as Subscription,
      });

      const { getByTestId } = renderProHub();

      expect(announceSpy).toHaveBeenCalledWith(
        strings('pro_hub.membership.resume_in_progress'),
      );
      expect(announceSpy).toHaveBeenCalledWith(
        strings('pro_hub.membership.resume_failed'),
      );
      expect(
        getByTestId(ProHubTestIds.MEMBERSHIP_RESUME_ERROR),
      ).toHaveTextContent(strings('pro_hub.membership.resume_failed'));
    });

    it('renders the unlock more value section with copy and action', () => {
      const { getByTestId } = renderProHub();

      const section = getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE);
      const rate = `${MOCK_PRO_HUB_STATS.musdBackRate}%`;

      expect(section).toBeOnTheScreen();
      expect(
        getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE_TITLE),
      ).toHaveTextContent(strings('pro_hub.unlock_more_value.title'));
      expect(
        getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE_DESCRIPTION),
      ).toHaveTextContent(
        strings('pro_hub.unlock_more_value.description', { rate }),
      );
      expect(getByTestId(ProHubTestIds.GET_CARD_BUTTON)).toHaveTextContent(
        strings('pro_hub.unlock_more_value.cta', { rate }),
      );
    });

    describe('on a monthly plan', () => {
      const monthlySubscription = (status: Subscription['status']) => [
        createPlusSubscription(status, undefined, RECURRING_INTERVALS.month),
      ];

      it('hides the unlock more value section in a production build', () => {
        setDevBuild(false);

        const { queryByTestId } = renderProHub({
          subscriptions: monthlySubscription(SUBSCRIPTION_STATUSES.active),
        });

        expect(queryByTestId(ProHubTestIds.UNLOCK_MORE_VALUE)).toBeNull();
        expect(queryByTestId(ProHubTestIds.UNLOCK_MORE_VALUE_TITLE)).toBeNull();
      });

      it('hides the unlock more value section for a free trial in a production build', () => {
        setDevBuild(false);

        const { queryByTestId } = renderProHub({
          subscriptions: monthlySubscription(SUBSCRIPTION_STATUSES.trialing),
        });

        expect(queryByTestId(ProHubTestIds.UNLOCK_MORE_VALUE)).toBeNull();
      });

      it('shows the unlock more value section in a dev build', () => {
        setDevBuild(true);

        const { getByTestId } = renderProHub({
          subscriptions: monthlySubscription(SUBSCRIPTION_STATUSES.active),
        });

        expect(getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE)).toBeOnTheScreen();
      });
    });

    it('renders the member pricing rows', () => {
      const { getByTestId } = renderProHub();

      const section = getByTestId(MemberPricingOnTradesTestIds.SECTION);

      expect(section).toBeOnTheScreen();

      TRADE_ALLOWANCE_ID_LIST.forEach((id) => {
        const row = getByTestId(MemberPricingOnTradesTestIds.ROW(id));
        const progress = getByTestId(MemberPricingOnTradesTestIds.PROGRESS(id));

        expect(row).toBeOnTheScreen();
        expect(progress).toBeOnTheScreen();
        expect(row).toHaveTextContent(
          toRegex(strings(`pro_hub.member_pricing.${id}.label`)),
        );
      });
    });

    it('renders next payment text and manage plan button', () => {
      const { getByTestId } = renderProHub();

      expect(
        getByTestId(ProHubTestIds.ALSO_INCLUDED_SECTION),
      ).toBeOnTheScreen();

      ALSO_INCLUDED_ITEMS.forEach((item) => {
        const row = getByTestId(ProHubTestIds.ALSO_INCLUDED_ROW(item.id));

        expect(row).toBeOnTheScreen();
        expect(row).toHaveTextContent(toRegex(strings(item.titleKey)));
      });

      expect(getByTestId(ProHubTestIds.DISCLAIMER_TEXT)).toHaveTextContent(
        strings('pro_hub.also_included.disclaimer'),
      );
      expect(getByTestId(ProHubTestIds.MANAGE_BUTTON)).toHaveTextContent(
        strings('pro_hub.manage_membership'),
      );
    });
  });

  // ── Pull to refresh ───────────────────────────────────────────────────────

  describe('pull to refresh', () => {
    it('reloads the hub data when the user pulls the content down', () => {
      const { UNSAFE_getByType } = renderProHub();

      UNSAFE_getByType(PullToRefresh).props.onRefresh();

      expect(mockOnRefresh).toHaveBeenCalledTimes(1);
    });

    it('sends no request when there is no network', () => {
      mockUseNetworkTier.mockReturnValue('NONE');
      const { UNSAFE_getByType } = renderProHub();

      UNSAFE_getByType(PullToRefresh).props.onRefresh();

      expect(mockOnRefresh).not.toHaveBeenCalled();
    });

    it('reloads the hub data when the network tier is unknown', () => {
      mockUseNetworkTier.mockReturnValue(null);
      const { UNSAFE_getByType } = renderProHub();

      UNSAFE_getByType(PullToRefresh).props.onRefresh();

      expect(mockOnRefresh).toHaveBeenCalledTimes(1);
    });
  });

  // ── Back button ───────────────────────────────────────────────────────────

  describe('back button', () => {
    it('calls navigation.goBack when pressed', () => {
      const { getByTestId } = renderProHub();

      fireEvent.press(getByTestId(ProHubTestIds.BACK_BUTTON));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('does not call navigation.goBack on initial render', () => {
      renderProHub();

      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  // ── Navigation ───────────────────────────────────────────────────────────

  describe('navigation', () => {
    it('navigates to Membership when manage membership is pressed', () => {
      const { getByTestId } = renderProHub();

      fireEvent.press(getByTestId(ProHubTestIds.MANAGE_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PRO_HUB.MEMBERSHIP);
    });

    it('navigates to Membership when manage plans icon is pressed', () => {
      const { getByTestId } = renderProHub();

      fireEvent.press(getByTestId(ProHubTestIds.MANAGE_PLANS_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PRO_HUB.MEMBERSHIP);
    });

    it('navigates to Card when the get card button is pressed', () => {
      const { getByTestId } = renderProHub();

      fireEvent.press(getByTestId(ProHubTestIds.GET_CARD_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.ONBOARDING.HOME_NAV,
        { screen: Routes.CARD.ROOT },
        { pop: true },
      );
    });

    it('shows unlock copy and does not navigate when the button is pressed during a free trial', () => {
      const { getByTestId } = renderProHub({ isTrialing: true });

      const button = getByTestId(ProHubTestIds.GET_CARD_BUTTON);

      expect(
        getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE_DESCRIPTION),
      ).toHaveTextContent(
        strings('pro_hub.unlock_more_value.trial_description'),
      );
      expect(button.props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true }),
      );

      fireEvent.press(button);

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not navigate on initial render', () => {
      renderProHub();

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it.each([
      [
        'membership value row',
        ProHubTestIds.HERO_VALUE_LINK,
        Routes.PRO_HUB.MEMBERSHIP_VALUE,
      ],
      [
        'Money benefit row',
        `${ProHubTestIds.BENEFIT_ROW('money')}-link`,
        Routes.PRO_HUB.MONEY_EARNINGS,
      ],
      [
        'Card benefit row',
        `${ProHubTestIds.BENEFIT_ROW('card')}-link`,
        Routes.PRO_HUB.CARD_EARNINGS,
      ],
      [
        'Swaps allowance row',
        MemberPricingOnTradesTestIds.ROW_LINK('swaps'),
        Routes.PRO_HUB.SWAPS_EARNINGS,
      ],
      [
        'Perps allowance row',
        MemberPricingOnTradesTestIds.ROW_LINK('perps'),
        Routes.PRO_HUB.PERPS_EARNINGS,
      ],
      [
        'Predict allowance row',
        MemberPricingOnTradesTestIds.ROW_LINK('predict'),
        Routes.PRO_HUB.PREDICT_EARNINGS,
      ],
      [
        'Transaction protection row',
        ProHubTestIds.ALSO_INCLUDED_ROW('transaction_protection'),
        Routes.PRO_HUB.TRANSACTION_PROTECTION,
      ],
      [
        'Priority support row',
        ProHubTestIds.ALSO_INCLUDED_ROW('priority_support'),
        Routes.PRO_HUB.PRIORITY_SUPPORT,
      ],
    ])('opens its detail screen from the %s', (_name, testId, route) => {
      const { getByTestId } = renderProHub();

      fireEvent.press(getByTestId(testId));

      expect(mockNavigate).toHaveBeenCalledWith(route);
    });
  });

  it('masks the hero, Money card balance, earned label, available amount, and upsell amount in privacy mode', () => {
    const { getByTestId } = renderProHub({ privacyMode: true });

    expect(getByTestId(ProHubTestIds.HERO_VALUE)).not.toHaveTextContent(
      '+$12.50',
    );
    expect(
      getByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-trailing`),
    ).not.toHaveTextContent('+$12.50');
    expect(
      getByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-used`),
    ).not.toHaveTextContent('$');
    expect(
      getByTestId(`${ProHubTestIds.BENEFIT_ROW('money')}-available`),
    ).not.toHaveTextContent('$15,435.48 available');
    expect(
      getByTestId(`${ProHubTestIds.MONEY_UPSELL}-amount`),
    ).not.toHaveTextContent(/\$/);
  });
});
