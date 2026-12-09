import type { PerpsAnalyticsProperties } from '@metamask/perps-controller';
import type { CopyTradeOrigin } from '../../../../util/social/copyTradeIntent';

export interface PerpsCopyTradeAttribution {
  is_copy_trade: true;
  post_id?: string;
  author_trader_id?: string;
}

const pendingCopyTradeAttributionByAsset = new Map<
  string,
  PerpsCopyTradeAttribution
>();

export function buildPerpsCopyTradeAttribution({
  isCopyTrade,
  copyTradeOrigin,
}: {
  isCopyTrade?: boolean;
  copyTradeOrigin?: CopyTradeOrigin;
}): PerpsCopyTradeAttribution | undefined {
  if (isCopyTrade !== true && !copyTradeOrigin) {
    return undefined;
  }

  return {
    is_copy_trade: true,
    ...(copyTradeOrigin?.commentId
      ? { post_id: copyTradeOrigin.commentId }
      : {}),
    ...(copyTradeOrigin?.authorId
      ? { author_trader_id: copyTradeOrigin.authorId }
      : {}),
  };
}

export function setPendingPerpsCopyTradeAttribution(
  asset: string,
  attribution: PerpsCopyTradeAttribution,
): void {
  pendingCopyTradeAttributionByAsset.set(asset, attribution);
}

export function clearPendingPerpsCopyTradeAttribution(asset: string): void {
  pendingCopyTradeAttributionByAsset.delete(asset);
}

export function enrichPerpsTradeTransactionProperties(
  properties: PerpsAnalyticsProperties,
): PerpsAnalyticsProperties {
  const asset = typeof properties.asset === 'string' ? properties.asset : null;
  if (!asset) {
    return properties;
  }

  const attribution = pendingCopyTradeAttributionByAsset.get(asset);
  if (!attribution) {
    return properties;
  }

  return {
    ...properties,
    ...attribution,
  };
}
