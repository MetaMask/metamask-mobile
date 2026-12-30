import type { MoneyAccount } from '@metamask/money-account-controller';
import { isMoneySrpBackupBannerEligible } from './useMoneySrpBackupBannerEligibility';

const MNEMONIC_MONEY_ACCOUNT: MoneyAccount = {
  id: 'money-account-1',
  type: 'eip155:eoa',
  address: '0xabcdef1234567890abcdef1234567890abcdef12',
  scopes: ['eip155:1'],
  options: {
    entropy: {
      type: 'mnemonic',
      id: 'entropy-source-1',
      derivationPath: "m/44'/4392018'/0'/0",
      groupIndex: 0,
    },
    exportable: false,
  },
  methods: ['personal_sign'],
};

const MPC_MONEY_ACCOUNT: MoneyAccount = {
  ...MNEMONIC_MONEY_ACCOUNT,
  options: {
    entropy: { type: 'mpc' },
    exportable: false,
  },
};

const eligibleInputs = {
  isFeatureEnabled: true,
  moneyAccount: MNEMONIC_MONEY_ACCOUNT,
  isSocialLogin: false,
  isPrimarySrpBackedUp: false,
  isMoneyAccountFunded: true,
  isDismissed: false,
  mfaStatus: 'enabled' as const,
};

describe('isMoneySrpBackupBannerEligible', () => {
  it('returns true for a funded mnemonic account with an unbacked primary Secret Recovery Phrase', () => {
    const result = isMoneySrpBackupBannerEligible(eligibleInputs);

    expect(result).toBe(true);
  });

  it.each([
    ['the feature flag is disabled', { isFeatureEnabled: false }],
    ['no Money account', { moneyAccount: undefined }],
    ['an MPC Money account', { moneyAccount: MPC_MONEY_ACCOUNT }],
    ['a social-login wallet', { isSocialLogin: true }],
    [
      'a backed-up primary Secret Recovery Phrase',
      { isPrimarySrpBackedUp: true },
    ],
    ['balance loading or a zero token total', { isMoneyAccountFunded: false }],
    ['a dismissed banner', { isDismissed: true }],
    ['the MFA setup card', { mfaStatus: 'not_set_up' as const }],
  ])('returns false for %s', (_scenario, overrides) => {
    const result = isMoneySrpBackupBannerEligible({
      ...eligibleInputs,
      ...overrides,
    });

    expect(result).toBe(false);
  });
});
