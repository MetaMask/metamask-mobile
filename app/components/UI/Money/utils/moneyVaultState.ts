import BigNumber from 'bignumber.js';

export const MoneyVaultKind = {
  Base: 'base',
  Premium: 'premium',
} as const;

export type MoneyVaultKind =
  (typeof MoneyVaultKind)[keyof typeof MoneyVaultKind];

export const MoneyVaultStatus = {
  Base: 'base',
  Premium: 'premium',
  Upgrading: 'upgrading',
  Downgrading: 'downgrading',
} as const;

export type MoneyVaultStatus =
  (typeof MoneyVaultStatus)[keyof typeof MoneyVaultStatus];

export interface MoneyVaultPositionLike {
  vault_address?: string;
  vault_key?: string;
  current_value_usd?: string;
}

export interface GetMoneyVaultStateParams {
  isEntitled: boolean;
  positions: MoneyVaultPositionLike[] | undefined;
  baseVaultAddress: string | undefined;
  premiumVaultAddress: string | undefined;
  baseApyDecimal: number | undefined;
  premiumApyDecimal: number | undefined;
  /**
   * When true, positions have not settled yet. Falls back to the entitlement
   * alone so the APY number does not flicker during the first load.
   */
  positionsUnavailable?: boolean;
}

export interface MoneyVaultState {
  status: MoneyVaultStatus;
  currentVault: MoneyVaultKind;
  effectiveApyDecimal: number | undefined;
  /**
   * True when `effectiveApyDecimal` is the base vault rate. Premium-only
   * states do not wait on the base APY query.
   */
  usesBaseApy: boolean;
}

const normalizeAddress = (address: unknown): string | undefined =>
  typeof address === 'string' ? address.toLowerCase() : undefined;

const hasPositiveUsd = (value: string | undefined): boolean => {
  if (value === undefined) {
    return false;
  }
  const parsed = new BigNumber(value);
  return !parsed.isNaN() && parsed.isFinite() && parsed.gt(0);
};

const matchesVault = (
  position: MoneyVaultPositionLike,
  vaultAddress: string | undefined,
  vaultKey: string,
): boolean => {
  const normalizedVault = normalizeAddress(vaultAddress);
  const normalizedPosition = normalizeAddress(position.vault_address);
  if (normalizedVault && normalizedPosition === normalizedVault) {
    return true;
  }
  return position.vault_key === vaultKey;
};

/**
 * Finds the vault for a configured address, then falls back to its key.
 *
 * Address match wins when `vaultAddress` is set. A single `matchesVault` pass
 * would take an earlier key hit over the configured vault.
 *
 * @param vaults - Vault catalog or positions payload.
 * @param vaultAddress - Configured vault address, if known.
 * @param vaultKey - Stable vault identity, such as `standard` or `premium`.
 * @returns The address match, otherwise the key match.
 */
export const findVault = <Vault extends MoneyVaultPositionLike>(
  vaults: Vault[] | undefined,
  vaultAddress: unknown,
  vaultKey: string,
): Vault | undefined => {
  const normalizedVault = normalizeAddress(vaultAddress);
  const addressMatch = normalizedVault
    ? vaults?.find(
        (vault) => normalizeAddress(vault.vault_address) === normalizedVault,
      )
    : undefined;
  return addressMatch ?? vaults?.find((vault) => vault.vault_key === vaultKey);
};

/**
 * Checks whether positions hold positive USD in the base or premium vault.
 *
 * @param params - Positions payload and configured vault addresses.
 * @returns Flags indicating presence in each vault.
 */
export const getVaultPresence = ({
  positions,
  baseVaultAddress,
  premiumVaultAddress,
}: Pick<
  GetMoneyVaultStateParams,
  'positions' | 'baseVaultAddress' | 'premiumVaultAddress'
>): { inBase: boolean; inPremium: boolean } => {
  let inBase = false;
  let inPremium = false;

  for (const position of positions ?? []) {
    if (!hasPositiveUsd(position.current_value_usd)) {
      continue;
    }
    if (matchesVault(position, baseVaultAddress, 'standard')) {
      inBase = true;
      continue;
    }
    if (matchesVault(position, premiumVaultAddress, 'premium')) {
      inPremium = true;
    }
  }

  return { inBase, inPremium };
};

/**
 * Derives Money vault status and the APY to show from entitlement and
 * positions.
 *
 * Status reflects whether funds have finished migrating after a subscribe or
 * lapse. CHOMP migrates funds atomically between vaults, so funds in the
 * target vault mean migration is done (even if a stale source-vault row
 * remains in positions).
 *
 * @param params - Entitlement, positions, vault addresses, and vault APYs.
 * @returns Status, current vault kind, and effective APY decimal.
 */
export const getMoneyVaultState = ({
  isEntitled,
  positions,
  baseVaultAddress,
  premiumVaultAddress,
  baseApyDecimal,
  premiumApyDecimal,
  positionsUnavailable = false,
}: GetMoneyVaultStateParams): MoneyVaultState => {
  if (positionsUnavailable || positions === undefined) {
    return isEntitled
      ? {
          status: MoneyVaultStatus.Premium,
          currentVault: MoneyVaultKind.Premium,
          effectiveApyDecimal: premiumApyDecimal,
          usesBaseApy: false,
        }
      : {
          status: MoneyVaultStatus.Base,
          currentVault: MoneyVaultKind.Base,
          effectiveApyDecimal: baseApyDecimal,
          usesBaseApy: true,
        };
  }

  const { inBase, inPremium } = getVaultPresence({
    positions,
    baseVaultAddress,
    premiumVaultAddress,
  });

  if (isEntitled) {
    if (inBase && !inPremium) {
      return {
        status: MoneyVaultStatus.Upgrading,
        currentVault: MoneyVaultKind.Base,
        effectiveApyDecimal: baseApyDecimal,
        usesBaseApy: true,
      };
    }
    return {
      status: MoneyVaultStatus.Premium,
      currentVault: MoneyVaultKind.Premium,
      effectiveApyDecimal: premiumApyDecimal,
      usesBaseApy: false,
    };
  }

  if (inPremium && !inBase) {
    return {
      status: MoneyVaultStatus.Downgrading,
      currentVault: MoneyVaultKind.Premium,
      effectiveApyDecimal: premiumApyDecimal,
      usesBaseApy: false,
    };
  }

  return {
    status: MoneyVaultStatus.Base,
    currentVault: MoneyVaultKind.Base,
    effectiveApyDecimal: baseApyDecimal,
    usesBaseApy: true,
  };
};
