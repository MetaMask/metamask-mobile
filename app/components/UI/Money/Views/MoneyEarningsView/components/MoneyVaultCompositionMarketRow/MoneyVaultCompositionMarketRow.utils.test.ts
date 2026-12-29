import { createVaultCompositionComponent } from '../../../../__fixtures__/moneyVaultComposition';
import aaveTokenRound from '../../../../../../../images/aave-token-round.png';
import morphoLogoRound from '../../../../../../../images/morpho-logo-round.png';
import { getVaultCompositionMarketIconSource } from './MoneyVaultCompositionMarketRow.utils';

describe('getVaultCompositionMarketIconSource', () => {
  it.each([
    ['aave_v3', aaveTokenRound],
    ['morpho_v2', morphoLogoRound],
  ] as const)('returns the bundled icon for %s', (protocol, expectedIcon) => {
    const component = createVaultCompositionComponent({ protocol });

    const result = getVaultCompositionMarketIconSource(component);

    expect(result).toBe(expectedIcon);
  });

  it.each([
    [
      'mUSD',
      'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/143/erc20/0xaca92e438df0b2401ff60da7e4337b687a2435da.png',
    ],
    [
      'USDC',
      'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
    ],
  ] as const)(
    'returns the token CDN icon for %s cash reserves',
    (assetSymbol, assetId, expectedUri) => {
      const component = createVaultCompositionComponent({
        protocol: 'liquidity_buffer',
        assets: [
          {
            asset_symbol: assetSymbol,
            asset_id: assetId,
            amount: '1',
            value_usd: '1',
          },
        ],
      });

      const result = getVaultCompositionMarketIconSource(component);

      expect(result).toEqual({ uri: expectedUri });
    },
  );

  it('returns no icon for missing asset data', () => {
    const component = createVaultCompositionComponent({
      protocol: 'liquidity_buffer',
      assets: [],
    });

    const result = getVaultCompositionMarketIconSource(component);

    expect(result).toBeUndefined();
  });

  it('throws for an asset identifier that is not CAIP-19', () => {
    const component = createVaultCompositionComponent({
      protocol: 'liquidity_buffer',
      assets: [
        {
          asset_symbol: 'mUSD',
          asset_id: 'not-a-caip-19-asset-id',
          amount: '1',
          value_usd: '1',
        },
      ],
    });

    expect(() => getVaultCompositionMarketIconSource(component)).toThrow();
  });
});
