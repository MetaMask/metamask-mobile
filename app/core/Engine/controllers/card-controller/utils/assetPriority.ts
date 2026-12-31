import { isMoneyAccountVaultSymbol } from '../../../../../components/UI/Card/util/vedaToken';
import type { CardFundingAsset } from '../provider-types';

const isOnSameWallet = (a: CardFundingAsset, b: CardFundingAsset): boolean =>
  a.walletAddress === b.walletAddress && a.chainId === b.chainId;

const rankFor = (selected: CardFundingAsset, asset: CardFundingAsset) => {
  if (!isOnSameWallet(selected, asset)) {
    return 2;
  }
  if (asset.symbol.toLowerCase() === selected.symbol.toLowerCase()) {
    return 0;
  }
  return isMoneyAccountVaultSymbol(selected.symbol) &&
    isMoneyAccountVaultSymbol(asset.symbol)
    ? 1
    : 2;
};

/**
 * Reorders assets so that the selected asset is priority 1 and the rest
 * are renumbered sequentially. Returns a new sorted array.
 *
 * The two Money Account vault tokens show as one row, so selecting one puts
 * the other right behind it.
 */
export function reorderAssets(
  selected: CardFundingAsset,
  allAssets: CardFundingAsset[],
): CardFundingAsset[] {
  let nextPriority = 2;
  return allAssets
    .map((asset) => ({ asset, rank: rankFor(selected, asset) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ asset, rank }) => ({
      ...asset,
      priority: rank === 0 ? 1 : nextPriority++,
    }));
}

/**
 * Picks the primary asset from an ordered array. Prefers the first asset
 * with a positive balance; falls back to the first asset overall.
 */
export function pickPrimaryFromReordered(
  assets: CardFundingAsset[],
): CardFundingAsset | null {
  if (assets.length === 0) return null;
  const first = assets[0];
  if (parseFloat(first.spendableBalance) > 0) return first;
  return assets.find((a) => parseFloat(a.spendableBalance) > 0) ?? first;
}
