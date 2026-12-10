import { findVault, getMoneyVaultState } from './moneyVaultState';

const BASE_VAULT = '0xBaseVault';
const PREMIUM_VAULT = '0xPremiumVault';

const position = ({
  vaultAddress,
  vaultKey,
  usd,
}: {
  vaultAddress?: string;
  vaultKey?: string;
  usd: string;
}) => ({
  vault_address: vaultAddress,
  vault_key: vaultKey,
  current_value_usd: usd,
});

describe('findVault', () => {
  it('prefers the configured address over an earlier vault key match', () => {
    const earlier = position({
      vaultAddress: '0xOtherVault',
      vaultKey: 'standard',
      usd: '1',
    });
    const configured = position({
      vaultAddress: BASE_VAULT,
      vaultKey: 'custom',
      usd: '1',
    });

    expect(
      findVault([earlier, configured], BASE_VAULT.toLowerCase(), 'standard'),
    ).toBe(configured);
  });

  it('falls back to the vault key when no address is configured', () => {
    const standard = position({
      vaultAddress: '0xOtherVault',
      vaultKey: 'standard',
      usd: '1',
    });

    expect(findVault([standard], undefined, 'standard')).toBe(standard);
  });

  it('ignores a non-string configured address', () => {
    const standard = position({
      vaultAddress: '0xOtherVault',
      vaultKey: 'standard',
      usd: '1',
    });

    expect(findVault([standard], 42, 'standard')).toBe(standard);
  });

  it('returns undefined when no vault matches', () => {
    expect(
      findVault(
        [position({ vaultKey: 'premium', usd: '1' })],
        BASE_VAULT,
        'standard',
      ),
    ).toBeUndefined();
    expect(findVault(undefined, BASE_VAULT, 'standard')).toBeUndefined();
  });
});

