import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import type { AccountState, Position } from '@metamask/perps-controller';
import { usePerpsCrossMarginSummary } from './usePerpsCrossMarginSummary';
import { usePerpsLiveAccount, usePerpsLivePositions } from './stream';
import { selectPerpsCrossMarginEnabledFlag } from '../selectors/featureFlags';
import { selectPerpsOrderProvider } from '../selectors/perpsController';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import {
  CROSS_MARGIN_SUMMARY_SLOW_NETWORK_LOW_HARDWARE_THROTTLE_MS,
  CROSS_MARGIN_SUMMARY_THROTTLE_MS,
} from '../constants/perpsConfig';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('./stream', () => ({
  usePerpsLiveAccount: jest.fn(),
  usePerpsLivePositions: jest.fn(),
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));

const mockUseSelector = useSelector as jest.Mock;
const mockUsePerpsLiveAccount = usePerpsLiveAccount as jest.Mock;
const mockUsePerpsLivePositions = usePerpsLivePositions as jest.Mock;
const mockUseNetworkTier = useNetworkTier as jest.Mock;
const mockGetHardwareTier = getHardwareTier as jest.Mock;

const crossAccount = {
  totalBalance: '1000',
  spotCollateral: '0',
  crossMarginSummary: {
    accountValue: '1000',
    maintenanceMargin: '630',
    marginUsed: '730',
    notional: '12500',
  },
} as AccountState;

const givenFlag = (enabled: boolean) => {
  mockUseSelector.mockImplementation((selector: unknown) =>
    selector === selectPerpsCrossMarginEnabledFlag ? enabled : undefined,
  );
};

describe('usePerpsCrossMarginSummary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    givenFlag(true);
    mockUsePerpsLiveAccount.mockReturnValue({
      account: crossAccount,
      isInitialLoading: false,
    });
    mockUsePerpsLivePositions.mockReturnValue({ positions: [] });
    mockUseNetworkTier.mockReturnValue(null);
    mockGetHardwareTier.mockReturnValue(null);
  });

  it('returns cross margin metrics and tone for a cross account', () => {
    const { result } = renderHook(() => usePerpsCrossMarginSummary());

    expect(result.current).toEqual(
      expect.objectContaining({
        accountRatio: 0.63,
        maintenanceMargin: 630,
        accountLeverage: 12.5,
        crossMarginUsage: 0.73,
        tone: 'warning',
        hasCrossExposure: true,
        isCrossMarginEnabled: true,
      }),
    );
  });

  it('keeps the ratio, usage and tone unknown until the account publishes spot collateral', () => {
    const { spotCollateral: _spotCollateral, ...accountWithoutSpot } =
      crossAccount;
    mockUsePerpsLiveAccount.mockReturnValue({
      account: accountWithoutSpot,
      isInitialLoading: false,
    });

    const { result } = renderHook(() => usePerpsCrossMarginSummary());

    expect(result.current.accountRatio).toBeUndefined();
    expect(result.current.crossMarginUsage).toBeUndefined();
    expect(result.current.tone).toBeUndefined();
    expect(result.current.maintenanceMargin).toBe(630);
  });

  it('reports cross exposure from a cross position when maintenance margin is zero', () => {
    mockUsePerpsLiveAccount.mockReturnValue({
      account: {
        ...crossAccount,
        crossMarginSummary: {
          ...crossAccount.crossMarginSummary,
          maintenanceMargin: '0',
        },
      },
      isInitialLoading: false,
    });
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [{ symbol: 'BTC', leverage: { type: 'cross', value: 10 } }],
    });

    const { result } = renderHook(() => usePerpsCrossMarginSummary());

    expect(result.current.hasCrossExposure).toBe(true);
  });

  it('reports no cross exposure for an isolated-only account', () => {
    mockUsePerpsLiveAccount.mockReturnValue({
      account: {
        ...crossAccount,
        crossMarginSummary: {
          accountValue: '1000',
          maintenanceMargin: '0',
          marginUsed: '0',
          notional: '0',
        },
      },
      isInitialLoading: false,
    });
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [
        { symbol: 'BTC', leverage: { type: 'isolated', value: 10 } },
      ] as Position[],
    });

    const { result } = renderHook(() => usePerpsCrossMarginSummary());

    expect(result.current.hasCrossExposure).toBe(false);
    expect(result.current.tone).toBe('safe');
  });

  describe('aggregated account', () => {
    const totals = {
      spendableBalance: '0',
      withdrawableBalance: '0',
      marginUsed: '0',
      unrealizedPnl: '0',
      returnOnEquity: '0',
    };
    const hyperliquidState: AccountState = {
      ...totals,
      totalBalance: '1000',
      spotCollateral: '0',
      crossMarginSummary: {
        accountValue: '1000',
        maintenanceMargin: '630',
        marginUsed: '730',
        notional: '12500',
      },
    };
    const aggregatedAccount: AccountState = {
      ...totals,
      totalBalance: '1500',
      providerStates: {
        hyperliquid: {
          status: 'available',
          state: hyperliquidState,
          providerId: 'hyperliquid',
        },
        lighter: {
          status: 'available',
          state: { ...totals, totalBalance: '500' },
          providerId: 'lighter',
        },
      },
    };
    const lighterCrossPosition: Partial<Position> = {
      symbol: 'BTC',
      providerId: 'lighter',
      leverage: { type: 'cross', value: 5 },
    };

    beforeEach(() => {
      mockUsePerpsLiveAccount.mockReturnValue({
        account: aggregatedAccount,
        isInitialLoading: false,
      });
    });

    it('summarizes the venue the caller names', () => {
      const { result } = renderHook(() =>
        usePerpsCrossMarginSummary({ providerId: 'hyperliquid' }),
      );

      expect(result.current.accountRatio).toBe(0.63);
      expect(result.current.tone).toBe('warning');
    });

    it('summarizes the venue orders route to by default', () => {
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectPerpsCrossMarginEnabledFlag) return true;
        if (selector === selectPerpsOrderProvider) return 'hyperliquid';
        return undefined;
      });

      const { result } = renderHook(() => usePerpsCrossMarginSummary());

      expect(result.current.accountRatio).toBe(0.63);
    });

    it('ignores a cross position held on another venue', () => {
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          ...aggregatedAccount,
          providerStates: {
            hyperliquid: {
              status: 'available',
              state: {
                ...hyperliquidState,
                crossMarginSummary: {
                  accountValue: '1000',
                  maintenanceMargin: '0',
                  marginUsed: '0',
                  notional: '0',
                },
              },
              providerId: 'hyperliquid',
            },
          },
        },
        isInitialLoading: false,
      });
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [lighterCrossPosition],
      });

      const { result } = renderHook(() =>
        usePerpsCrossMarginSummary({ providerId: 'hyperliquid' }),
      );

      expect(result.current.hasCrossExposure).toBe(false);
    });
  });

  it('returns empty metrics when the flag is off', () => {
    givenFlag(false);

    const { result } = renderHook(() => usePerpsCrossMarginSummary());

    expect(result.current.isCrossMarginEnabled).toBe(false);
    expect(result.current.hasCrossExposure).toBe(false);
    expect(result.current.accountRatio).toBeUndefined();
    expect(mockUsePerpsLiveAccount).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
    expect(mockUsePerpsLivePositions).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('skips the positions subscription when the caller disables it', () => {
    renderHook(() => usePerpsCrossMarginSummary({ enabled: false }));

    expect(mockUsePerpsLivePositions).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('streams at the product default while the device tiers are unknown', () => {
    renderHook(() => usePerpsCrossMarginSummary());

    expect(mockUsePerpsLiveAccount).toHaveBeenCalledWith({
      enabled: true,
      throttleMs: CROSS_MARGIN_SUMMARY_THROTTLE_MS,
    });
  });

  it('slows both streams on a slow network with low-end hardware', () => {
    mockUseNetworkTier.mockReturnValue('SLOW_CELLULAR');
    mockGetHardwareTier.mockReturnValue('LOW');

    renderHook(() => usePerpsCrossMarginSummary());

    const expected = {
      enabled: true,
      throttleMs: CROSS_MARGIN_SUMMARY_SLOW_NETWORK_LOW_HARDWARE_THROTTLE_MS,
    };
    expect(mockUsePerpsLiveAccount).toHaveBeenCalledWith(expected);
    expect(mockUsePerpsLivePositions).toHaveBeenCalledWith(expected);
  });
});
