import type { CardProvisioningView, CardSetupStep } from '../../Card/types';
import type { HardwareTier } from '../../../../util/deviceCapability';
import type { NetworkTier } from '../../../../hooks/useNetworkTier';

export type MoneyMetaMaskCardMode =
  | 'upsell'
  | 'link'
  | 'manage'
  | 'verifying'
  | 'loading'
  | 'setup'
  | 'sign_in';

export type MoneyCardSetupView =
  | { kind: 'reconciling' }
  | { kind: 'kyc_under_review' }
  | { kind: 'provisioning' }
  | { kind: 'action_required'; step: CardSetupStep }
  /** Has a card, but the provider asks the cardholder to verify again. */
  | { kind: 'kyc_reverify' };

const CARD_SETUP_POLL_INTERVAL_MS = 5_000;
const CARD_SETUP_SLOW_POLL_INTERVAL_MS = 15_000;

export function deriveMoneyCardSetupPollIntervalMs(
  _hardware: HardwareTier | null,
  network: NetworkTier | null,
): number | null {
  if (network === 'NONE') {
    return null;
  }

  if (network === 'SLOW_CELLULAR') {
    return CARD_SETUP_SLOW_POLL_INTERVAL_MS;
  }

  return CARD_SETUP_POLL_INTERVAL_MS;
}

export function deriveMoneyCardSetupView({
  hasProvisioningAlert,
  provisioningView,
  setupStep,
  needsKycReverify = false,
}: {
  hasProvisioningAlert: boolean;
  provisioningView: CardProvisioningView;
  setupStep: CardSetupStep | null;
  needsKycReverify?: boolean;
}): MoneyCardSetupView | null {
  if (needsKycReverify) {
    return { kind: 'kyc_reverify' };
  }

  if (!hasProvisioningAlert) {
    return null;
  }

  if (provisioningView === 'reconciling') {
    return { kind: 'reconciling' };
  }

  if (provisioningView === 'kyc_under_review') {
    return { kind: 'kyc_under_review' };
  }

  if (setupStep) {
    return { kind: 'action_required', step: setupStep };
  }

  if (provisioningView === 'provisioning') {
    return { kind: 'provisioning' };
  }

  return null;
}

export interface MoneyMetaMaskCardModeInput {
  isCardLinkedToMoneyAccount: boolean;
  isCardholder: boolean;
  isCardAuthenticated: boolean;
  isCardVerified: boolean;
  isResidencyBlocked: boolean;
  isMoneyAccountVisible: boolean;
  hasMoneyAccountBaseRequirements: boolean;
  hasMoneyAccountRequirements: boolean;
  isCardStateResolved: boolean;
  /** Card home data has settled. Used when the provider has no verification status. */
  isCardHomeDataResolved: boolean;
  /** The last card home fetch failed. Unresolved means nothing is cached. */
  hasCardHomeDataFailed: boolean;
  isMoneyCardSectionAvailable?: boolean;
  /**
   * When false, the provider has no Baanx-style verification status. Wait for
   * card home data, then continue without a verification-status wait.
   */
  reportsVerificationStatus?: boolean;
  /**
   * The provider's card home payload includes a card. Providers that do not
   * report verification status can be linked only after that card exists.
   */
  hasProviderCard?: boolean;
  cardSetupView?: MoneyCardSetupView | null;
}

export const deriveMoneyMetaMaskCardMode = ({
  isCardLinkedToMoneyAccount,
  isCardholder,
  isCardAuthenticated,
  isCardVerified,
  isResidencyBlocked,
  isMoneyAccountVisible,
  hasMoneyAccountRequirements,
  isCardStateResolved,
  isCardHomeDataResolved,
  hasCardHomeDataFailed,
  isMoneyCardSectionAvailable = true,
  reportsVerificationStatus = true,
  hasProviderCard = false,
  cardSetupView = null,
}: MoneyMetaMaskCardModeInput): MoneyMetaMaskCardMode | null => {
  if (!isMoneyCardSectionAvailable) {
    return null;
  }

  const isResolved = reportsVerificationStatus
    ? isCardStateResolved
    : isCardHomeDataResolved;
  if (!isResolved) {
    // A failed first fetch stays 'error' for the freshness window, and the
    // automatic retry never fires again. Hide the section instead of spinning.
    if (!reportsVerificationStatus && hasCardHomeDataFailed) {
      return null;
    }
    return isMoneyAccountVisible ? 'loading' : null;
  }

  if (isCardAuthenticated && cardSetupView) {
    return 'setup';
  }

  // A logged-out cardholder never sees a balance or a link offer. Log in first.
  if (isCardholder && !isCardAuthenticated) {
    return 'sign_in';
  }

  // Card already linked to the Money account -> manage it.
  if (isCardLinkedToMoneyAccount) return 'manage';

  // Residency-blocked users can't link.
  if (isResidencyBlocked) return null;

  // A signed-in provider with no verification status is not linkable until it
  // reports a card. The cardholder label alone is not that card.
  const lacksProviderCard =
    isCardAuthenticated && !reportsVerificationStatus && !hasProviderCard;

  // Cardholder or a verified authenticated user -> offer to link (needs full reqs).
  if (
    (isCardholder || (isCardAuthenticated && isCardVerified)) &&
    !lacksProviderCard
  ) {
    return hasMoneyAccountRequirements ? 'link' : null;
  }

  if (
    isCardAuthenticated &&
    !reportsVerificationStatus &&
    hasProviderCard &&
    hasMoneyAccountRequirements
  ) {
    return 'link';
  }

  // Authenticated but identity not yet verified -> verification in progress.
  // A provider that does not report verification offers the card upsell.
  if (isCardAuthenticated) {
    if (!reportsVerificationStatus) {
      return isMoneyAccountVisible ? 'upsell' : null;
    }
    return isMoneyAccountVisible ? 'verifying' : null;
  }

  // Brand-new user -> upsell.
  return isMoneyAccountVisible ? 'upsell' : null;
};
