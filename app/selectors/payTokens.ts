import type { Asset } from '@metamask/assets-controller';
import { toHex } from '@metamask/controller-utils';
import {
  KnownCaipNamespace,
  parseCaipAssetType,
  type CaipAssetType,
} from '@metamask/utils';
import type { Hex } from '@metamask/byte-utils';
import { createSelector } from 'reselect';
import type { RootState } from '../reducers';
import { selectAssetsControllerStateForBalances } from './assets/assets-controller';
import { selectConfirmationAssetsWithBalanceByAccountGroupId } from '../components/Views/confirmations/selectors/assets';
import { selectSelectedInternalAccountByScope } from './multichainAccounts/accounts';
import { selectNetworkConfigurations } from './networkController';
import { selectShowFiatInTestnets } from './settings';
import { selectStablecoins } from './featureFlagController/stableTokens';
import { isNetworkTestnet } from '../components/Views/confirmations/hooks/send/useNetworkFilter';
import { formatFiat } from '../components/Views/confirmations/utils/fiat';
import { getFormatters } from '../components/hooks/useFormatters';
import { usdcSolanaAsset } from '../components/UI/PayWith/constants';

export type WalletPayToken = Asset & {
  balanceInSelectedCurrency?: string;
};

const unpricedAsset = {
  assetPriceType: 'fungible',
  price: 0,
  usdPrice: 0,
  lastUpdated: 0,
} as const;

const selectWalletPayTokenLookup = createSelector(
  [
    selectSelectedInternalAccountByScope,
    selectAssetsControllerStateForBalances,
    selectNetworkConfigurations,
    selectShowFiatInTestnets,
    selectStablecoins,
  ],
  (
    accountForScope,
    {
      assetsBalance,
      assetsInfo,
      assetsPrice,
      assetPreferences,
      selectedCurrency,
    },
    networks,
    showFiatOnTestnets,
    stablecoins,
  ) =>
    (id: CaipAssetType, accountId?: string): WalletPayToken | undefined => {
      const { chain, chainId, assetNamespace, assetReference } =
        parseCaipAssetType(id);
      if (assetNamespace === 'erc721' || assetNamespace === 'erc1155') {
        return undefined;
      }

      const owner = accountId ?? accountForScope(chainId)?.id;
      const balance = owner ? assetsBalance[owner]?.[id] : undefined;
      const metadata = assetsInfo[id];
      const evmChainId =
        chain.namespace === KnownCaipNamespace.Eip155
          ? toHex(chain.reference)
          : undefined;
      if (
        !balance ||
        !metadata ||
        assetPreferences[id]?.hidden ||
        !networks[evmChainId ?? chainId]
      ) {
        return id === usdcSolanaAsset.id
          ? {
              ...usdcSolanaAsset,
              balanceInSelectedCurrency: getFormatters().formatCurrency(
                0,
                selectedCurrency,
              ),
            }
          : undefined;
      }

      const price = assetsPrice[id];
      const amount = Number(balance.amount);
      const isStablecoin =
        evmChainId &&
        stablecoins[evmChainId]?.includes(assetReference.toLowerCase() as Hex);
      const usdRate =
        price?.assetPriceType === 'fungible' ? price.usdPrice : undefined;
      const rate =
        selectedCurrency.toLowerCase() === 'usd'
          ? isStablecoin
            ? 1
            : usdRate
          : price?.price;
      const fiatValue =
        Number.isFinite(amount) &&
        (showFiatOnTestnets || !isNetworkTestnet(chainId)) &&
        (rate !== undefined || amount === 0)
          ? amount * (rate ?? 0)
          : undefined;

      return {
        id,
        chainId,
        balance,
        metadata,
        price: price ?? unpricedAsset,
        fiatValue: fiatValue ?? 0,
        balanceInSelectedCurrency: formatFiat(fiatValue, selectedCurrency),
      };
    },
);

export const selectWalletPayToken = createSelector(
  [selectWalletPayTokenLookup, (_state: RootState, id: CaipAssetType) => id],
  (getToken, id) => getToken(id),
);

export const selectWalletPayTokens = createSelector(
  [
    (state: RootState) =>
      selectConfirmationAssetsWithBalanceByAccountGroupId(state, undefined),
    selectWalletPayTokenLookup,
  ],
  (assets, getToken) => {
    const tokens = assets
      .flatMap(({ caipAssetId, accountId }) => {
        const token =
          caipAssetId && accountId
            ? getToken(caipAssetId, accountId)
            : undefined;
        return token ? [token] : [];
      })
      .sort((a, b) => b.fiatValue - a.fiatValue);

    const defaultToken = getToken(usdcSolanaAsset.id);
    if (defaultToken && !tokens.some((token) => token.id === defaultToken.id)) {
      tokens.push(defaultToken);
    }

    return tokens;
  },
);
