import type { CaipAssetType } from '@metamask/utils';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { MUSD_TOKEN_ASSET_ID_BY_CHAIN } from '../../../../../Earn/constants/musd';
import { getAssetImageUrl } from '../../../../../Bridge/hooks/useAssetMetadata/utils';
import aaveTokenRound from '../../../../../../../images/aave-token-round.png';
import morphoLogoRound from '../../../../../../../images/morpho-logo-round.png';
import type { VaultCompositionComponent } from '../../../../types/moneyVaultComposition';

export type VaultCompositionMarketIconSource =
  | number
  | {
      uri?: string;
    };

// Temporary until the Money account API includes asset_id on composition assets.
const TEMPORARY_ASSET_IDS_BY_SYMBOL = {
  MUSD: MUSD_TOKEN_ASSET_ID_BY_CHAIN[CHAIN_IDS.MONAD],
  USDC: 'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603' as CaipAssetType,
} as const satisfies Record<string, CaipAssetType>;

/**
 * Resolves the icon for a vault composition market row.
 *
 * Protocol icons are bundled. Cash reserve icons use the temporary asset
 * identity map and the shared MetaMask token icon CDN resolver.
 *
 * @param component - Vault composition component from the Money API.
 * @returns A local or remote image source, or undefined for an unmapped asset.
 */
export const getVaultCompositionMarketIconSource = (
  component: Pick<VaultCompositionComponent, 'protocol' | 'assets'>,
): VaultCompositionMarketIconSource | undefined => {
  if (component.protocol === 'aave_v3') {
    return aaveTokenRound as number;
  }

  if (component.protocol === 'morpho_v2') {
    return morphoLogoRound as number;
  }

  const assetSymbol = component.assets[0]?.asset_symbol.toUpperCase();
  const assetId = assetSymbol
    ? TEMPORARY_ASSET_IDS_BY_SYMBOL[
        assetSymbol as keyof typeof TEMPORARY_ASSET_IDS_BY_SYMBOL
      ]
    : undefined;
  const imageUrl = assetId
    ? getAssetImageUrl(assetId, CHAIN_IDS.MONAD)
    : undefined;

  return imageUrl ? { uri: imageUrl } : undefined;
};
