import { type AssetsControllerState } from '@metamask/assets-controller';
import { Hex } from '@metamask/byte-utils';
import { zeroAddress } from 'ethereumjs-util';
import type { BridgeToken } from '../../components/UI/Bridge/types';
import { STABLE_USDT0_ERC20_ADDRESS } from './networks-customization';

export const ARC_HEX_CHAIN_ID: Hex = '0x13b2';
export const ARC_CAIP_CHAIN_ID = 'eip155:5042';
export const ARC_USDC_ERC20_ADDRESS =
  '0x3600000000000000000000000000000000000000';
export const ARC_USDC_ERC20_ASSET_ID =
  `${ARC_CAIP_CHAIN_ID}/erc20:${ARC_USDC_ERC20_ADDRESS}`.toLowerCase();

/**
 * CAIP-19 ERC-20 asset ids that duplicate native gas tokens. Stripped on the
 * unified aggregation path so fiat totals match the legacy
 * `filterExcludedTokenBalances` behavior. Stable USDT0 uses the same pattern
 * and is included here until enablement is split further.
 */
const EXCLUDED_UNIFIED_BALANCE_ASSET_IDS = new Set([
  ARC_USDC_ERC20_ASSET_ID,
  `eip155:988/erc20:${STABLE_USDT0_ERC20_ADDRESS.toLowerCase()}`,
]);

/**
 * Removes ERC-20 balances that duplicate native gas tokens (Arc USDC, Stable
 * USDT0) from AssetsController state used for unified fiat aggregation.
 *
 * @param assetsControllerState - AssetsController state slice.
 * @returns Copy of state without excluded ERC-20 balances.
 */
export function augmentArcExcludedAssets(
  assetsControllerState: AssetsControllerState,
): AssetsControllerState {
  return {
    ...assetsControllerState,
    assetsBalance: Object.fromEntries(
      Object.entries(assetsControllerState.assetsBalance ?? {}).map(
        ([accountId, assets]) => [
          accountId,
          Object.fromEntries(
            Object.entries(assets).filter(
              ([assetId]) =>
                !EXCLUDED_UNIFIED_BALANCE_ASSET_IDS.has(assetId.toLowerCase()),
            ),
          ),
        ],
      ),
    ),
  };
}

/**
 * Removes ERC-20 assets that duplicate native gas tokens (Arc USDC, Stable
 * USDT0) from token search / trending results, so the native token is the
 * only entry shown.
 *
 * @param assets - Search or trending results keyed by CAIP-19 asset id.
 * @returns Copy of the list without excluded ERC-20 aliases.
 */
export function filterArcExcludedSearchAssets<
  AssetGeneric extends { assetId: string },
>(assets: AssetGeneric[]): AssetGeneric[] {
  return assets.filter(
    ({ assetId }) =>
      !EXCLUDED_UNIFIED_BALANCE_ASSET_IDS.has(assetId.toLowerCase()),
  );
}

/**
 * Checks whether an asset id is the Arc ERC-20 representation of native USDC.
 * The app no longer imports this representation as a custom asset (migration
 * 165 removes it). Bridge token lists still filter it out so the shared
 * balance is never shown twice.
 *
 * @param assetId - CAIP-19 asset id to inspect.
 * @returns Whether the asset is Arc ERC-20 USDC.
 */
export function isArcUsdcErc20AssetId(assetId?: string) {
  return assetId?.toLowerCase() === ARC_USDC_ERC20_ASSET_ID;
}

/**
 * Checks whether a bridge token spends from Arc's native USDC balance.
 * The Bridge API accepts both the native zero address and the legacy ERC-20
 * representation.
 *
 * @param token - Bridge token to inspect.
 * @returns Whether the token represents Arc USDC.
 */
export function isArcUsdcForBridge(token: BridgeToken) {
  return (
    [ARC_HEX_CHAIN_ID, ARC_CAIP_CHAIN_ID].includes(token.chainId) &&
    [zeroAddress(), ARC_USDC_ERC20_ADDRESS].includes(
      token.address.toLowerCase(),
    )
  );
}
