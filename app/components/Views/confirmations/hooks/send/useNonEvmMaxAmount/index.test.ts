import BN from 'bnjs4';
import { BtcScope, SolScope, TrxScope, XlmScope } from '@metamask/keyring-api';

import { renderHookWithProvider } from '../../../../../../util/test/renderWithProvider';
import { evmSendStateMock } from '../../../__mocks__/send.mock';
import { useSendContext } from '../../../context/send-context';
import { useBalance } from '../useBalance';
import { useNonEvmMaxAmount } from '.';
// eslint-disable-next-line import-x/no-namespace
import * as BitcoinGetter from './getBitcoinMaxSendableAmount';
// eslint-disable-next-line import-x/no-namespace
import * as SolanaGetter from './getSolanaMaxSendableAmount';
// eslint-disable-next-line import-x/no-namespace
import * as StellarGetter from './getStellarMaxSendableAmount';
// eslint-disable-next-line import-x/no-namespace
import * as TronGetter from './getTronMaxSendableAmountWithFallback';

const TRON_ACCOUNT = {
  id: 'tron-account-id',
  address: 'TK3xRFq22eEiATz6kfamDeAAQrPdfdGPeq',
  metadata: { snap: { id: 'npm:@metamask/tron-wallet-snap' } },
};

const TRON_ASSET = {
  assetId: 'tron:728126428/slip44:195',
  chainId: 'tron:728126428',
  address: 'TK3xRFq22eEiATz6kfamDeAAQrPdfdGPeq',
  decimals: 6,
  isNative: true,
  symbol: 'TRX',
};

const BITCOIN_ACCOUNT = {
  id: 'bitcoin-account-id',
  address: 'bc1qsqvczpxkgvp3lw230p7jffuuqnw9pp4j5tawmf',
  metadata: { snap: { id: 'npm:@metamask/bitcoin-wallet-snap' } },
};

const BITCOIN_ASSET = {
  assetId: 'bip122:000000000019d6689c085ae165831e93/slip44:0',
  chainId: 'bip122:000000000019d6689c085ae165831e93',
  address: 'bc1qsqvczpxkgvp3lw230p7jffuuqnw9pp4j5tawmf',
  decimals: 8,
  isNative: true,
  symbol: 'BTC',
};

const SOLANA_ACCOUNT = {
  id: 'solana-account-id',
  address: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
  metadata: { snap: { id: 'npm:@metamask/solana-wallet-snap' } },
};

const SOLANA_ASSET = {
  assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
  chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  address: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
  decimals: 9,
  isNative: true,
  symbol: 'SOL',
};

const STELLAR_ACCOUNT = {
  id: 'stellar-account-id',
  address: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NYMPL5AFHTDXUDT7JOZZYNQLEI',
  metadata: { snap: { id: 'npm:@metamask/stellar-wallet-snap' } },
};

const STELLAR_ASSET = {
  assetId: 'stellar:pubnet/slip44:148',
  chainId: 'stellar:pubnet',
  address: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NYMPL5AFHTDXUDT7JOZZYNQLEI',
  decimals: 7,
  isNative: true,
  symbol: 'XLM',
};

jest.mock('@metamask/assets-controllers', () => ({
  getNativeTokenAddress: () => '0xeDd1935e28b253C7905Cf5a944f0B5830FFA916a',
}));

jest.mock('../../../context/send-context', () => ({
  useSendContext: jest.fn(),
}));

jest.mock('../useBalance', () => ({
  useBalance: jest.fn(),
}));

jest.mock('../../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(() => undefined),
}));

jest.mock('./getSolanaMaxSendableAmount', () => ({
  getSolanaMaxSendableAmount: jest.fn(),
}));

jest.mock('./getBitcoinMaxSendableAmount', () => ({
  getBitcoinMaxSendableAmount: jest.fn(),
}));

jest.mock('./getStellarMaxSendableAmount', () => ({
  getStellarMaxSendableAmount: jest.fn(),
}));

jest.mock('./getTronMaxSendableAmountWithFallback', () => ({
  getTronMaxSendableAmountWithFallback: jest.fn(),
}));

const mockState = {
  state: evmSendStateMock,
};

const mockUseSendContext = jest.mocked(useSendContext);
const mockUseBalance = jest.mocked(useBalance);
const mockGetSolanaMaxSendableAmount = jest.mocked(
  SolanaGetter.getSolanaMaxSendableAmount,
);
const mockGetBitcoinMaxSendableAmount = jest.mocked(
  BitcoinGetter.getBitcoinMaxSendableAmount,
);
const mockGetStellarMaxSendableAmount = jest.mocked(
  StellarGetter.getStellarMaxSendableAmount,
);
const mockGetTronMaxSendableAmountWithFallback = jest.mocked(
  TronGetter.getTronMaxSendableAmountWithFallback,
);

const setBalance = (rawBalance: string) => {
  mockUseBalance.mockReturnValue({
    balance: rawBalance,
    decimals: 6,
    rawBalanceBN: new BN(rawBalance),
  });
};

