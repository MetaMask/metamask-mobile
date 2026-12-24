import {
  assetIdsMatch,
  getNativeAssetForChainId,
  isTronChainId,
} from '@metamask/bridge-controller';
import {
  type CaipAssetType,
  type CaipChainId,
  type Hex,
} from '@metamask/utils';
import { getTronResourceAmountsFromMetadata } from './getTronResourceAmountsFromMetadata';

const resolveMatchingAssetId = (
  balances: Record<CaipAssetType, string>,
  targetAssetId: CaipAssetType,
): CaipAssetType | undefined => {
  const existing = Object.keys(balances).find<CaipAssetType>(
    (assetId): assetId is CaipAssetType =>
      assetIdsMatch(assetId as CaipAssetType, targetAssetId),
  );
  return existing ?? targetAssetId;
};

/**
 * Flattens AssetsController `assetsBalance`, overlays Tron energy/bandwidth from native TRX metadata,
 * then overrides src-token and native balances with the latest RPC-fetched balances.
 *
 * @returns a mapping of {@link CaipAssetType} to {@link string} normalized source-chain balances
 */
export const getFromBalances = (params: {
  fromNativeBalance?: string | null;
  fromTokenBalance?: string | null;
  fromToken?: { assetId?: CaipAssetType } | null;
  chainId: Hex | CaipChainId;
  accountAssetsBalance?: Record<
    string,
    { amount?: string; metadata?: unknown }
  >;
}): Record<CaipAssetType, string> => {
  const {
    fromNativeBalance,
    fromTokenBalance,
    fromToken,
    chainId,
    accountAssetsBalance,
  } = params;

  // Flatten assetsBalance
  const normalizedBalances = accountAssetsBalance ?? {};
  const flattenedBalances = Object.fromEntries(
    Object.entries(normalizedBalances).flatMap(([assetId, balance]) => [
      [assetId, balance.amount ?? '0'],
    ]),
  );

  // Find assetsBalance assetIds that match the native and fromToken ids
  const nativeAsset = getNativeAssetForChainId(chainId);
  const nativeBalanceAssetIdToUse =
    resolveMatchingAssetId(flattenedBalances, nativeAsset.assetId) ??
    nativeAsset.assetId;
  const fromTokenAssetIdToUse = fromToken?.assetId
    ? resolveMatchingAssetId(flattenedBalances, fromToken.assetId)
    : undefined;

  return {
    ...flattenedBalances,
    ...(isTronChainId(chainId)
      ? getTronResourceAmountsFromMetadata(
          normalizedBalances[nativeBalanceAssetIdToUse]?.metadata,
        )
      : {}),
    ...(fromTokenAssetIdToUse
      ? {
          [fromTokenAssetIdToUse]:
            fromTokenBalance ?? flattenedBalances[fromTokenAssetIdToUse] ?? '0',
        }
      : {}),
    [nativeBalanceAssetIdToUse]:
      fromNativeBalance ??
      normalizedBalances[nativeBalanceAssetIdToUse]?.amount ??
      '0',
  };
};
