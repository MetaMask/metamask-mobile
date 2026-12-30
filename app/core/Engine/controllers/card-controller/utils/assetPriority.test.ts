import { FundingAssetStatus, type CardFundingAsset } from '../provider-types';
import { pickPrimaryFromReordered, reorderAssets } from './assetPriority';

const LINEA = 'eip155:59144' as const;
const BASE = 'eip155:8453' as const;

function makeAsset(
  overrides: Partial<CardFundingAsset> = {},
): CardFundingAsset {
  return {
    symbol: 'USDC',
    name: 'USD Coin',
    address: '0xtoken',
    walletAddress: '0xwallet',
    decimals: 6,
    chainId: LINEA,
    spendableBalance: '10',
    spendingCap: '100',
    priority: 99,
    status: FundingAssetStatus.Active,
    ...overrides,
  };
}

describe('reorderAssets', () => {
  it('sets selected asset to priority 1 and renumbers others in list order', () => {
    const a = makeAsset({ symbol: 'A', priority: 1, spendableBalance: '1' });
    const b = makeAsset({ symbol: 'B', priority: 2, spendableBalance: '2' });
    const c = makeAsset({ symbol: 'C', priority: 3, spendableBalance: '3' });

    const result = reorderAssets(b, [a, b, c]);

    expect(result.map((x) => x.symbol)).toEqual(['B', 'A', 'C']);
    expect(result.find((x) => x.symbol === 'B')?.priority).toBe(1);
    expect(result.find((x) => x.symbol === 'A')?.priority).toBe(2);
    expect(result.find((x) => x.symbol === 'C')?.priority).toBe(3);
  });

  it('matches symbol case-insensitively against the selected asset', () => {
    const dai = makeAsset({ symbol: 'DAI', spendableBalance: '5' });
    const selected = makeAsset({ symbol: 'usdc' });
    const upperSameToken = makeAsset({ symbol: 'USDC', spendableBalance: '1' });

    const result = reorderAssets(selected, [dai, upperSameToken, selected]);

    expect(result[0]?.priority).toBe(1);
    expect(result[0]?.symbol.toLowerCase()).toBe('usdc');
    expect(result.find((x) => x.symbol === 'DAI')?.priority).toBe(2);
    expect(result.find((x) => x.symbol === 'USDC')?.priority).toBe(1);
  });

  it('does not treat same symbol on a different chain as selected', () => {
    const onLinea = makeAsset({ symbol: 'USDC', chainId: LINEA });
    const onBase = makeAsset({
      symbol: 'USDC',
      chainId: BASE,
      walletAddress: '0xwallet',
    });

    const result = reorderAssets(onBase, [onLinea, onBase]);

    expect(result[0]?.chainId).toBe(BASE);
    expect(result[0]?.priority).toBe(1);
    expect(result.find((x) => x.chainId === LINEA)?.priority).toBe(2);
  });

  it('requires matching walletAddress', () => {
    const selected = makeAsset({ walletAddress: '0xaaa' });
    const sameTokenOtherWallet = makeAsset({
      walletAddress: '0xbbb',
      symbol: selected.symbol,
      chainId: selected.chainId,
    });

    const result = reorderAssets(selected, [sameTokenOtherWallet, selected]);

    expect(result[0]?.walletAddress).toBe('0xaaa');
    expect(result[0]?.priority).toBe(1);
    expect(result[1]?.walletAddress).toBe('0xbbb');
    expect(result[1]?.priority).toBe(2);
  });
});

describe('reorderAssets with both Money Account vault tokens', () => {
  const onMonad = (symbol: string, priority: number, walletAddress = '0xma') =>
    makeAsset({ symbol, priority, walletAddress, chainId: 'eip155:143' });
  const usdc = makeAsset({ walletAddress: '0xeoa', priority: 1 });
  const order = (assets: CardFundingAsset[]) =>
    assets.map(({ symbol, priority }) => `${symbol}:${priority}`);

  it('puts the other vault token right behind the selected one', () => {
    const premium = onMonad('PVMUSD', 2);
    const standard = onMonad('VEDA', 4);
    const other = { ...usdc, symbol: 'USDT', priority: 3 };

    const result = reorderAssets(premium, [usdc, premium, other, standard]);

    expect(order(result)).toEqual(['PVMUSD:1', 'VEDA:2', 'USDC:3', 'USDT:4']);
  });

  it('keeps the vault tokens in order when another token is selected', () => {
    const premium = onMonad('PVMUSD', 1);
    const standard = onMonad('VEDA', 2);

    const result = reorderAssets(usdc, [premium, standard, usdc]);

    expect(order(result)).toEqual(['USDC:1', 'PVMUSD:2', 'VEDA:3']);
  });

  it('does not pull forward a vault token of another Money Account', () => {
    const premium = onMonad('PVMUSD', 2);
    const otherAccount = onMonad('VEDA', 3, '0xother');

    const result = reorderAssets(premium, [usdc, premium, otherAccount]);

    expect(order(result)).toEqual(['PVMUSD:1', 'USDC:2', 'VEDA:3']);
  });
});

describe('pickPrimaryFromReordered', () => {
  it('returns null when there are no assets', () => {
    expect(pickPrimaryFromReordered([])).toBeNull();
  });

  it('returns the first asset when its balance is positive', () => {
    const first = makeAsset({ symbol: 'FIRST', spendableBalance: '1' });
    const second = makeAsset({ symbol: 'SECOND', spendableBalance: '99' });

    expect(pickPrimaryFromReordered([first, second])).toBe(first);
  });

  it('skips a zero first balance and returns the first asset with a positive balance', () => {
    const empty = makeAsset({ symbol: 'EMPTY', spendableBalance: '0' });
    const funded = makeAsset({ symbol: 'FUNDED', spendableBalance: '0.25' });

    expect(pickPrimaryFromReordered([empty, funded])).toBe(funded);
  });

  it('treats "0.0" as zero when searching for a positive balance', () => {
    const zeroish = makeAsset({ symbol: 'Z', spendableBalance: '0.0' });
    const funded = makeAsset({ symbol: 'F', spendableBalance: '1' });

    expect(pickPrimaryFromReordered([zeroish, funded])).toBe(funded);
  });

  it('falls back to the first asset when all balances are zero', () => {
    const a = makeAsset({ symbol: 'A', spendableBalance: '0' });
    const b = makeAsset({ symbol: 'B', spendableBalance: '0.0' });

    expect(pickPrimaryFromReordered([a, b])).toBe(a);
  });
});
