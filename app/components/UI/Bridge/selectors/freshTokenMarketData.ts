import { createSelector } from '@reduxjs/toolkit';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import {
  isCaipAssetType,
  KnownCaipNamespace,
  parseCaipAssetType,
  type Hex,
} from '@metamask/utils';
import type { AssetsControllerState } from '@metamask/assets-controller';
import type { CurrencyRateState } from '@metamask/assets-controllers';
import type { NetworkState } from '@metamask/network-controller';
import { getAssetsPrice } from '../../../../selectors/assets/assets-controller';
import { selectCurrencyRates } from '../../../../selectors/currencyRateController';
import { selectEvmNetworkConfigurationsByChainId } from '../../../../selectors/networkController';
import { decimalToPrefixedHex } from '../../../../util/conversions';

export type FreshTokenMarketData = Record<
  Hex,
  Record<Hex, { price: number; lastUpdated: number }>
>;

export const selectFreshTokenMarketData = createSelector(
  [
    getAssetsPrice,
    selectCurrencyRates,
    selectEvmNetworkConfigurationsByChainId,
  ],
  (
    assetsPrice: AssetsControllerState['assetsPrice'],
    currencyRates: CurrencyRateState['currencyRates'],
    networkConfigurationsByChainId: NetworkState['networkConfigurationsByChainId'],
  ): FreshTokenMarketData => {
    const result: FreshTokenMarketData = {};

    for (const [assetId, price] of Object.entries(assetsPrice)) {
      if (!price || !isCaipAssetType(assetId)) {
        continue;
      }

      const assetType = parseCaipAssetType(assetId);

      if (
        assetType.chain.namespace !== KnownCaipNamespace.Eip155 ||
        assetType.assetNamespace === 'slip44'
      ) {
        continue;
      }

      const hexChainId = decimalToPrefixedHex(assetType.chain.reference) as Hex;
      const nativeCurrency =
        networkConfigurationsByChainId[hexChainId]?.nativeCurrency;
      const nativeRate = nativeCurrency
        ? currencyRates?.[nativeCurrency]?.conversionRate
        : undefined;

      if (!nativeRate || price.price === undefined) {
        continue;
      }

      const tokenAddress = toChecksumHexAddress(
        assetType.assetReference,
      ) as Hex;

      result[hexChainId] ??= {};
      result[hexChainId][tokenAddress] = {
        price: price.price / nativeRate,
        lastUpdated: price.lastUpdated,
      };
    }

    return result;
  },
);
