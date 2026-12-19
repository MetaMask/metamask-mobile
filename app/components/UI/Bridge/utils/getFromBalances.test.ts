import {
  ChainId,
  formatChainIdToCaip,
  getNativeAssetForChainId,
} from '@metamask/bridge-controller';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import type { CaipAssetType } from '@metamask/utils';
import { getFromBalances } from './getFromBalances';

const getTronBandwidthAssetId = (): CaipAssetType => {
  const tronAsset = getNativeAssetForChainId(ChainId.TRON);
  const chainId = tronAsset.assetId.slice(
    0,
    tronAsset.assetId.lastIndexOf('/'),
  );
  return `${chainId}/slip44:bandwidth` as CaipAssetType;
};

describe('getFromBalances', () => {
  it('overlays src token and native amounts onto assetsBalance', () => {
    const native = getNativeAssetForChainId(CHAIN_IDS.MAINNET);
    const fromToken = {
      assetId:
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as const,
    };

    expect(
      getFromBalances({
        fromNativeBalance: '1.5',
        fromTokenBalance: '2.5',
        fromToken,
        chainId: CHAIN_IDS.MAINNET,
        accountAssetsBalance: {
          [native.assetId]: { amount: '0.1' },
          [fromToken.assetId]: { amount: '0.2' },
          'eip155:1/erc20:0xabc': { amount: '10' },
        },
      }),
    ).toStrictEqual({
      [native.assetId]: '1.5',
      [fromToken.assetId]: '2.5',
      'eip155:1/erc20:0xabc': '10',
    });
  });

  it('overlays native last when fromToken is the native asset', () => {
    const native = getNativeAssetForChainId(CHAIN_IDS.MAINNET);

    expect(
      getFromBalances({
        fromNativeBalance: '1',
        fromTokenBalance: '2',
        fromToken: { assetId: native.assetId },
        chainId: CHAIN_IDS.MAINNET,
        accountAssetsBalance: {
          [native.assetId]: { amount: '0.1' },
        },
      }),
    ).toStrictEqual({
      [native.assetId]: '1',
    });
  });

  it('uses assetsBalance when overlay balances are missing', () => {
    const native = getNativeAssetForChainId(CHAIN_IDS.MAINNET);
    const fromToken = { assetId: native.assetId };

    expect(
      getFromBalances({
        fromNativeBalance: null,
        fromTokenBalance: null,
        fromToken,
        chainId: CHAIN_IDS.MAINNET,
        accountAssetsBalance: {
          [native.assetId]: { amount: '9' },
        },
      }),
    ).toStrictEqual({
      [native.assetId]: '9',
    });
  });

  it('uses 0 when overlay balances and assetsBalance are missing', () => {
    const native = getNativeAssetForChainId(CHAIN_IDS.MAINNET);
    const fromToken = { assetId: native.assetId };

    expect(
      getFromBalances({
        fromNativeBalance: null,
        fromTokenBalance: null,
        fromToken,
        chainId: CHAIN_IDS.MAINNET,
        accountAssetsBalance: {},
      }),
    ).toStrictEqual({
      [native.assetId]: '0',
    });
  });

  it('includes Tron bandwidth from assetsBalance', () => {
    const tronAsset = getNativeAssetForChainId(ChainId.TRON);
    const bandwidthAssetId = getTronBandwidthAssetId();

    expect(
      getFromBalances({
        fromNativeBalance: '100',
        fromTokenBalance: '100',
        fromToken: { assetId: tronAsset.assetId },
        chainId: formatChainIdToCaip(ChainId.TRON),
        accountAssetsBalance: {
          [tronAsset.assetId]: { amount: '100' },
          [bandwidthAssetId]: { amount: '300' },
        },
      }),
    ).toStrictEqual({
      [tronAsset.assetId]: '100',
      [bandwidthAssetId]: '300',
    });
  });

  it('includes Tron energy and bandwidth from native balance metadata', () => {
    const tronAsset = getNativeAssetForChainId(ChainId.TRON);
    const bandwidthAssetId = getTronBandwidthAssetId();
    const chainId = tronAsset.assetId.slice(
      0,
      tronAsset.assetId.lastIndexOf('/'),
    );

    expect(
      getFromBalances({
        fromNativeBalance: '100',
        fromTokenBalance: '100',
        fromToken: { assetId: tronAsset.assetId },
        chainId: formatChainIdToCaip(ChainId.TRON),
        accountAssetsBalance: {
          [tronAsset.assetId]: {
            amount: '9',
            metadata: {
              bandwidth: { available: '300', limit: '600' },
              energy: { available: '50', limit: '100' },
            },
          },
        },
      }),
    ).toStrictEqual({
      [tronAsset.assetId]: '100',
      [bandwidthAssetId]: '300',
      [`${chainId}/slip44:energy`]: '50',
    });
  });

  it('overlays from-token even when its assetId is not in assetsBalance', () => {
    const native = getNativeAssetForChainId(ChainId.STELLAR);
    const fromTokenAssetId =
      'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';

    expect(
      getFromBalances({
        fromNativeBalance: '2',
        fromToken: {
          assetId: fromTokenAssetId,
        },
        chainId: formatChainIdToCaip(ChainId.STELLAR),
        accountAssetsBalance: {
          [native.assetId]: { amount: '0.4' },
        },
      }),
    ).toStrictEqual({
      [native.assetId]: '2',
      [fromTokenAssetId]: '0',
    });
  });

  it('prefers Tron resource amounts from metadata over special-asset balances', () => {
    const tronAsset = getNativeAssetForChainId(ChainId.TRON);
    const bandwidthAssetId = getTronBandwidthAssetId();

    expect(
      getFromBalances({
        fromNativeBalance: '100',
        fromTokenBalance: '100',
        fromToken: { assetId: tronAsset.assetId },
        chainId: formatChainIdToCaip(ChainId.TRON),
        accountAssetsBalance: {
          [tronAsset.assetId]: {
            amount: '9',
            metadata: {
              bandwidth: { available: '300', limit: '600' },
            },
          },
          [bandwidthAssetId]: { amount: '50' },
        },
      }),
    ).toStrictEqual({
      [tronAsset.assetId]: '100',
      [bandwidthAssetId]: '300',
    });
  });
});
