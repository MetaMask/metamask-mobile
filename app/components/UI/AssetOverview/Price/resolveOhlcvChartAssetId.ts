import { formatAddressToAssetId } from '@metamask/bridge-controller';
import { isCaipAssetType, type Hex } from '@metamask/utils';
import {
  normalizeEvmAssetId,
  normalizeTokenAddress,
} from '../../Bridge/utils/tokenUtils';

export interface OhlcvChartAssetIdParams {
  caipAssetId?: string;
  address?: string;
  chainId?: string;
}

/**
 * CAIP-19 id for the OHLCV chart, its REST endpoints and its WebSocket channel.
 *
 * ERC-20 addresses are lowercased. The gateway acknowledges channels in
 * lowercase and core-backend matches unsubscribes against that list, so a
 * checksummed channel is never unsubscribed and keeps streaming.
 */
export const resolveOhlcvChartAssetId = ({
  caipAssetId,
  address,
  chainId,
}: OhlcvChartAssetIdParams): string => {
  if (caipAssetId && isCaipAssetType(caipAssetId)) {
    return normalizeEvmAssetId(caipAssetId);
  }
  if (!address || !chainId) {
    return '';
  }

  try {
    const assetId = formatAddressToAssetId(
      normalizeTokenAddress(address, chainId as Hex),
      chainId as Hex,
    );
    return assetId ? normalizeEvmAssetId(assetId) : '';
  } catch {
    return '';
  }
};
