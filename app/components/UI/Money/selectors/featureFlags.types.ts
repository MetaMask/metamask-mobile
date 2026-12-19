export interface MoneyVaultApyRemoteConfig {
  /** Used when serviceApy is undefined (third-party outage). */
  vaultApyFallback: number | undefined;
  /** When configured, always shown instead of serviceApy. */
  vaultApyOverride: number | undefined;
  /** Used for entitled users when the premium rate is undefined. */
  premiumVaultApyFallback?: number;
  /** When configured, always shown to entitled users instead of the premium rate. */
  premiumVaultApyOverride?: number;
}

export interface MoneyEarningsTabVisibility {
  earnings: boolean;
  apy: boolean;
  allocation: boolean;
}

export interface MoneyEarningsTabVisibilityConfig {
  standard: MoneyEarningsTabVisibility;
  premium: MoneyEarningsTabVisibility;
}