describe('getMoneyVaultState', () => {
  describe('when positions are unavailable', () => {
    it('falls back to premium when entitled', () => {
      expect(
        getMoneyVaultState({
          isEntitled: true,
          positions: undefined,
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
          positionsUnavailable: true,
        }),
      ).toEqual({
        status: 'premium',
        currentVault: 'premium',
        effectiveApyDecimal: 0.08,
        usesBaseApy: false,
      });
    });

    it('falls back to base when not entitled', () => {
      expect(
        getMoneyVaultState({
          isEntitled: false,
          positions: undefined,
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'base',
        currentVault: 'base',
        effectiveApyDecimal: 0.05,
        usesBaseApy: true,
      });
    });
  });

  describe('when not entitled', () => {
    it('returns base when funds are in the base vault', () => {
      expect(
        getMoneyVaultState({
          isEntitled: false,
          positions: [
            position({
              vaultAddress: BASE_VAULT,
              vaultKey: 'standard',
              usd: '100',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'base',
        currentVault: 'base',
        effectiveApyDecimal: 0.05,
        usesBaseApy: true,
      });
    });

    it('returns base when there are no funds', () => {
      expect(
        getMoneyVaultState({
          isEntitled: false,
          positions: [],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'base',
        currentVault: 'base',
        effectiveApyDecimal: 0.05,
        usesBaseApy: true,
      });
    });

    it('returns downgrading when funds are still in the premium vault', () => {
      expect(
        getMoneyVaultState({
          isEntitled: false,
          positions: [
            position({
              vaultAddress: PREMIUM_VAULT,
              vaultKey: 'premium',
              usd: '100',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'downgrading',
        currentVault: 'premium',
        effectiveApyDecimal: 0.08,
        usesBaseApy: false,
      });
    });

    it('returns a weighted APY when funds are split during downgrade', () => {
      expect(
        getMoneyVaultState({
          isEntitled: false,
          positions: [
            position({
              vaultAddress: BASE_VAULT,
              vaultKey: 'standard',
              usd: '25',
            }),
            position({
              vaultAddress: PREMIUM_VAULT,
              vaultKey: 'premium',
              usd: '75',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.04,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'downgrading',
        currentVault: 'premium',
        effectiveApyDecimal: 0.07,
        usesBaseApy: true,
      });
    });

    it('leaves the effective APY unset when a split downgrade is missing the base rate', () => {
      expect(
        getMoneyVaultState({
          isEntitled: false,
          positions: [
            position({
              vaultAddress: BASE_VAULT,
              vaultKey: 'standard',
              usd: '25',
            }),
            position({
              vaultAddress: PREMIUM_VAULT,
              vaultKey: 'premium',
              usd: '75',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: undefined,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'downgrading',
        currentVault: 'premium',
        effectiveApyDecimal: undefined,
        usesBaseApy: true,
      });
    });
  });

  describe('when entitled', () => {
    it('returns premium when funds are only in the premium vault', () => {
      expect(
        getMoneyVaultState({
          isEntitled: true,
          positions: [
            position({
              vaultAddress: PREMIUM_VAULT,
              vaultKey: 'premium',
              usd: '100',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'premium',
        currentVault: 'premium',
        effectiveApyDecimal: 0.08,
        usesBaseApy: false,
      });
    });

    it('returns premium when there are no funds yet', () => {
      expect(
        getMoneyVaultState({
          isEntitled: true,
          positions: [],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'premium',
        currentVault: 'premium',
        effectiveApyDecimal: 0.08,
        usesBaseApy: false,
      });
    });

    it('returns upgrading when funds are still in the base vault', () => {
      expect(
        getMoneyVaultState({
          isEntitled: true,
          positions: [
            position({
              vaultAddress: BASE_VAULT,
              vaultKey: 'standard',
              usd: '100',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'upgrading',
        currentVault: 'base',
        effectiveApyDecimal: 0.05,
        usesBaseApy: true,
      });
    });

    it('returns premium with the premium APY when funds are in both vaults', () => {
      expect(
        getMoneyVaultState({
          isEntitled: true,
          positions: [
            position({
              vaultAddress: BASE_VAULT,
              vaultKey: 'standard',
              usd: '8.00',
            }),
            position({
              vaultAddress: PREMIUM_VAULT,
              vaultKey: 'premium',
              usd: '6.99',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.04,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'premium',
        currentVault: 'premium',
        effectiveApyDecimal: 0.08,
        usesBaseApy: false,
      });
    });

    it('returns the premium APY when funds are in both vaults and the base rate is missing', () => {
      expect(
        getMoneyVaultState({
          isEntitled: true,
          positions: [
            position({
              vaultAddress: BASE_VAULT,
              vaultKey: 'standard',
              usd: '50',
            }),
            position({
              vaultAddress: PREMIUM_VAULT,
              vaultKey: 'premium',
              usd: '50',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: undefined,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'premium',
        currentVault: 'premium',
        effectiveApyDecimal: 0.08,
        usesBaseApy: false,
      });
    });
  });

  describe('vault matching', () => {
    it('matches vault addresses case-insensitively', () => {
      expect(
        getMoneyVaultState({
          isEntitled: true,
          positions: [
            position({
              vaultAddress: BASE_VAULT.toLowerCase(),
              vaultKey: 'other',
              usd: '10',
            }),
          ],
          baseVaultAddress: BASE_VAULT.toUpperCase(),
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }).status,
      ).toBe('upgrading');
    });

    it('falls back to vault_key when addresses are missing', () => {
      expect(
        getMoneyVaultState({
          isEntitled: false,
          positions: [position({ vaultKey: 'premium', usd: '10' })],
          baseVaultAddress: undefined,
          premiumVaultAddress: undefined,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }),
      ).toEqual({
        status: 'downgrading',
        currentVault: 'premium',
        effectiveApyDecimal: 0.08,
        usesBaseApy: false,
      });
    });

    it('ignores zero and invalid USD balances', () => {
      expect(
        getMoneyVaultState({
          isEntitled: true,
          positions: [
            position({
              vaultAddress: BASE_VAULT,
              vaultKey: 'standard',
              usd: '0',
            }),
            position({
              vaultAddress: BASE_VAULT,
              vaultKey: 'standard',
              usd: 'not-a-number',
            }),
            position({
              vaultAddress: PREMIUM_VAULT,
              vaultKey: 'premium',
              usd: '10',
            }),
          ],
          baseVaultAddress: BASE_VAULT,
          premiumVaultAddress: PREMIUM_VAULT,
          baseApyDecimal: 0.05,
          premiumApyDecimal: 0.08,
        }).status,
      ).toBe('premium');
    });
  });
});
