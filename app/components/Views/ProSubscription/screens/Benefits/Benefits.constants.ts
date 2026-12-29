export const PLAN_IDS = {
  annual: 'annual',
  monthly: 'monthly',
} as const;

export type PlanId = (typeof PLAN_IDS)[keyof typeof PLAN_IDS];

export interface PlanOption {
  /** Unique key — matches the `membership.plans` i18n namespace segment. */
  id: PlanId;
  /** i18n key passed to `strings()` for the plan label. */
  label: string;
  /** i18n key passed to `strings()` for the plan price. Supports `{{price}}`. */
  price: string;
  /** i18n key passed to `strings()` for the CTA button label. */
  ctaLabel: string;
}

/**
 * Copy shown on the annual card only, and only when the annual plan actually
 * saves money against twelve monthly payments.
 */
export const ANNUAL_SAVINGS_COPY = {
  /** i18n key for the equivalent monthly price. Supports `{{price}}`. */
  subPrice: 'pro_subscription.plans.annual.sub_price',
  /** i18n key for the savings badge. */
  savingsBadge: 'pro_subscription.plans.annual.badge',
};

export const PLANS: PlanOption[] = [
  {
    id: PLAN_IDS.annual,
    label: 'pro_subscription.plans.annual.label',
    price: 'pro_subscription.plans.annual.price',
    ctaLabel: 'pro_subscription.plans.annual.cta',
  },
  {
    id: PLAN_IDS.monthly,
    label: 'pro_subscription.plans.monthly.label',
    price: 'pro_subscription.plans.monthly.price',
    ctaLabel: 'pro_subscription.plans.monthly.cta',
  },
];

export const DEFAULT_PLAN: PlanId = PLAN_IDS.annual;

/** Brand lime used for the splash checks and the selected plan radio. */
// Figma brand lime; the design system has no token for it.
// eslint-disable-next-line @metamask/design-tokens/color-no-hex
export const ORANGE_LIME = '#B9F302';

export interface SplashBenefit {
  id: string;
  /** i18n key for the row title. */
  title: string;
  /** i18n key for the row description. */
  body: string;
}

export const SPLASH_BENEFITS: SplashBenefit[] = [
  {
    id: 'rate',
    title: 'pro_subscription.splash.benefits.rate.title',
    body: 'pro_subscription.splash.benefits.rate.body',
  },
  {
    id: 'usd_back',
    title: 'pro_subscription.splash.benefits.usd_back.title',
    body: 'pro_subscription.splash.benefits.usd_back.body',
  },
  {
    id: 'pricing',
    title: 'pro_subscription.splash.benefits.pricing.title',
    body: 'pro_subscription.splash.benefits.pricing.body',
  },
  {
    id: 'protection',
    title: 'pro_subscription.splash.benefits.protection.title',
    body: 'pro_subscription.splash.benefits.protection.body',
  },
  {
    id: 'card',
    title: 'pro_subscription.splash.benefits.card.title',
    body: 'pro_subscription.splash.benefits.card.body',
  },
  {
    id: 'support',
    title: 'pro_subscription.splash.benefits.support.title',
    body: 'pro_subscription.splash.benefits.support.body',
  },
];
