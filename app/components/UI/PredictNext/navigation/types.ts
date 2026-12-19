import type {
  PredictEntityId,
  PredictFeedKey,
  PredictVenueId,
  PredictOutcomeSide,
} from '../types';
import type { FeedScreenId } from './feedScreens';

interface BuySelection {
  marketId: PredictEntityId;
  side: PredictOutcomeSide;
}

export interface PredictNextEventParams {
  resumeBuy?: BuySelection;
  venueId: PredictVenueId;
  eventId: PredictEntityId;
  titleSnapshot: string;
}

export type PredictPortfolioTab = 'positions' | 'activity';

export interface PredictNextPortfolioParams {
  venueId: PredictVenueId;
  initialTab?: PredictPortfolioTab;
}

export interface PredictNextFeedParams {
  venueId: PredictVenueId;
  feedScreenId: FeedScreenId;
  selectedTabId?: string;
  /** The Feed key of the Home Category chip that opened the screen. */
  categoryFeedId?: PredictFeedKey;
}

export interface PredictNextSearchParams {
  venueId: PredictVenueId;
}

export interface PredictNextDepositParams {
  venueId: PredictVenueId;
  /** Add funds fell back here. A new production payment must use MetaMask Pay. */
  payFallback?: boolean;
  /** Where the deposit was opened, for analytics. Absent: Home's Add funds. */
  sourceSurface?: 'home_add_funds' | 'order_insufficient_balance';
}

export interface PredictNextWithdrawParams {
  venueId: PredictVenueId;
}

export interface PredictNextKalshiOnboardingParams {
  returnTo?: Omit<PredictNextEventParams, 'resumeBuy'> & BuySelection;
  /**
   * Go straight to SumSub when kyc-api is on a SumSub `retry`, instead of the
   * retry screen that lists what to redo. A multi-group retry (the list
   * screen) and every other step ignore it.
   */
  skipRetryScreen?: boolean;
}

// ParamListBase requires a type alias.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PredictNextStackParamList = {
  PredictNextHome: undefined;
  PredictNextFeed: PredictNextFeedParams;
  PredictNextEvent: PredictNextEventParams;
  PredictNextPortfolio: PredictNextPortfolioParams;
  PredictNextSearch: PredictNextSearchParams;
  PredictNextKalshiOnboarding: PredictNextKalshiOnboardingParams | undefined;
  PredictNextKalshiStepUp: undefined;
  PredictNextDeposit: PredictNextDepositParams;
  PredictNextWithdraw: PredictNextWithdrawParams;
  Confirmations: undefined;
  ConfirmationPayWithModal: undefined;
  ConfirmationPayWithBottomSheet: undefined;
};
