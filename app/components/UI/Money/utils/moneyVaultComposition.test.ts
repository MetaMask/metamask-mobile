import { createVaultCompositionComponent } from '../__fixtures__/moneyVaultComposition';
import type { VaultCompositionComponent } from '../types/moneyVaultComposition';
import {
  formatVaultCompositionLabel,
  formatVaultCompositionProtocolName,
  getVaultCompositionPrimaryAssetSymbol,
} from './moneyVaultComposition';

describe('formatVaultCompositionLabel', () => {
  it('formats Aave protocol versions', () => {
    expect(
      formatVaultCompositionLabel(
        createVaultCompositionComponent({
          protocol: 'aave_v3',
        }),
      ),
    ).toBe('Aave v3 · mUSD');
  });

  it('formats Morpho protocol versions', () => {
    expect(
      formatVaultCompositionLabel(
        createVaultCompositionComponent({
          protocol: 'morpho_v2',
          assets: [
            {
              asset_symbol: 'USDC',
              asset_id:
                'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603',
              amount: '1',
              value_usd: '1',
            },
          ],
        }),
      ),
    ).toBe('Morpho v2 · USDC');
  });

  it('formats liquidity buffer as cash reserve', () => {
    expect(formatVaultCompositionLabel(createVaultCompositionComponent())).toBe(
      'Cash reserve · mUSD',
    );
  });

  it('formats new protocol identifiers dynamically', () => {
    expect(
      formatVaultCompositionLabel(
        createVaultCompositionComponent({
          protocol: 'compound_v3' as VaultCompositionComponent['protocol'],
          assets: [
            {
              asset_symbol: 'USDC',
              asset_id:
                'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603',
              amount: '1',
              value_usd: '1',
            },
          ],
        }),
      ),
    ).toBe('Compound v3 · USDC');
  });

  it('uses only the first asset', () => {
    expect(
      formatVaultCompositionLabel(
        createVaultCompositionComponent({
          protocol: 'aave_v3',
          assets: [
            {
              asset_symbol: 'mUSD',
              asset_id:
                'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
              amount: '1',
              value_usd: '1',
            },
            {
              asset_symbol: 'USDC',
              asset_id:
                'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603',
              amount: '1',
              value_usd: '1',
            },
          ],
        }),
      ),
    ).toBe('Aave v3 · mUSD');
  });

  it('throws when the component has no asset symbol', () => {
    expect(() =>
      formatVaultCompositionLabel(
        createVaultCompositionComponent({ assets: [] }),
      ),
    ).toThrow(
      'Cannot format vault composition component without an asset symbol',
    );
  });
});

describe('vault composition label helpers', () => {
  it('returns the first asset symbol', () => {
    const component = createVaultCompositionComponent({
      assets: [
        {
          asset_symbol: 'mUSD',
          asset_id:
            'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
          amount: '1',
          value_usd: '1',
        },
        {
          asset_symbol: 'USDC',
          asset_id:
            'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603',
          amount: '1',
          value_usd: '1',
        },
      ],
    });

    const result = getVaultCompositionPrimaryAssetSymbol(component);

    expect(result).toBe('mUSD');
  });

  it('formats liquidity buffer as cash reserve', () => {
    const result = formatVaultCompositionProtocolName('liquidity_buffer');

    expect(result).toBe('Cash reserve');
  });

  it('formats protocol versions with readable casing', () => {
    const result = formatVaultCompositionProtocolName('morpho_v2');

    expect(result).toBe('Morpho v2');
  });

  it('throws when the primary asset is missing', () => {
    expect(() =>
      getVaultCompositionPrimaryAssetSymbol(
        createVaultCompositionComponent({ assets: [] }),
      ),
    ).toThrow(
      'Cannot format vault composition component without an asset symbol',
    );
  });
});
