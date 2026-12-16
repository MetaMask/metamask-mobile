import type { Asset } from '@metamask/assets-controllers';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import type { CaipChainId } from '@metamask/utils';
import type { Hex } from '@metamask/byte-utils';
import { BtcScope, SolScope, TrxScope, XlmScope } from '@metamask/keyring-api';
import { sortAssets, type SortCriteria } from './sortAssets';

// These are the only two sort keys; each supports both directions
// {"key": "name", "order": "asc" | "dsc", "sortCallback": "alphaNumeric"}
// {"key": "tokenFiatAmount", "order": "asc" | "dsc", "sortCallback": "stringNumeric"}
export function sortAssetsWithPriority(
  array: Asset[],
  criteria: SortCriteria,
): Asset[] {
  if (criteria.key === 'name') {
    return sortAssets(array, {
      key: 'name',
      order: criteria.order,
      sortCallback: 'alphaNumeric',
    });
  }

  return [...array].sort((a, b) =>
    compareFiatBalanceWithPriority(
      a,
      b,
      criteria.order === 'asc' ? 'asc' : 'dsc',
    ),
  );
}

// Higher priority assets are last in the array to facilitate sorting
const defaultNativeAssetOrder: (Hex | CaipChainId)[] = [
  CHAIN_IDS.POLYGON,
  CHAIN_IDS.OPTIMISM,
  CHAIN_IDS.BSC,
  CHAIN_IDS.ARBITRUM,
  CHAIN_IDS.BASE,
  TrxScope.Mainnet,
  BtcScope.Mainnet,
  SolScope.Mainnet,
  XlmScope.Pubnet,
  CHAIN_IDS.LINEA_MAINNET,
  CHAIN_IDS.MAINNET,
];

/**
 * Compares assets by fiat balance with priority sorting.
 *
 * @param a - The first asset to compare.
 * @param b - The second asset to compare.
 * @param order - Direction of the fiat balance comparison. Tie-breakers (native first, priority, name) are unaffected.
 * @returns A negative number if the first asset should appear before the second, a positive number if the first asset should appear after the second, or 0 if they are equal.
 */
export function compareFiatBalanceWithPriority(
  a: Asset,
  b: Asset,
  order: 'asc' | 'dsc' = 'dsc',
) {
  // If one of the fiat balances is greater than the other, return the comparison
  const descComparison = (b.fiat?.balance ?? 0) - (a.fiat?.balance ?? 0);
  const fiatBalanceComparison =
    order === 'asc' ? -descComparison : descComparison;

  // Only return comparison if it is not zero
  if (fiatBalanceComparison) {
    return fiatBalanceComparison;
  }

  // With equal fiat balances
  // Always return native assets before token assets
  // Apply the priority defined in defaultNativeAssetOrder if both are native assets
  // If both assets are tokens or none is in the defaultNativeAssetOrder, compare by name
  if (a.isNative && !b.isNative) {
    return -1;
  }

  if (b.isNative && !a.isNative) {
    return 1;
  }

  if (!a.isNative && !b.isNative) {
    return a.name.localeCompare(b.name);
  }

  const nativeAssetOrderA = defaultNativeAssetOrder.indexOf(a.chainId);
  const nativeAssetOrderB = defaultNativeAssetOrder.indexOf(b.chainId);

  const nativeAssetOrderComparison = nativeAssetOrderB - nativeAssetOrderA;

  if (nativeAssetOrderComparison) {
    return nativeAssetOrderComparison;
  }

  // If neither asset is in the defaultNativeAssetOrder, compare by name
  return a.name.localeCompare(b.name);
}
