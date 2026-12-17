import type { CaipChainId } from '@metamask/utils';
import { isVedaToken, type VedaTokenConfig } from './vedaToken';

export const isMoneyAccountEntry = (
  token: {
    address?: string | null;
    stagingTokenAddress?: string | null;
    caipChainId?: CaipChainId | string | null;
    symbol?: string | null;
  },
  vedaConfig: VedaTokenConfig | null,
): boolean => isVedaToken(token, vedaConfig);

/**
 * True when a funding row is the Money Account spending token.
 *
 * `isMoneyAccountEntry` is not always set on the canonical Money Account
 * token (the Immersve-shaped one in particular), so a VEDA address or
 * symbol match counts too.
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
): boolean =>
  token.isMoneyAccountEntry === true || isVedaToken(token, vedaConfig);
