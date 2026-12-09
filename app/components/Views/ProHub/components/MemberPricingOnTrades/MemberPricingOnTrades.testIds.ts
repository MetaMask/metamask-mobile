import type { TradeAllowanceItem } from '../../ProHub.constants';

export const MemberPricingOnTradesTestIds = {
  SECTION: 'pro-hub-member-pricing-section',
  LOADING_SKELETON: 'pro-hub-member-pricing-loading-skeleton',
  ERROR: 'pro-hub-member-pricing-error',
  PENDING: 'pro-hub-member-pricing-pending',
  UNAVAILABLE: 'pro-hub-member-pricing-unavailable',
  PAUSED: 'pro-hub-member-pricing-paused',
  RETRY_BUTTON: 'pro-hub-member-pricing-retry-button',
  ROW: (id: TradeAllowanceItem['id']) => `pro-hub-member-pricing-row-${id}`,
  ROW_LINK: (id: TradeAllowanceItem['id']) =>
    `pro-hub-member-pricing-row-link-${id}`,
  VALUE: (id: TradeAllowanceItem['id']) => `pro-hub-member-pricing-value-${id}`,
  PROGRESS: (id: TradeAllowanceItem['id']) =>
    `pro-hub-member-pricing-progress-${id}`,
  PROGRESS_FILL: (id: TradeAllowanceItem['id']) =>
    `pro-hub-member-pricing-progress-fill-${id}`,
} as const;
