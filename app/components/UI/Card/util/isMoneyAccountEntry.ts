import type { CaipChainId } from '@metamask/utils';
import {
  isPremiumVaultToken,
  isVedaToken,
  type PremiumVaultTokenConfig,
  type VedaTokenConfig,
} from './vedaToken';

export const isMoneyAccountEntry = (
  token: {
    address?: string | null;
    stagingTokenAddress?: string | null;
    caipChainId?: CaipChainId | string | null;
    symbol?: string | null;
  },
  vedaConfig: VedaTokenConfig | null,
  premiumConfig?: PremiumVaultTokenConfig | null,
): boolean =>
  isVedaToken(token, vedaConfig) || isPremiumVaultToken(token, premiumConfig);

/**
 * True when a funding row is the Money Account spending token.
 *
 * `isMoneyAccountEntry` is not always set on the canonical Money Account
 * token (the Immersve-shaped one in particular), so an address or symbol
 * match on either vault token counts too.
 */
export const isMoneyAccountFundingToken = (
  token: {
    address?: string | null;
    stagingTokenAddress?: string | null;
    caipChainId?: CaipChainId | string | null;
    symbol?: string | null;
    isMoneyAccountEntry?: boolean;
  },
  vedaConfig: VedaTokenConfig | null,
  premiumConfig?: PremiumVaultTokenConfig | null,
): boolean =>
  token.isMoneyAccountEntry === true ||
  isMoneyAccountEntry(token, vedaConfig, premiumConfig);
