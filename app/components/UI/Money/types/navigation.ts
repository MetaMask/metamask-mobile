import type { NavigatorScreenParams } from '@react-navigation/native';
import type { BankWithdrawStackParamList } from '../Views/MoneyBankWithdraw/routes';
import type { Hex } from '@metamask/utils';
import type {
  AccountsApiActivity,
  NeobankBankTransferActivity,
} from './moneyActivity';
import type { CardTransaction } from '../../../../core/Engine/controllers/card-controller/provider-types';
import type {
  ConfirmationLaunchSource,
  ConfirmationParams,
} from '../../../Views/confirmations/components/confirm/confirm-component';
import type { NavigationAnalyticsRouteParams } from '../../../../util/analytics/navigationAnalyticsAttribution';
import type { MoneyAccountDepositIntent } from '../utils/moneyAccountDepositIntent';
import type { MoneyVaultStatus } from '../utils/moneyVaultState';

export enum MoneyPostOnboardingRedirectType {
  DEPOSIT = 'deposit',
  /** Return to Card after the Money account exists. */
  CARD = 'card',
  /** Return to the screen that opened the splash, such as the MM Pay confirmation. */
  BACK = 'back',
}

/** Card screen to open after the Money splash when the redirect type is CARD. */
export type MoneyCardReturnScreen = 'authentication' | 'onboarding';

export type MoneyEarningsTab = 'earnings' | 'apy' | 'allocation';

export interface MoneyPreferredPaymentToken {
  address: Hex;
  chainId: Hex;
}

export const MoneyDepositTokenType = {
  ATOKEN: 'atoken',
} as const;

export interface MoneyDepositDeeplinkParams {
  tokenType?: string;
}

export type MoneyPostOnboardingRedirect =
  | {
      type: MoneyPostOnboardingRedirectType.DEPOSIT;
      preferredPaymentToken?: MoneyPreferredPaymentToken;
      autoSelectFiatPayment?: boolean;
      intent?: MoneyAccountDepositIntent;
      launchedFrom?: ConfirmationLaunchSource;
    }
  | {
      type: MoneyPostOnboardingRedirectType.CARD;
      cardScreen: MoneyCardReturnScreen;
    }
  | {
      type: MoneyPostOnboardingRedirectType.BACK;
    };

export interface MoneySplashParams extends NavigationAnalyticsRouteParams {
  postOnboardingRedirect?: MoneyPostOnboardingRedirect;
  /** Opens the splash as a read-only explainer: no CTA, no FAQ, and it does not mark the splash as seen. */
  infoMode?: boolean;
}

export interface MoneyHomeParams extends NavigationAnalyticsRouteParams {
  /**
   * Renders a back button on Money home. Set when the Money stack is pushed
   * over the stack that opened it (e.g. a Rewards campaign) instead of being
   * shown as the Money tab, where there is nothing to go back to.
   */
  showBackButton?: boolean;
  /**
   * What opened this Money home. Kept separate from `showBackButton`, which
   * only says a stack sits underneath and not whose it is. Forwarded to Add
   * Money so a further deposit lands back here rather than on the Money tab.
   */
  launchedFrom?: ConfirmationLaunchSource;
}

/**
 * Param list for screens inside the Money tab stack (`MoneyTabScreenStack`).
 */
// ParamListBase requires `type`; `interface` cannot satisfy it.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type MoneyScreensStackParamList = {
  MoneyHome: MoneyHomeParams | undefined;
  MoneyHowItWorks: undefined;
};

/**
 * Param list for screens inside the Money confirmation stack
 * (`MoneyConfirmationScreenStack`). Deposit/withdraw navigate here via
 * `useConfirmNavigation()` with `ConfirmationParams`.
 */
// ParamListBase requires `type`; `interface` cannot satisfy it.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type MoneyConfirmationsNavigationParamList = {
  Confirmations: ConfirmationParams | undefined;
};

export interface MoneyAddMoneySheetParams {
  /**
   * Forwarded to the deposit confirmation so it can land somewhere other than
   * the Money tab. Unset for the sheet's usual entry points on Money home.
   */
  launchedFrom?: ConfirmationLaunchSource;
}

