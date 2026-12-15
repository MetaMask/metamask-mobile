import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { renderHook } from '@testing-library/react-native';
import { POLYGON_PUSD } from '../../constants/predict';
import { useIsGaslessSupported } from '../gas/useIsGaslessSupported';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useHasInsufficientBalance } from '../useHasInsufficientBalance';
import { usePredictDepositHasMax } from './usePredictDepositHasMax';
import { useTransactionPayRequiredTokens } from './useTransactionPayData';
import { useTransactionPayToken } from './useTransactionPayToken';

jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('./useTransactionPayToken');
jest.mock('./useTransactionPayData');
jest.mock('../useHasInsufficientBalance');
jest.mock('../gas/useIsGaslessSupported');

const POLYGON_USDCE_ASSET_ID =
  'eip155:137/erc20:0x2791bca1f2de4661ed88a30c99a7a9449aa84174';
const POLYGON_PUSD_ASSET_ID = `eip155:137/erc20:${POLYGON_PUSD.address.toLowerCase()}`;

describe('usePredictDepositHasMax', () => {
  const mockUseTransactionMetadataRequest = jest.mocked(
    useTransactionMetadataRequest,
  );
  const mockUseTransactionPayToken = jest.mocked(useTransactionPayToken);
  const mockUseTransactionPayRequiredTokens = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const mockUseHasInsufficientBalance = jest.mocked(useHasInsufficientBalance);
  const mockUseIsGaslessSupported = jest.mocked(useIsGaslessSupported);

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'predict-tx-1',
      chainId: CHAIN_IDS.POLYGON,
      type: TransactionType.predictDeposit,
      txParams: { from: '0x1111111111111111111111111111111111111111' },
    } as unknown as TransactionMeta);
    mockUseTransactionPayToken.mockReturnValue({
      payToken: { assetId: POLYGON_USDCE_ASSET_ID },
      setPayToken: jest.fn(),
    } as unknown as ReturnType<typeof useTransactionPayToken>);
    mockUseTransactionPayRequiredTokens.mockReturnValue([
      {
        address: POLYGON_PUSD.address,
        chainId: CHAIN_IDS.POLYGON,
        skipIfBalance: false,
      },
    ] as unknown as ReturnType<typeof useTransactionPayRequiredTokens>);
    mockUseHasInsufficientBalance.mockReturnValue({
      hasInsufficientBalance: false,
      nativeCurrency: 'POL',
    });
    mockUseIsGaslessSupported.mockReturnValue({
      isSupported: false,
      isSmartTransaction: false,
      pending: false,
    });
  });

  it('returns true for a single-transaction bridged deposit', () => {
    const { result } = renderHook(() => usePredictDepositHasMax());

    expect(result.current).toBe(true);
  });

  it('returns true for same-token Polygon pUSD when user has sufficient POL', () => {
    mockUseTransactionPayToken.mockReturnValue({
      payToken: { assetId: POLYGON_PUSD_ASSET_ID },
      setPayToken: jest.fn(),
    } as unknown as ReturnType<typeof useTransactionPayToken>);

    const { result } = renderHook(() => usePredictDepositHasMax());

    expect(result.current).toBe(true);
  });

  it('returns true for same-token Polygon pUSD with 0 POL when gas is sponsored', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'predict-tx-1',
      chainId: CHAIN_IDS.POLYGON,
      type: TransactionType.predictDeposit,
      isGasFeeSponsored: true,
      txParams: { from: '0x1111111111111111111111111111111111111111' },
    } as unknown as TransactionMeta);
    mockUseTransactionPayToken.mockReturnValue({
      payToken: { assetId: POLYGON_PUSD_ASSET_ID },
      setPayToken: jest.fn(),
    } as unknown as ReturnType<typeof useTransactionPayToken>);
    mockUseHasInsufficientBalance.mockReturnValue({
      hasInsufficientBalance: true,
      nativeCurrency: 'POL',
    });
    mockUseIsGaslessSupported.mockReturnValue({
      isSupported: true,
      isSmartTransaction: false,
      pending: false,
    });

    const { result } = renderHook(() => usePredictDepositHasMax());

    expect(result.current).toBe(true);
  });

  it('returns false for unsponsored same-token Polygon pUSD when user lacks POL', () => {
    mockUseTransactionPayToken.mockReturnValue({
      payToken: { assetId: POLYGON_PUSD_ASSET_ID },
      setPayToken: jest.fn(),
    } as unknown as ReturnType<typeof useTransactionPayToken>);
    mockUseHasInsufficientBalance.mockReturnValue({
      hasInsufficientBalance: true,
      nativeCurrency: 'POL',
    });

    const { result } = renderHook(() => usePredictDepositHasMax());

    expect(result.current).toBe(false);
  });

  it('returns false for multi-transaction predict deposit batches', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'predict-tx-batch',
      chainId: CHAIN_IDS.POLYGON,
      type: TransactionType.predictDeposit,
      txParams: { from: '0x1111111111111111111111111111111111111111' },
      nestedTransactions: [
        { to: POLYGON_PUSD.address, data: '0xa9059cbb' },
        { to: '0x2222222222222222222222222222222222222222', data: '0x1234' },
      ],
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => usePredictDepositHasMax());

    expect(result.current).toBe(false);
  });
});
