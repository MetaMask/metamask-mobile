/** Rarity tiers, from most to least common. */
export const PACK_PARTNER_RARITIES = [
  'common',
  'uncommon',
  'rare',
  'epic',
] as const;

export const USDC_DECIMALS = 6;

/** Timings driving the purchase and sale workflows (ms). */
export const PACK_PARTNER_TIMINGS = {
  /** `openPack` polling while the payment webhook is pending. */
  OPEN_POLL_INTERVAL: 1_500,
  OPEN_POLL_ATTEMPTS: 30,
} as const;

/**
 * Product cap, shared by purchase review and provider/API validation (GAC-77:
 * "Max = 20"). Every presigned transaction of a purchase must be signed and
 * submitted before its blockhash expires; lower it if a batch of 20 cannot
 * settle in time.
 */
export const MAX_MULTIPACK_COUNT = 20;