export type MoneyTooltipSheetVariant =
  | 'platform'
  | 'performance'
  | 'incentives';

export interface MoneyTooltipSheetParams {
  variant: MoneyTooltipSheetVariant;
}

/**
 * Param list for screens inside the Money modal stack (`MoneyModalStack`).
 */
// ParamListBase requires `type`; `interface` cannot satisfy it.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type MoneyModalsNavigationParamList = {
  MoneyAddMoneySheet: MoneyAddMoneySheetParams | undefined;
  MoneyMoreSheet: undefined;
  MoneyTransferSheet: undefined;
  MoneyApyInfoSheet: {
    apy?: number;
    vaultStatus?: MoneyVaultStatus;
  };
  MoneyEstimatedBalanceSheet: {
    depositAmountFiat: string;
    projectedAmountFiat: string;
    apy?: number;
  };
  MoneyEarningsInfoSheet: { variant: 'monthly' | 'lifetime' };
  MoneyBalanceInfoSheet: undefined;
  MoneyLinkCardSheet: { entrypoint?: string } | undefined;
  MoneyEarnCryptoInfoSheet: { showMoneyHomeCta?: boolean } | undefined;
  MoneyTooltipSheet: MoneyTooltipSheetParams;
  MoneyGeoBlockSheet: undefined;
  MoneyMfaPromptSheet: undefined;
  MoneyMfaEnabledSheet: undefined;
  MoneyMfaSettingUpSheet: undefined;
  MoneyMfaTurnOffSheet: undefined;
};

interface MoneyPotentialEarningsParams {
  overrideToUsd?: boolean;
}

interface MoneyEarningsParams {
  activeTab?: MoneyEarningsTab;
}

/**
 * Selection returned by the rescue recipient screen. Only the account *id*
 * travels through navigation; the review screen resolves it against the
 * current eligible same-SRP list so a stale or foreign id yields no recipient.
 */
export interface MoneyMusdRescueRecipientSelection {
  recipientId: string;
}

/**
 * Feature-level Money navigation params: nested stacks, flat root screens, and
 * typed `{ screen, params }` entry points for cross-stack navigation.
 */
// Intersection (`&`) requires `type`; `interface` cannot express this.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type MoneyNavigationParamList = MoneyScreensStackParamList &
  MoneyModalsNavigationParamList &
  MoneyConfirmationsNavigationParamList & {
    /**
     * Registered on the root stack (outside HomeTabs) so it does not render the
     * bottom floating navbar.
     */
    MoneyActivity: undefined;
    MoneySplash: MoneySplashParams | undefined;
    MoneyDepositDeeplink: MoneyDepositDeeplinkParams | undefined;
    MoneyFirstTimeDeposit: undefined;
    MoneyEarnings: MoneyEarningsParams | undefined;
    MoneyMfaIntro: undefined;
    MoneyPotentialEarnings: MoneyPotentialEarningsParams | undefined;
    MoneyMusdRescueSend: MoneyMusdRescueRecipientSelection | undefined;
    MoneyMusdRescueRecipient: { selectedRecipientId?: string } | undefined;
    MoneyTransactionDetails: { transactionId: string };
    MoneyCardTransactionDetails:
      | {
          activity?: AccountsApiActivity;
          enrichment?: CardTransaction;
          cardTransaction?: CardTransaction;
          neobankActivity?: NeobankBankTransferActivity;
        }
      | undefined;
    MoneyAccountStatus: undefined;
    /** DESIGN PROTOTYPE: mocked bank withdraw flow. */
    MoneyBankWithdraw:
      | NavigatorScreenParams<BankWithdrawStackParamList>
      | undefined;
    MoneyBankWithdrawDetails: { withdrawalId: string; fromSubmitted?: boolean };
    MoneyScreens: NavigatorScreenParams<MoneyScreensStackParamList> | undefined;
    MoneyModals:
      | NavigatorScreenParams<MoneyModalsNavigationParamList>
      | undefined;
    MoneyConfirmations:
      | NavigatorScreenParams<MoneyConfirmationsNavigationParamList>
      | undefined;
  };
