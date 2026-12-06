import { IconName } from '@metamask/design-system-react-native';

export interface ProHubStats {
  /** Formatted currency string for lifetime Pro earnings. */
  lifetimeEarnings: string;
  /** Formatted currency string for Money balance earnings. */
  moneyBalance: string;
  /** Annual percentage yield earned on the Money balance, as a percentage. */
  moneyBalanceApy: number;
  /** Formatted currency string for mUSD back earnings. */
  musdBack: string;
  /** Share of spend returned as mUSD, as a percentage. */
  musdBackRate: number;
}

export interface AlsoIncludedItem {
  id: string;
  iconName: IconName;
  titleKey: string;
}

// TODO: replace with real API data once the membership endpoint is available.
export const MOCK_PRO_HUB_STATS: ProHubStats = {
  lifetimeEarnings: '$86.42',
  moneyBalance: '+$48.92',
  moneyBalanceApy: 7,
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
  },
  {
    id: 'priority_support',
    iconName: IconName.Messages,
    titleKey: 'pro_hub.also_included.priority_support.title',
  },
];

export const TRADE_ALLOWANCE_IDS = {
  SWAPS: 'swaps',
  PERPS: 'perps',
  PREDICT: 'predict',
} as const;

export type TradeAllowanceId =
  (typeof TRADE_ALLOWANCE_IDS)[keyof typeof TRADE_ALLOWANCE_IDS];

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
