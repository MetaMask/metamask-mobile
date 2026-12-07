import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import { Hex, createProjectLogger } from '@metamask/utils';
import { useSelector } from 'react-redux';
import Engine from '../../../../../core/Engine';
import { getAssetsPrice } from '../../../../../selectors/assets/assets-controller';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../../selectors/multichainAccounts/accountTreeController';
import { selectTokensByChainIdAndAddress } from '../../../../../selectors/tokensController';
import { toAssetId } from '../../../../UI/Bridge/hooks/useAssetMetadata/utils';
import { useAsyncResult } from '../../../../hooks/useAsyncResult';

const log = createProjectLogger('add-token');

export function useAddToken({
  chainId,
  decimals,
  enabled = true,
  name,
  symbol,
  tokenAddress,
}: {
  chainId: Hex;
  decimals: number;
  enabled?: boolean;
  name: string;
  symbol: string;
  tokenAddress: Hex;
}) {
  const { AssetsController } = Engine.context;

  const addedTokens = useSelector((state) =>
    selectTokensByChainIdAndAddress(state, chainId),
  );

  const hasToken = Object.values(addedTokens).some(
    (t) => t.address.toLowerCase() === tokenAddress.toLowerCase(),
  );

  const assetsPrice = useSelector(getAssetsPrice);
  const caipAssetType = toAssetId(tokenAddress, toEvmCaipChainId(chainId));
  const normalizedAssetId = caipAssetType?.toLowerCase();
  const hasPrice = Boolean(
    normalizedAssetId &&
      Object.entries(assetsPrice).some(
        ([assetId, price]) =>
          assetId.toLowerCase() === normalizedAssetId &&
          price?.assetPriceType === 'fungible',
      ),
  );

  const evmAccount = useSelector(selectSelectedAccountGroupEvmInternalAccount);
  const accountId = evmAccount?.id;

  const { error } = useAsyncResult(async () => {
    if (!enabled || !accountId || !caipAssetType) {
      return;
    }

    if (!hasToken) {
      await AssetsController.addCustomAsset(accountId, caipAssetType, {
        address: tokenAddress,
        chainId,
        decimals,
        name,
        symbol,
      });

      log('Added token', { tokenAddress, chainId });
    } else if (!hasPrice) {
      await AssetsController.syncAssetsPrices([caipAssetType]);

      log('Synced token price', { tokenAddress, chainId });
    }
  }, [
    accountId,
    caipAssetType,
    chainId,
    decimals,
    enabled,
    hasPrice,
    hasToken,
    name,
    symbol,
    tokenAddress,
  ]);

  if (error) {
    log('Failed', { tokenAddress, chainId, error });
  }
}
