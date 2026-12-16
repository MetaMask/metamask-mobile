import { getMoneyHomeCard, type MoneyHomeCardInputs } from './getMoneyHomeCard';
import type { VbaHomeCard } from '../../Ramp/Views/VirtualBankAccount/hooks/useVbaHomeCard';

const baseInputs: MoneyHomeCardInputs = {
  isEligibilityLoading: false,
  isMoneyBalanceLoading: false,
  isCryptoBalanceLoading: false,
  isCardStateResolved: true,
  vbaCard: { type: 'none' },
  isVbaEligible: true,
  hasCrypto: false,
  hasUsableAutoramp: false,
  isMoneyAccountFunded: false,
  isCardLinked: false,
  isResidencyBlocked: false,
  isCardStepSkipped: false,
  isKycDecisionDismissed: false,
  isMusdAvailabilityLoading: false,
  isMusdUnavailable: false,
  showSrpBackupBanner: false,
};

const card = (type: VbaHomeCard['type']): VbaHomeCard => ({ type });

describe('getMoneyHomeCard', () => {
  it('returns the SRP backup banner before a VBA card', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      showSrpBackupBanner: true,
      vbaCard: card('finish_verification'),
    });

    expect(result).toEqual({ type: 'money_account_srp_backup' });
  });

  it('returns the SRP backup banner before onboarding', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      showSrpBackupBanner: true,
      isVbaEligible: false,
    });

    expect(result).toEqual({ type: 'money_account_srp_backup' });
  });

  it('returns none while VBA eligibility is loading', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isEligibilityLoading: true,
      vbaCard: card('get_started'),
    });

    expect(result).toEqual({ type: 'none' });
  });

  it('returns none while balances are loading for a card that depends on them', () => {
    const moneyLoading = getMoneyHomeCard({
      ...baseInputs,
      isMoneyBalanceLoading: true,
      vbaCard: card('get_started'),
    });
    const cryptoLoading = getMoneyHomeCard({
      ...baseInputs,
      isCryptoBalanceLoading: true,
      vbaCard: card('identity_verified'),
    });

    expect(moneyLoading).toEqual({ type: 'none' });
    expect(cryptoLoading).toEqual({ type: 'none' });
  });

  it('returns the KYC retry card while crypto and Money balances are still loading', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isMoneyBalanceLoading: true,
      isCryptoBalanceLoading: true,
      hasCrypto: true,
      vbaCard: card('kyc_retry'),
    });

    expect(result).toEqual({ type: 'vba', variant: 'kyc_retry' });
  });

  it('returns the KYC retry card after the terminal rejection card was dismissed', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isKycDecisionDismissed: true,
      vbaCard: card('kyc_retry'),
    });

    expect(result).toEqual({ type: 'vba', variant: 'kyc_retry' });
  });

  it('returns the KYC pending card while crypto and Money balances are still loading', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isMoneyBalanceLoading: true,
      isCryptoBalanceLoading: true,
      hasCrypto: true,
      vbaCard: card('kyc_pending'),
    });

    expect(result).toEqual({ type: 'vba', variant: 'kyc_pending' });
  });

  it('returns Get started for an eligible empty wallet that has not started', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('get_started'),
    });

    expect(result).toEqual({ type: 'vba', variant: 'get_started' });
  });

  it('returns Add funds onboarding when an eligible wallet already has crypto', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      hasCrypto: true,
      vbaCard: card('get_started'),
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('returns the card onboarding step when an empty wallet has funded the Money account', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isMoneyAccountFunded: true,
      vbaCard: card('get_started'),
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('returns the card onboarding step when a crypto wallet has funded the Money account', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      hasCrypto: true,
      isMoneyAccountFunded: true,
      vbaCard: card('get_started'),
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('returns finish verification even when the wallet has crypto', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      hasCrypto: true,
      vbaCard: card('finish_verification'),
    });

    expect(result).toEqual({ type: 'vba', variant: 'finish_verification' });
  });

  it('returns the KYC decision card until it is dismissed', () => {
    const showing = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('kyc_decision'),
    });
    const dismissed = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('kyc_decision'),
      isKycDecisionDismissed: true,
    });

    expect(showing).toEqual({ type: 'vba', variant: 'kyc_decision' });
    expect(dismissed).toEqual({ type: 'onboarding' });
  });

  it('returns the card onboarding step after KYC decision is dismissed on a funded account', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('kyc_decision'),
      isKycDecisionDismissed: true,
      isMoneyAccountFunded: true,
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('returns Identity verified when KYC is approved, no autoramp exists, and the account is unfunded', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      hasCrypto: true,
      vbaCard: card('identity_verified'),
    });

    expect(result).toEqual({ type: 'vba', variant: 'identity_verified' });
  });

  it('returns none while the mUSD availability check for Identity verified is running', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('identity_verified'),
      isMusdAvailabilityLoading: true,
    });

    expect(result).toEqual({ type: 'none' });
  });

  it('hides Identity verified when the customer is not offered mUSD', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('identity_verified'),
      isMusdUnavailable: true,
    });

    expect(result).toEqual({ type: 'none' });
  });

  it('falls back to the onboarding stepper when Identity verified is hidden for a user with crypto', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      hasCrypto: true,
      vbaCard: card('identity_verified'),
      isMusdUnavailable: true,
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('returns the card onboarding step once a first deposit funds the Money account', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('identity_verified'),
      isMoneyAccountFunded: true,
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('does not render You are all set for an approved session that has no autoramp', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('account_is_ready'),
    });

    expect(result).toEqual({ type: 'none' });
  });

  it('returns none when KYC is approved, the autoramp is active, and the account is unfunded', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('account_is_ready'),
      hasUsableAutoramp: true,
    });

    expect(result).toEqual({ type: 'none' });
  });

  it('returns the card onboarding step when an active autoramp account is funded and the card is not linked', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      vbaCard: card('account_is_ready'),
      hasUsableAutoramp: true,
      isMoneyAccountFunded: true,
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('returns none when the card is linked, residency-blocked, or the card step was skipped', () => {
    const linked = getMoneyHomeCard({
      ...baseInputs,
      isVbaEligible: false,
      isMoneyAccountFunded: true,
      isCardLinked: true,
    });
    const blocked = getMoneyHomeCard({
      ...baseInputs,
      isVbaEligible: false,
      isMoneyAccountFunded: true,
      isResidencyBlocked: true,
    });
    const skipped = getMoneyHomeCard({
      ...baseInputs,
      isVbaEligible: false,
      isCardStepSkipped: true,
    });

    expect(linked).toEqual({ type: 'none' });
    expect(blocked).toEqual({ type: 'none' });
    expect(skipped).toEqual({ type: 'none' });
  });

  it('returns Add funds onboarding for a user outside a VBA region', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isVbaEligible: false,
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('returns Add funds onboarding for a residency-blocked user who has not funded', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isVbaEligible: false,
      isResidencyBlocked: true,
    });

    expect(result).toEqual({ type: 'onboarding' });
  });

  it('returns none for an eligible empty wallet with no VBA card and no Money balance', () => {
    const result = getMoneyHomeCard(baseInputs);

    expect(result).toEqual({ type: 'none' });
  });

  it('returns none while card state is unresolved for a funded account', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isVbaEligible: false,
      isMoneyAccountFunded: true,
      isCardStateResolved: false,
    });

    expect(result).toEqual({ type: 'none' });
  });

  it('returns Add funds onboarding while card state is unresolved and the account is unfunded', () => {
    const result = getMoneyHomeCard({
      ...baseInputs,
      isVbaEligible: false,
      isCardStateResolved: false,
    });

    expect(result).toEqual({ type: 'onboarding' });
  });
});
