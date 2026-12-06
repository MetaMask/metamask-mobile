import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';
import { parseCaipAssetType, type CaipAssetType } from '@metamask/utils';
import { getAssetImageUrl } from '../../../../../Bridge/hooks/useAssetMetadata/utils';
import aaveTokenRound from '../../../../../../../images/aave-token-round.png';
import morphoLogoRound from '../../../../../../../images/morpho-logo-round.png';

export type VaultCompositionMarketIconSource =
  | number
  | {
      uri?: string;
    };

/**
 * Formats an asset symbol for display in vault composition market content.
 *
 * @param assetSymbol - Asset symbol returned by the Money API.
 * @returns The user-facing asset name.
 */
export const formatMarketAssetSymbol = (assetSymbol: string): string =>
  assetSymbol === 'mUSD' ? 'MetaMask USD' : assetSymbol;

/**
 * Resolves the icon for a vault composition market row.
 *
 * Protocol icons are bundled. Cash reserve icons use the API-provided CAIP-19
 * asset identity and the shared MetaMask token icon CDN resolver.
 *
 * @param component - Vault composition component from the Money API.
 * @returns A local or remote image source, or undefined for an unmapped asset.
 */
export const getVaultCompositionMarketIconSource = (
  component: Pick<
    VaultCompositionResponse['components'][number],
    'protocol' | 'assets'
  >,
): VaultCompositionMarketIconSource | undefined => {
  if (component.protocol === 'aave_v3') {
    return aaveTokenRound as number;
  }

  if (component.protocol === 'morpho_v2') {
    return morphoLogoRound as number;
  }

  const assetId = component.assets[0]?.asset_id;
  const imageUrl = assetId
    ? getAssetImageUrl(
        assetId,
        parseCaipAssetType(assetId as CaipAssetType).chainId,
      )
    : undefined;

  return imageUrl ? { uri: imageUrl } : undefined;
};
