export const USDC_DECIMALS = 6;

/** Timings driving the purchase and sale workflows (ms). */
export const PACK_PARTNER_TIMINGS = {
  /** `openPack` polling while the payment webhook is pending. */
  OPEN_POLL_INTERVAL: 1_500,
  OPEN_POLL_ATTEMPTS: 30,
} as const;
