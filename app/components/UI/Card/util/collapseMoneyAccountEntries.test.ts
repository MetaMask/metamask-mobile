import { FundingStatus, type CardFundingToken } from '../types';
import { collapseMoneyAccountEntries } from './collapseMoneyAccountEntries';

const MONEY_ACCOUNT = '0x1111111111111111111111111111111111111111';

const row = (overrides: Partial<CardFundingToken>): CardFundingToken => ({
  address: '0xtoken',
  symbol: 'VEDA',
  name: '',
  decimals: 6,
  caipChainId: 'eip155:143',
  walletAddress: MONEY_ACCOUNT,
  fundingStatus: FundingStatus.Enabled,
  spendableBalance: '0',
  isMoneyAccountEntry: true,
  ...overrides,
});

const usdc = row({
  symbol: 'USDC',
  caipChainId: 'eip155:59144',
  walletAddress: '0xeoa',
  isMoneyAccountEntry: false,
  priority: 2,
});

const symbols = (tokens: CardFundingToken[]) =>
  tokens.map((token) => token.symbol);

describe('collapseMoneyAccountEntries', () => {
  it('shows the premium token once the money is in the premium vault', () => {
    const result = collapseMoneyAccountEntries([
      row({ symbol: 'PVMUSD', spendableBalance: '50', priority: 1 }),
      usdc,
      row({ symbol: 'VEDA', priority: 3 }),
    ]);

    expect(symbols(result)).toEqual(['PVMUSD', 'USDC']);
  });

  it('shows the standard token while the money is still in the standard vault', () => {
    const result = collapseMoneyAccountEntries([
      row({ symbol: 'PVMUSD', priority: 1 }),
      usdc,
      row({ symbol: 'VEDA', spendableBalance: '50', priority: 3 }),
    ]);

    expect(symbols(result)).toEqual(['VEDA', 'USDC']);
    expect(result[0].priority).toBe(1);
  });

  it('shows the approved token when neither vault holds money', () => {
    const result = collapseMoneyAccountEntries([
      row({ symbol: 'VEDA', fundingStatus: FundingStatus.NotEnabled }),
      row({ symbol: 'PVMUSD', priority: 4 }),
    ]);

    expect(symbols(result)).toEqual(['PVMUSD']);
  });

  it('shows the first token in the spending order when both are equal', () => {
    const result = collapseMoneyAccountEntries([
      row({ symbol: 'VEDA', priority: 2 }),
      row({ symbol: 'PVMUSD', priority: 1 }),
    ]);

    expect(symbols(result)).toEqual(['PVMUSD']);
  });

  it('keeps two different Money Accounts apart', () => {
    const tokens = [
      row({ symbol: 'VEDA' }),
      row({ symbol: 'PVMUSD', walletAddress: '0xother' }),
    ];

    expect(symbols(collapseMoneyAccountEntries(tokens))).toEqual([
      'VEDA',
      'PVMUSD',
    ]);
  });

  it('returns the same list when there is nothing to collapse', () => {
    const tokens = [row({}), usdc];

    expect(collapseMoneyAccountEntries(tokens)).toBe(tokens);
  });
});
