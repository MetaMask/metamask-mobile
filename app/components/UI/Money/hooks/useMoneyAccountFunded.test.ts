import { renderHook } from '@testing-library/react-native';
import BigNumber from 'bignumber.js';
import { useSelector } from 'react-redux';
import { selectIsMoneyAccountVisible } from '../selectors/visibility';
import useMoneyAccountBalance, {
  type UseMoneyAccountBalanceResult,
} from './useMoneyAccountBalance';
import { useMoneyAccountFunded } from './useMoneyAccountFunded';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../selectors/visibility', () => ({
  selectIsMoneyAccountVisible: jest.fn(),
}));

jest.mock('./useMoneyAccountBalance', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockUseSelector = useSelector as unknown as jest.Mock;
const mockUseMoneyAccountBalance = jest.mocked(useMoneyAccountBalance);

const mockBalanceResult = ({
  tokenTotal,
  isBalanceLoading = false,
}: {
  tokenTotal?: BigNumber;
  isBalanceLoading?: boolean;
}) =>
  mockUseMoneyAccountBalance.mockReturnValue({
    tokenTotal,
    isBalanceLoading,
  } as unknown as UseMoneyAccountBalanceResult);

describe('useMoneyAccountFunded', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValue(true);
    mockBalanceResult({ tokenTotal: new BigNumber(15) });
  });

  it('reports funded for a positive Money balance', () => {
    const { result } = renderHook(() => useMoneyAccountFunded());

    expect(result.current).toEqual({
      isMoneyFunded: true,
      isMoneyBalanceLoading: false,
    });
    expect(mockUseMoneyAccountBalance).toHaveBeenCalledWith({
      enabled: true,
      refetchInterval: false,
    });
  });

  it('reports not funded for a zero Money balance', () => {
    mockBalanceResult({ tokenTotal: new BigNumber(0) });

    const { result } = renderHook(() => useMoneyAccountFunded());

    expect(result.current.isMoneyFunded).toBe(false);
  });

  it('reports loading, not funded, while the balance has no data yet', () => {
    mockBalanceResult({ tokenTotal: undefined, isBalanceLoading: true });

    const { result } = renderHook(() => useMoneyAccountFunded());

    expect(result.current).toEqual({
      isMoneyFunded: false,
      isMoneyBalanceLoading: true,
    });
  });

  it('ignores a cached balance when Money is not available to the user', () => {
    mockUseSelector.mockReturnValue(false);

    const { result } = renderHook(() => useMoneyAccountFunded());

    expect(result.current).toEqual({
      isMoneyFunded: false,
      isMoneyBalanceLoading: false,
    });
    expect(mockUseMoneyAccountBalance).toHaveBeenCalledWith({
      enabled: false,
      refetchInterval: false,
    });
  });

  it('ignores a cached balance when the caller disables the check', () => {
    const { result } = renderHook(() =>
      useMoneyAccountFunded({ enabled: false }),
    );

    expect(result.current).toEqual({
      isMoneyFunded: false,
      isMoneyBalanceLoading: false,
    });
  });

  it('does not count a zero balance as loading', () => {
    mockBalanceResult({
      tokenTotal: new BigNumber(0),
      isBalanceLoading: false,
    });

    const { result } = renderHook(() => useMoneyAccountFunded());

    expect(result.current.isMoneyBalanceLoading).toBe(false);
  });
});
