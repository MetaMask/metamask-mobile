import BN from 'bnjs4';

import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { evmSendStateMock, SOLANA_ASSET } from '../../__mocks__/send.mock';
import { useSendContext } from '../../context/send-context';
import { usePercentageAmount } from './usePercentageAmount';
import { useBalance } from './useBalance';
import { useNonEvmMaxAmount } from './useNonEvmMaxAmount';

const NATIVE_ASSET = {
  chainId: '0x1',
  address: '0xeDd1935e28b253C7905Cf5a944f0B5830FFA916a',
  decimals: 2,
  isNative: true,
};

const BITCOIN_ASSET = {
  assetId: 'bip122:000000000019d6689c085ae165831e93/slip44:0',
  chainId: 'bip122:000000000019d6689c085ae165831e93',
  decimals: 8,
  isNative: true,
  symbol: 'BTC',
};

jest.mock('@metamask/assets-controllers', () => ({
  getNativeTokenAddress: () => '0xeDd1935e28b253C7905Cf5a944f0B5830FFA916a',
}));

jest.mock('../../context/send-context', () => ({
  useSendContext: jest.fn(),
}));

jest.mock('./useBalance', () => ({
  useBalance: jest.fn(),
}));

jest.mock('./useNonEvmMaxAmount', () => ({
  useNonEvmMaxAmount: jest.fn(),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(() => undefined),
}));

const mockState = {
  state: evmSendStateMock,
};

const mockUseSendContext = jest.mocked(useSendContext);
const mockUseBalance = jest.mocked(useBalance);
const mockUseNonEvmMaxAmount = jest.mocked(useNonEvmMaxAmount);
const mockGetNonEvmMaxAmount = jest.fn();

const setBalance = (rawBalance: string, decimals = 2) => {
  mockUseBalance.mockReturnValue({
    balance: rawBalance,
    decimals,
    rawBalanceBN: new BN(rawBalance),
  });
};

const setNonEvmMax = (isSupported: boolean) => {
  mockUseNonEvmMaxAmount.mockReturnValue({
    getNonEvmMaxAmount: mockGetNonEvmMaxAmount,
    isNonEvmMaxSupported: isSupported,
  });
};

describe('usePercentageAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setNonEvmMax(false);
  });

  it('returns the percentage of the balance for a token', () => {
    mockUseSendContext.mockReturnValue({
      asset: { chainId: '0x1', decimals: 2 },
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('1000');

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    expect(result.current.isMaxAmountSupported).toBe(true);
    expect(result.current.getPercentageAmount(100)).toBe('10');
    expect(result.current.getPercentageAmount(75)).toBe('7.5');
    expect(result.current.getPercentageAmount(25)).toBe('2.5');
  });

  it('returns the full balance as Max for an EVM native asset', () => {
    mockUseSendContext.mockReturnValue({
      asset: NATIVE_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('1000000000000000');

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    expect(result.current.isMaxAmountSupported).toBe(true);
    expect(result.current.getPercentageAmount(100)).toBe('10000000000000');
    expect(result.current.getPercentageAmount(50)).toBe('5000000000000');
  });

  it('returns zero for an empty balance', () => {
    mockUseSendContext.mockReturnValue({
      asset: NATIVE_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('0');

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    expect(result.current.getPercentageAmount(100)).toBe('0');
  });

  it('returns zero without an asset', () => {
    mockUseSendContext.mockReturnValue({
      asset: undefined,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('1000');

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    expect(result.current.getPercentageAmount(100)).toBe('0');
  });

  it('does not support Max for a non-EVM native asset without a quote', () => {
    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('10', 0);
    setNonEvmMax(false);

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    expect(result.current.isMaxAmountSupported).toBe(false);
    expect(result.current.getPercentageAmount(75)).toBe('0.000000000000000007');
    expect(result.current.getPercentageAmount(100)).toBeUndefined();
  });

  it('uses the non-EVM Max quote for a Solana asset', async () => {
    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('10', 0);
    mockGetNonEvmMaxAmount.mockResolvedValue('9.5');
    setNonEvmMax(true);

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    expect(result.current.isMaxAmountSupported).toBe(true);
    await expect(result.current.getMaxAmount()).resolves.toBe('9.5');
    expect(mockGetNonEvmMaxAmount).toHaveBeenCalledTimes(1);
  });

  it('uses the non-EVM Max quote for a Bitcoin asset', async () => {
    mockUseSendContext.mockReturnValue({
      asset: BITCOIN_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('100000000', 8);
    mockGetNonEvmMaxAmount.mockResolvedValue('0.99');
    setNonEvmMax(true);

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    expect(result.current.isMaxAmountSupported).toBe(true);
    await expect(result.current.getMaxAmount()).resolves.toBe('0.99');
    expect(mockGetNonEvmMaxAmount).toHaveBeenCalledTimes(1);
  });

  it('falls back to the full balance when the non-EVM network cannot quote', async () => {
    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('1000000000000000000', 18);
    mockGetNonEvmMaxAmount.mockResolvedValue(undefined);
    setNonEvmMax(true);

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    await expect(result.current.getMaxAmount()).resolves.toBe('1');
  });

  it('returns the full Bitcoin balance when the Snap cannot quote Max', async () => {
    mockUseSendContext.mockReturnValue({
      asset: BITCOIN_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('100000000', 8);
    mockGetNonEvmMaxAmount.mockResolvedValue(undefined);
    setNonEvmMax(true);

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    await expect(result.current.getMaxAmount()).resolves.toBe('1');
    expect(mockGetNonEvmMaxAmount).toHaveBeenCalledTimes(1);
  });

  it('keeps 25, 50 and 75 percent as plain balance math for a supported non-EVM asset', () => {
    mockUseSendContext.mockReturnValue({
      asset: BITCOIN_ASSET,
    } as unknown as ReturnType<typeof useSendContext>);
    setBalance('100000000', 8);
    setNonEvmMax(true);

    const { result } = renderHookWithProvider(
      () => usePercentageAmount(),
      mockState,
    );

    expect(result.current.getPercentageAmount(25)).toBe('0.25');
    expect(result.current.getPercentageAmount(50)).toBe('0.5');
    expect(result.current.getPercentageAmount(75)).toBe('0.75');
    expect(result.current.getPercentageAmount(100)).toBeUndefined();
    expect(mockGetNonEvmMaxAmount).not.toHaveBeenCalled();
  });
});
