import { createSelector } from 'reselect';
import { Hex } from '@metamask/byte-utils';
import { Token, getNativeTokenAddress } from '@metamask/assets-controllers';
import { selectAllTokens } from '../tokensController';
import { selectAccountsByChainId } from '../accountTrackerController';
import { selectEvmNetworkConfigurationsByChainId } from '../networkController';
import { TokenI } from '../../components/UI/Tokens/types';
import { renderFromWei, weiToFiat } from '../../util/number';
import { hexToBN, toChecksumHexAddress } from '@metamask/controller-utils';
import {
  selectCurrencyRates,
  selectCurrentCurrency,
} from '../currencyRateController';
import { createDeepEqualSelector } from '../util';
import { RootState } from '../../reducers';

interface NativeTokenBalance {
  balance: string;
  stakedBalance: string;
  isStaked: boolean;
  name: string;
}

type ChainBalances = Record<string, NativeTokenBalance>;

/**
 * Get the cached native token balance for the selected account by chainId.
 *
 * @param {RootState} state - The root state.
 * @returns {ChainBalances} The cached native token balance for the selected account by chainId.
 */
export const selectedAccountNativeTokenCachedBalanceByChainIdForAddress =
  createSelector(
    [
      selectAccountsByChainId,
      (_: RootState, address: string | undefined) => address,
    ],
    (accountsByChainId, address): ChainBalances => {
      if (!accountsByChainId || !address) {
        return {};
      }

      const checksumAddress = toChecksumHexAddress(address);

      const result: ChainBalances = {};
      for (const chainId in accountsByChainId) {
        const accounts = accountsByChainId[chainId];
        const account = accounts[checksumAddress];
        if (account) {
          result[chainId] = {
            balance: account.balance,
            stakedBalance: account.stakedBalance ?? '0x0',
            isStaked: false,
            name: '',
          };
        }
      }

      return result;
    },
  );

/**
 * Selector to get native tokens for the selected account across all chains.
 */
export const selectNativeTokensAcrossChainsForAddress = createSelector(
  [
    selectEvmNetworkConfigurationsByChainId,
    (state: RootState, address: string | undefined) =>
      selectedAccountNativeTokenCachedBalanceByChainIdForAddress(
        state,
        address,
      ),
    selectCurrencyRates,
    selectCurrentCurrency,
  ],
  (
    networkConfigurations,
    nativeTokenBalancesByChainId,
    currencyRates,
    currentCurrency,
  ) => {
    const tokensByChain: { [chainId: string]: TokenI[] } = {};
    for (const token of Object.values(networkConfigurations)) {
      const nativeChainId = token.chainId as Hex;
      const nativeTokenInfoByChainId =
        nativeTokenBalancesByChainId[nativeChainId];
      const isETH = [
        'ETH',
        'GOETH',
        'SepoliaETH',
        'LineaETH',
        'MegaETH',
      ].includes(token.nativeCurrency || '');

      const name = isETH ? 'Ethereum' : token.nativeCurrency;
      const logo = isETH ? '../images/eth-logo-new.png' : '';
      tokensByChain[nativeChainId] = [];

      const nativeBalanceFormatted = renderFromWei(
        nativeTokenInfoByChainId?.balance,
      );
      const stakedBalanceFormatted = renderFromWei(
        nativeTokenInfoByChainId?.stakedBalance,
      );

      let balanceFiat = '';
      let stakedBalanceFiat = '';

      const conversionRate =
        currencyRates?.[token.nativeCurrency]?.conversionRate ?? 0;

      balanceFiat = weiToFiat(
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        hexToBN(nativeTokenInfoByChainId?.balance) as any,
        conversionRate,
        currentCurrency,
      );
      stakedBalanceFiat = weiToFiat(
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        hexToBN(nativeTokenInfoByChainId?.stakedBalance) as any,
        conversionRate,
        currentCurrency,
      );

      const tokenByChain = {
        ...nativeTokenInfoByChainId,
        name,
        address: getNativeTokenAddress(nativeChainId),
        balance: nativeBalanceFormatted,
        chainId: nativeChainId,
        isNative: true,
        aggregators: [],
        balanceFiat,
        image: '',
        logo,
        isETH,
        decimals: 18,
        symbol: name,
        isStaked: false,
        ticker: token.nativeCurrency,
      };

      // Non-staked tokens
      tokensByChain[nativeChainId].push(tokenByChain);

      if (nativeTokenInfoByChainId && !nativeTokenInfoByChainId.isStaked) {
        // Staked tokens
        tokensByChain[nativeChainId].push({
          ...nativeTokenInfoByChainId,
          nativeAsset: tokenByChain,
          chainId: nativeChainId,
          address: getNativeTokenAddress(nativeChainId),
          balance: stakedBalanceFormatted,
          balanceFiat: stakedBalanceFiat,
          isNative: true,
          aggregators: [],
          image: '',
          logo,
          isETH,
          decimals: 18,
          name: 'Staked Ethereum',
          symbol: name,
          isStaked: true,
          ticker: token.nativeCurrency,
        });
      }
    }

    return tokensByChain;
  },
);

export const selectAccountTokensAcrossChainsForAddress =
  createDeepEqualSelector(
    selectAllTokens,
    selectEvmNetworkConfigurationsByChainId,
    (state: RootState, address: string | undefined) =>
      selectNativeTokensAcrossChainsForAddress(state, address),
    (_: RootState, address: string | undefined) => address,
    (allTokens, networkConfigurations, nativeTokens, address) => {
      const tokensByChain: {
        [chainId: string]: (
          | TokenI
          | (Token & {
              isStaked?: boolean;
              isNative?: boolean;
              isETH?: boolean;
            })
        )[];
      } = {};

      if (!address) {
        return tokensByChain;
      }

      // Create a list of available chainIds
      const chainIds = Object.keys(networkConfigurations);
      for (const chainId of chainIds) {
        const currentChainId = chainId as Hex;
        const nonNativeTokens =
          allTokens[currentChainId]?.[address]?.map((token) => ({
            ...token,
            token: token.name,
            chainId,
            isETH: false,
            isNative: false,
            balanceFiat: '',
            isStaked: false,
            rwaData: token.rwaData,
          })) || [];

        // Add both native and non-native tokens
        tokensByChain[currentChainId] = [
          ...(nativeTokens[currentChainId] || []),
          ...nonNativeTokens,
        ];
      }

      return tokensByChain;
    },
  );
