import { IconName } from '@metamask/design-system-react-native';
import Routes from '../../../constants/navigation/Routes';

export interface ProHubStats {
  /** Formatted currency string for lifetime Pro earnings. */
  lifetimeEarnings: string;
  /** Formatted currency string for Money balance earnings. */
  moneyBalance: string;
  /** Formatted currency string for mUSD back earnings. */
  musdBack: string;
  /** Share of spend returned as mUSD, as a percentage. */
  musdBackRate: number;
}

/** Pro Hub detail screens that a row or an arrow opens. */
export type ProHubDetailRoute =
  | typeof Routes.PRO_HUB.MEMBERSHIP_VALUE
  | typeof Routes.PRO_HUB.MONEY_EARNINGS
  | typeof Routes.PRO_HUB.CARD_EARNINGS
  | typeof Routes.PRO_HUB.SWAPS_EARNINGS
  | typeof Routes.PRO_HUB.PREDICT_EARNINGS
  | typeof Routes.PRO_HUB.PERPS_EARNINGS
  | typeof Routes.PRO_HUB.PRIORITY_SUPPORT
  | typeof Routes.PRO_HUB.TRANSACTION_PROTECTION;

export interface AlsoIncludedItem {
  id: string;
  iconName: IconName;
  titleKey: string;
  route: ProHubDetailRoute;
}

// TODO: replace with real API data once the membership endpoint is available.
export const MOCK_PRO_HUB_STATS: ProHubStats = {
  lifetimeEarnings: '$86.42',
  moneyBalance: '+$48.92',
  musdBack: '$0.00',
  musdBackRate: 3,
};

// TODO: replace with real data. The price comes from the plan. The stablecoin
// amount is what the user holds outside the Money account.
export const MOCK_MONEY_UPSELL = {
  /** Annual membership price in USD. At 7% APY the break-even is $885. */
  membershipAnnualPrice: 61.95,
  /** APY used when the live vault APY is missing or zero. */
  fallbackApyPercent: 7,
  /** Stablecoins held in other wallets, in USD. */
  stablecoinsElsewhere: 15435.48,
} as const;

// TODO: replace with real data once the membership endpoint reports savings
// by product. Money comes from the live interest query. Card uses the same
// mock as the hub row.
export const MOCK_BENEFIT_EARNINGS = {
  card: MOCK_PRO_HUB_STATS.musdBack,
  swaps: '$0.00',
  perps: '$0.00',
  predict: '$0.00',
} as const;

// TODO: replace with real data. Interest earned this month on Money, and card
// spend so far this year in USD.
export const MOCK_BENEFIT_DETAILS = {
  moneyEarnedThisMonth: '$12.40',
  cardSpendThisYear: 60.48,
} as const;

/** Standard Money rate that members beat, as a percentage. */
export const MONEY_STANDARD_APY_PERCENT = 4;

// TODO: replace with the real extension download page once it is confirmed.
export const METAMASK_EXTENSION_DOWNLOAD_URL = 'https://metamask.io/download/';

/** Card spend that earns cashback, in USD, by billing interval. */
export const CARD_SPEND_ALLOWANCE_USD = {
  monthly: 1000,
  annual: 12000,
} as const;

export const ALSO_INCLUDED_ITEMS: AlsoIncludedItem[] = [
  {
    id: 'transaction_protection',
    iconName: IconName.SecurityTick,
    titleKey: 'pro_hub.also_included.transaction_protection.title',
    route: Routes.PRO_HUB.TRANSACTION_PROTECTION,
  },
  {
    id: 'priority_support',
    iconName: IconName.Messages,
    titleKey: 'pro_hub.also_included.priority_support.title',
    route: Routes.PRO_HUB.PRIORITY_SUPPORT,
  },
];

export const TRADE_ALLOWANCE_IDS = {
  SWAPS: 'swaps',
  PERPS: 'perps',
  PREDICT: 'predict',
} as const;

export type TradeAllowanceId =
  (typeof TRADE_ALLOWANCE_IDS)[keyof typeof TRADE_ALLOWANCE_IDS];

export const TRADE_ALLOWANCE_ROUTES: Record<
  TradeAllowanceId,
  ProHubDetailRoute
> = {
  [TRADE_ALLOWANCE_IDS.SWAPS]: Routes.PRO_HUB.SWAPS_EARNINGS,
  [TRADE_ALLOWANCE_IDS.PERPS]: Routes.PRO_HUB.PERPS_EARNINGS,
  [TRADE_ALLOWANCE_IDS.PREDICT]: Routes.PRO_HUB.PREDICT_EARNINGS,
};

export const TRADE_ALLOWANCE_KINDS = {
  CURRENCY: 'currency',
  COUNT: 'count',
} as const;

export type TradeAllowanceKind =
  (typeof TRADE_ALLOWANCE_KINDS)[keyof typeof TRADE_ALLOWANCE_KINDS];

export interface TradeAllowanceItem {
  id: TradeAllowanceId;
  used: number;
  allowance: number;
  kind: TradeAllowanceKind;
  /**
   * When true, the period cap is spent even if used/allowance would otherwise
   * compute a 0% bar (missing consumed with remaining 0).
   */
  exhausted?: boolean;
}

// TODO: replace with real API data once the membership endpoint is available.
export const MOCK_TRADE_ALLOWANCES: TradeAllowanceItem[] = [
  {
    id: TRADE_ALLOWANCE_IDS.SWAPS,
    used: 310,
    allowance: 500,
    kind: TRADE_ALLOWANCE_KINDS.CURRENCY,
  },
  {
    id: TRADE_ALLOWANCE_IDS.PERPS,
    used: 240,
    allowance: 1000,
    kind: TRADE_ALLOWANCE_KINDS.CURRENCY,
  },
  {
    id: TRADE_ALLOWANCE_IDS.PREDICT,
    used: 0,
    allowance: 1,
    kind: TRADE_ALLOWANCE_KINDS.COUNT,
  },
];