describe('useNonEvmMaxAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSolanaMaxSendableAmount.mockResolvedValue({ amount: '8.5' });
    mockGetBitcoinMaxSendableAmount.mockResolvedValue({ amount: '7.5' });
    mockGetStellarMaxSendableAmount.mockResolvedValue({ amount: '6.5' });
    mockGetTronMaxSendableAmountWithFallback.mockResolvedValue({
      amount: '9.5',
    });
  });

  it('routes a Solana asset to the Solana getter', async () => {
    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
      fromAccount: SOLANA_ACCOUNT,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('10000000000');

    const { result } = renderHookWithProvider(
      () => useNonEvmMaxAmount(),
      mockState,
    );

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('8.5');
    expect(mockGetSolanaMaxSendableAmount).toHaveBeenCalledWith({
      fromAccount: SOLANA_ACCOUNT,
      assetId: SOLANA_ASSET.assetId,
      toAddress: undefined,
      balance: {
        rawBalanceBN: new BN('10000000000'),
        decimals: SOLANA_ASSET.decimals,
        isNative: true,
      },
    });
  });

  it('routes a Bitcoin asset to the Bitcoin getter', async () => {
    mockUseSendContext.mockReturnValue({
      asset: BITCOIN_ASSET,
      fromAccount: BITCOIN_ACCOUNT,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('100000000');

    const { result } = renderHookWithProvider(
      () => useNonEvmMaxAmount(),
      mockState,
    );

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('7.5');
    expect(mockGetBitcoinMaxSendableAmount).toHaveBeenCalledWith({
      fromAccount: BITCOIN_ACCOUNT,
      assetId: BITCOIN_ASSET.assetId,
      toAddress: undefined,
      balance: {
        rawBalanceBN: new BN('100000000'),
        decimals: BITCOIN_ASSET.decimals,
        isNative: true,
      },
    });
  });

  it('routes a Stellar asset to the Stellar getter', async () => {
    mockUseSendContext.mockReturnValue({
      asset: STELLAR_ASSET,
      fromAccount: STELLAR_ACCOUNT,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('100000000');

    const { result } = renderHookWithProvider(
      () => useNonEvmMaxAmount(),
      mockState,
    );

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('6.5');
    expect(mockGetStellarMaxSendableAmount).toHaveBeenCalledWith({
      fromAccount: STELLAR_ACCOUNT,
      assetId: STELLAR_ASSET.assetId,
      toAddress: undefined,
      balance: {
        rawBalanceBN: new BN('100000000'),
        decimals: STELLAR_ASSET.decimals,
        isNative: true,
      },
    });
  });

  it('routes a Tron asset to the Tron getter', async () => {
    mockUseSendContext.mockReturnValue({
      asset: TRON_ASSET,
      fromAccount: TRON_ACCOUNT,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('10000000');

    const { result } = renderHookWithProvider(
      () => useNonEvmMaxAmount(),
      mockState,
    );

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('9.5');
    expect(mockGetTronMaxSendableAmountWithFallback).toHaveBeenCalledWith({
      fromAccount: TRON_ACCOUNT,
      assetId: TRON_ASSET.assetId,
      toAddress: undefined,
      balance: {
        rawBalanceBN: new BN('10000000'),
        decimals: TRON_ASSET.decimals,
        isNative: true,
      },
    });
  });

  it.each([
    SolScope.Mainnet,
    SolScope.Devnet,
    SolScope.Testnet,
    BtcScope.Mainnet,
    BtcScope.Testnet,
    BtcScope.Testnet4,
    BtcScope.Signet,
    BtcScope.Regtest,
    XlmScope.Pubnet,
    XlmScope.Testnet,
    'stellar:futurenet',
    TrxScope.Mainnet,
    TrxScope.Nile,
    TrxScope.Shasta,
  ])('supports Max for the %s scope', async (chainId) => {
    mockUseSendContext.mockReturnValue({
      asset: { ...SOLANA_ASSET, chainId },
      fromAccount: SOLANA_ACCOUNT,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('10000000000');

    const { result } = renderHookWithProvider(
      () => useNonEvmMaxAmount(),
      mockState,
    );

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toEqual(
      expect.any(String),
    );
  });

  it('forwards a known recipient to the getter', async () => {
    mockUseSendContext.mockReturnValue({
      asset: TRON_ASSET,
      fromAccount: TRON_ACCOUNT,
      to: 'TK3xRFq22eEiATz6kfamDeAAQrPdfdGPeq',
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('10000000');

    const { result } = renderHookWithProvider(
      () => useNonEvmMaxAmount(),
      mockState,
    );

    await result.current.getNonEvmMaxAmount();

    expect(mockGetTronMaxSendableAmountWithFallback).toHaveBeenCalledWith(
      expect.objectContaining({
        toAddress: 'TK3xRFq22eEiATz6kfamDeAAQrPdfdGPeq',
      }),
    );
  });

  it('has no quote without a sender', async () => {
    mockUseSendContext.mockReturnValue({
      asset: TRON_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('10000000');

    const { result } = renderHookWithProvider(
      () => useNonEvmMaxAmount(),
      mockState,
    );

    await expect(result.current.getNonEvmMaxAmount()).resolves.toBeUndefined();
    expect(mockGetTronMaxSendableAmountWithFallback).not.toHaveBeenCalled();
  });

  it('has no quote for a network without a getter', async () => {
    mockUseSendContext.mockReturnValue({
      asset: {
        ...SOLANA_ASSET,
        chainId: 'eip155:1',
        assetId: 'eip155:1/slip44:60',
      },
      fromAccount: SOLANA_ACCOUNT,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('10');

    const { result } = renderHookWithProvider(
      () => useNonEvmMaxAmount(),
      mockState,
    );

    expect(result.current.isNonEvmMaxSupported).toBe(false);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBeUndefined();
    expect(mockGetSolanaMaxSendableAmount).not.toHaveBeenCalled();
    expect(mockGetBitcoinMaxSendableAmount).not.toHaveBeenCalled();
    expect(mockGetStellarMaxSendableAmount).not.toHaveBeenCalled();
    expect(mockGetTronMaxSendableAmountWithFallback).not.toHaveBeenCalled();
  });
});
