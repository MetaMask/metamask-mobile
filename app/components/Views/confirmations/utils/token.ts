import { memoize } from 'lodash';
import { Hex } from '@metamask/utils';
import { AssetsContractController } from '@metamask/assets-controllers';
import { NetworkClientId } from '@metamask/network-controller';
import { getTokenDetails } from '../../../../util/address';

export type TokenDetailsERC20 = Awaited<
  ReturnType<
    ReturnType<AssetsContractController['getERC20Standard']>['getDetails']
  >
> & { decimalsNumber: number };

export type TokenDetailsERC721 = Awaited<
  ReturnType<
    ReturnType<AssetsContractController['getERC721Standard']>['getDetails']
  >
>;

export type TokenDetailsERC1155 = Awaited<
  ReturnType<
    ReturnType<AssetsContractController['getERC1155Standard']>['getDetails']
  >
>;

export type TokenDetails =
  | TokenDetailsERC20
  | TokenDetailsERC721
  | TokenDetailsERC1155;

export const ERC20_DEFAULT_DECIMALS = 18;

export const parseTokenDetailDecimals = (
  decStr?: string,
): number | undefined => {
  if (!decStr) {
    return undefined;
  }

  for (const radix of [10, 16]) {
    const parsedDec = parseInt(decStr, radix);
    if (isFinite(parsedDec)) {
      return parsedDec;
    }
  }
  return undefined;
};

interface TokenStandardAndDetailsParams {
  tokenAddress?: Hex | string;
  userAddress?: string;
  tokenId?: string;
  networkClientId?: NetworkClientId;
}

const getTokenDetailsCacheKey = ({
  tokenAddress,
  userAddress,
  tokenId,
  networkClientId,
}: TokenStandardAndDetailsParams) =>
  [
    tokenAddress?.toLowerCase(),
    userAddress?.toLowerCase(),
    tokenId,
    networkClientId,
  ].join('|');

type TokenStandardAndDetailsResult = TokenDetails | Record<string, never>;

const fetchTokenDetails = async ({
  tokenAddress,
  tokenId,
  userAddress,
  networkClientId,
}: TokenStandardAndDetailsParams): Promise<TokenStandardAndDetailsResult> => {
  try {
    return (await getTokenDetails(
      tokenAddress as string,
      userAddress,
      tokenId,
      networkClientId,
    )) as TokenDetails;
  } catch {
    return {};
  }
};

const cachedFetchTokenDetails = memoize(
  async (
    params: TokenStandardAndDetailsParams,
  ): Promise<TokenStandardAndDetailsResult> => {
    const details = await fetchTokenDetails(params);
    // Do not cache failures so a transient error can be retried.
    if (!Object.keys(details).length) {
      cachedFetchTokenDetails.cache.delete(getTokenDetailsCacheKey(params));
    }
    return details;
  },
  getTokenDetailsCacheKey,
);

export const memoizedGetTokenStandardAndDetails = Object.assign(
  (
    params: TokenStandardAndDetailsParams,
  ): Promise<TokenStandardAndDetailsResult> => {
    if (!params.tokenAddress) {
      return Promise.resolve({});
    }
    // Without a network client id the lookup uses the selected network, which
    // can change, so neither the result nor an in-flight request is shared.
    if (!params.networkClientId) {
      return fetchTokenDetails(params);
    }
    return cachedFetchTokenDetails(params);
  },
  { cache: cachedFetchTokenDetails.cache },
);

/**
 * Fetches the decimals for the given token address.
 *
 * @param address - The ethereum token contract address. It is expected to be in hex format.
 * We currently accept strings since we have a patch that accepts a custom string
 * {@see .yarn/patches/@metamask-eth-json-rpc-middleware-npm-14.0.1-b6c2ccbe8c.patch}
 */
export const fetchErc20Decimals = async (
  address: Hex | string,
  networkClientId?: NetworkClientId,
): Promise<number> => {
  try {
    const { decimals: decStr } = (await memoizedGetTokenStandardAndDetails({
      tokenAddress: address,
      networkClientId,
    })) as TokenDetailsERC20;
    const decimals = parseTokenDetailDecimals(decStr);

    return decimals ?? ERC20_DEFAULT_DECIMALS;
  } catch {
    return ERC20_DEFAULT_DECIMALS;
  }
};
