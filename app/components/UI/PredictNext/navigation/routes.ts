export const PredictNextRoutes = {
  HOME: 'PredictNextHome',
  FEED: 'PredictNextFeed',
  EVENT: 'PredictNextEvent',
  PORTFOLIO: 'PredictNextPortfolio',
  SEARCH: 'PredictNextSearch',
  /** Kalshi onboarding through VendorOnboardingController. */
  KALSHI_ONBOARDING: 'PredictNextKalshiOnboarding',
  /** A refused funding call that needs another Kalshi identity check. */
  KALSHI_STEP_UP: 'PredictNextKalshiStepUp',
  DEPOSIT: 'PredictNextDeposit',
  WITHDRAW: 'PredictNextWithdraw',
} as const;
