import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { MUSD_TOKEN_ADDRESS } from '../../Earn/constants/musd';
import {
  selectMoneyDepositAssetsMeetingMinimumBalance,
  selectMoneyDepositPayTokens,
} from '../selectors/depositTokens';
import { useQuickDepositStablecoins } from './useQuickDepositStablecoins';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

const ETH_USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

const assets = [
  {
    address: ETH_USDC,
    chainId: CHAIN_IDS.MAINNET,
    decimals: 6,
    rawBalance: '0x5f5e100',
    symbol: 'USDC',
  },
  {
    address: MUSD_TOKEN_ADDRESS,
    chainId: CHAIN_IDS.MAINNET,
    decimals: 6,
    rawBalance: '0x2faf080',
    symbol: 'mUSD',
  },
  {
    address: MUSD_TOKEN_ADDRESS,
    chainId: CHAIN_IDS.MONAD,
    decimals: 6,
    rawBalance: '0xf4240',
    symbol: 'mUSD',
  },
];

const supportedTokens = [
  { address: ETH_USDC, chainId: CHAIN_IDS.MAINNET, name: 'USDC' },
  { address: MUSD_TOKEN_ADDRESS, chainId: CHAIN_IDS.MAINNET, name: 'mUSD' },
  { address: MUSD_TOKEN_ADDRESS, chainId: CHAIN_IDS.MONAD, name: 'mUSD' },
];

describe('useQuickDepositStablecoins', () => {
  beforeEach(() => {
    jest.mocked(useSelector).mockImplementation((selector) => {
      if (selector === selectMoneyDepositAssetsMeetingMinimumBalance) {
        return assets;
      }
      if (selector === selectMoneyDepositPayTokens) {
        return supportedTokens;
      }
      return undefined;
    });
  });

  it('picks the stablecoin with the largest balance', () => {
    const { result } = renderHook(() => useQuickDepositStablecoins());

    expect(result.current?.symbol).toBe('USDC');
  });

  it('picks mUSD on the Money account chain when only mUSD is allowed', () => {
    const { result } = renderHook(() =>
      useQuickDepositStablecoins({ musdOnly: true }),
    );

    expect(result.current?.symbol).toBe('mUSD');
    expect(result.current?.preferredPaymentToken.chainId).toBe(CHAIN_IDS.MONAD);
  });
});
