import { Hex } from '@metamask/byte-utils';
import { useSelector } from 'react-redux';
import { RootState } from '../../../../../reducers';
import { selectErc20MetadataLookup } from '../../../../../selectors/assets/assets-controller';
import { selectSingleTokenByAddressAndChainId } from '../../../../../selectors/tokensController';
import { useTransactionPayRequiredTokens } from '../pay/useTransactionPayData';

/**
 * Resolves token decimals for a confirmation token from Pay required tokens,
 * AssetsController metadata, or TokensController state.
 *
 * @param tokenAddress - Token contract address.
 * @param chainId - Hex chain ID where the token resides.
 * @returns Token decimals when known, or `undefined`.
 */
export function useTokenDecimals(
  tokenAddress?: string,
  chainId?: Hex,
): number | undefined {
  const requiredTokens = useTransactionPayRequiredTokens();
  const getErc20Metadata = useSelector(selectErc20MetadataLookup);
  const token = useSelector((state: RootState) =>
    tokenAddress && chainId
      ? selectSingleTokenByAddressAndChainId(
          state,
          tokenAddress as Hex,
          chainId,
        )
      : undefined,
  );

  if (!tokenAddress || !chainId) {
    return undefined;
  }

  const normalizedAddress = tokenAddress.toLowerCase();
  const normalizedChainId = chainId.toLowerCase();

  const requiredTokenDecimals = requiredTokens?.find(
    (requiredToken) =>
      requiredToken.address?.toLowerCase() === normalizedAddress &&
      (!requiredToken.chainId ||
        requiredToken.chainId.toLowerCase() === normalizedChainId),
  )?.decimals;

  return (
    requiredTokenDecimals ??
    getErc20Metadata(chainId, tokenAddress)?.decimals ??
    token?.decimals
  );
}
