import type { GroupedDeFiPositions } from '@metamask/assets-controllers';
import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import {
  selectDeFiV2BalanceAggregateBySelectedAccountGroup,
  type DeFiV2BalanceAggregate,
} from '../../../../../../selectors/assets/balances';
import { selectDefiPositionsByChainIds } from '../../../../../../selectors/defiPositionsController';
import { selectDeFiPositionsSectionEnabled } from '../../../../../../selectors/deFiPositionsSectionEnabled';
import { selectDeFiPositionsV2SectionEnabled } from '../../../../../../selectors/deFiPositionsV2SectionEnabled';
import {
  useNetworkTierState,
  type NetworkTier,
  type NetworkTierState,
} from '../../../../../../hooks/useNetworkTier';
import { useNetworkEnablement } from '../../../../../hooks/useNetworkEnablement/useNetworkEnablement';
import {
  useDeFiPositionsV2Lifecycle,
  type HomepageDeFiPositionsV2Lifecycle,
} from '../../../context/DeFiPositionsV2Context';
import { sumDefiPositionsUsd, useDefiSlice } from './useDefiSlice';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../../../selectors/assets/balances', () => ({
  selectDeFiV2BalanceAggregateBySelectedAccountGroup: jest.fn(),
}));
jest.mock('../../../../../../selectors/defiPositionsController', () => ({
  selectDefiPositionsByChainIds: jest.fn(),
}));
jest.mock('../../../../../../selectors/deFiPositionsSectionEnabled', () => ({
  selectDeFiPositionsSectionEnabled: jest.fn(),
}));
jest.mock('../../../../../../selectors/deFiPositionsV2SectionEnabled', () => ({
  selectDeFiPositionsV2SectionEnabled: jest.fn(),
}));
jest.mock('../../../../../../hooks/useNetworkTier', () => ({
  useNetworkTierState: jest.fn(),
}));
jest.mock(
  '../../../../../hooks/useNetworkEnablement/useNetworkEnablement',
  () => ({
    useNetworkEnablement: jest.fn(),
  }),
);
jest.mock('../../../context/DeFiPositionsV2Context', () => ({
  useDeFiPositionsV2Lifecycle: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockAggregateSelectorFactory = jest.mocked(
  selectDeFiV2BalanceAggregateBySelectedAccountGroup,
) as jest.Mock;
const mockSelectDefiPositionsByChainIds = jest.mocked(
  selectDefiPositionsByChainIds,
);
const mockUseNetworkEnablement = jest.mocked(useNetworkEnablement);
const mockUseNetworkTierState = jest.mocked(useNetworkTierState);
const mockUseDeFiPositionsV2Lifecycle = jest.mocked(
  useDeFiPositionsV2Lifecycle,
);

const aggregateSelector = jest.fn();

const makeLifecycle = (
  overrides: Partial<HomepageDeFiPositionsV2Lifecycle> = {},
): HomepageDeFiPositionsV2Lifecycle => ({
  positions: [],
  isLoading: false,
  isError: false,
  hasFetched: true,
  refresh: jest.fn(),
  isOffline: false,
  ...overrides,
});

const protocol = (
  name: string,
  aggregatedMarketValue: number,
): GroupedDeFiPositions['protocols'][number] =>
  ({
    aggregatedMarketValue,
    protocolDetails: { name },
  }) as GroupedDeFiPositions['protocols'][number];

describe('sumDefiPositionsUsd', () => {
  it('aggregates nested protocols across chains and preserves debt signs', () => {
    const positions = {
      '0x1': {
        protocols: {
          aave: protocol('Aave', 100),
          compound: protocol('Compound', -25),
        },
      },
      '0xa': {
        protocols: {
          aave: protocol('Aave', 50),
        },
      },
    } as unknown as Parameters<typeof sumDefiPositionsUsd>[0];

    expect(sumDefiPositionsUsd(positions)).toBe(125);
  });

  it('ignores missing chains, protocols, and invalid market values', () => {
    const positions = {
      '0x1': undefined,
      '0x2': {},
      '0x3': {
        protocols: {
          invalid: protocol('Invalid', Number.NaN),
        },
      },
    } as unknown as Parameters<typeof sumDefiPositionsUsd>[0];

    expect(sumDefiPositionsUsd(positions)).toBe(0);
  });
});

describe('useDefiSlice', () => {
  let isV1Enabled: boolean;
  let isV2Enabled: boolean;
  let v1Positions: GroupedDeFiPositions | null | undefined;
  let aggregate: DeFiV2BalanceAggregate;
  let lifecycle: HomepageDeFiPositionsV2Lifecycle | null;
  let networkTier: NetworkTier | null;

  beforeEach(() => {
    jest.clearAllMocks();
    isV1Enabled = true;
    isV2Enabled = false;
    v1Positions = {
      '0x1': {
        protocols: {
          aave: protocol('Aave', 100),
        },
      },
    } as unknown as GroupedDeFiPositions;
    aggregate = {
      valueFiat: 0,
      hasPositions: false,
      overlappingTokensFiat: 0,
      overlappingTokensPreviousFiat: 0,
    };
    lifecycle = null;
    networkTier = 'FAST_CELLULAR';

    mockUseNetworkEnablement.mockReturnValue({
      popularEvmNetworks: ['0x1'],
      popularNetworks: ['eip155:1'],
    } as unknown as ReturnType<typeof useNetworkEnablement>);
    mockSelectDefiPositionsByChainIds.mockReturnValue(v1Positions);
    mockAggregateSelectorFactory.mockReturnValue(aggregateSelector);
    const networkTierState: NetworkTierState = {
      get tier() {
        return networkTier;
      },
      isResolved: true,
    };
    mockUseNetworkTierState.mockReturnValue(networkTierState);
    mockUseDeFiPositionsV2Lifecycle.mockReturnValue(lifecycle);
    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectDeFiPositionsSectionEnabled) return isV1Enabled;
      if (selector === selectDeFiPositionsV2SectionEnabled) return isV2Enabled;
      if (selector === aggregateSelector) return aggregate;
      return selector({} as never);
    });
  });

  describe('V1', () => {
    it('converts positions on popular EVM networks', () => {
      const { result } = renderHook(() => useDefiSlice((amount) => amount * 2));

      expect(mockSelectDefiPositionsByChainIds).toHaveBeenCalledWith({}, [
        '0x1',
      ]);
      expect(result.current).toEqual({
        key: 'defi',
        isVisible: true,
        valueFiat: 200,
        status: 'ready',
        overlappingTokensFiat: 0,
        overlappingTokensPreviousFiat: 0,
      });
    });

    it.each([
      {
        name: 'disabled',
        enabled: false,
        positions: {},
        expectedStatus: 'ineligible',
      },
      {
        name: 'unresolved positions',
        enabled: true,
        positions: undefined,
        expectedStatus: 'loading',
      },
      {
        name: 'failed positions',
        enabled: true,
        positions: null,
        expectedStatus: 'error',
      },
    ])('returns zero when $name', ({ enabled, positions, expectedStatus }) => {
      isV1Enabled = enabled;
      mockSelectDefiPositionsByChainIds.mockReturnValue(
        positions as unknown as GroupedDeFiPositions | undefined,
      );

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toEqual({
        key: 'defi',
        isVisible: enabled,
        valueFiat: 0,
        status: expectedStatus,
        overlappingTokensFiat: 0,
        overlappingTokensPreviousFiat: 0,
      });
    });

    it('reports an error when fiat conversion is unavailable', () => {
      const { result } = renderHook(() => useDefiSlice(() => undefined));

      expect(result.current).toEqual({
        key: 'defi',
        isVisible: true,
        valueFiat: 0,
        status: 'error',
        overlappingTokensFiat: 0,
        overlappingTokensPreviousFiat: 0,
      });
    });

    it('ignores V2 state while the V2 flag is off', () => {
      aggregate = {
        valueFiat: 70,
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 0,
      };
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(makeLifecycle());

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toEqual({
        key: 'defi',
        isVisible: true,
        valueFiat: 100,
        status: 'ready',
        overlappingTokensFiat: 0,
        overlappingTokensPreviousFiat: 0,
      });
    });
  });

  describe('V2', () => {
    beforeEach(() => {
      isV2Enabled = true;
    });

    it('reports the aggregate value and overlap without fiat conversion', () => {
      aggregate = {
        valueFiat: 70,
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 10,
      };
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(makeLifecycle());

      const { result } = renderHook(() => useDefiSlice((amount) => amount * 2));

      expect(result.current).toEqual({
        key: 'defi',
        isVisible: true,
        valueFiat: 70,
        status: 'ready',
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 10,
      });
    });

    it('stays loading until the shared fetch settles', () => {
      aggregate = {
        valueFiat: 0,
        hasPositions: false,
        overlappingTokensFiat: 0,
        overlappingTokensPreviousFiat: 0,
      };
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(
        makeLifecycle({ hasFetched: false }),
      );

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toEqual({
        key: 'defi',
        isVisible: true,
        valueFiat: 0,
        status: 'loading',
        overlappingTokensFiat: 0,
        overlappingTokensPreviousFiat: 0,
      });
    });

    it('reports an error only when a failed fetch has no cached positions', () => {
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(
        makeLifecycle({ isError: true, hasFetched: true }),
      );

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toEqual({
        key: 'defi',
        isVisible: true,
        valueFiat: 0,
        status: 'error',
        overlappingTokensFiat: 0,
        overlappingTokensPreviousFiat: 0,
      });
    });

    it('keeps cached positions after a failed refresh', () => {
      aggregate = {
        valueFiat: 70,
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 0,
      };
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(
        makeLifecycle({ isError: true, hasFetched: true }),
      );

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toMatchObject({
        valueFiat: 70,
        status: 'ready',
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 0,
      });
    });

    it('stays ineligible offline without cached positions', () => {
      networkTier = 'NONE';
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(
        makeLifecycle({ hasFetched: false }),
      );

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toEqual({
        key: 'defi',
        isVisible: true,
        valueFiat: 0,
        status: 'ineligible',
        overlappingTokensFiat: 0,
        overlappingTokensPreviousFiat: 0,
      });
    });

    it('does not credit positions priced before a settled fetch while offline', () => {
      networkTier = 'NONE';
      aggregate = {
        valueFiat: 70,
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 10,
      };
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(
        makeLifecycle({ hasFetched: false, isOffline: true }),
      );

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toMatchObject({
        valueFiat: 0,
        status: 'ineligible',
      });
    });

    it('keeps showing positions from a settled fetch while offline', () => {
      networkTier = 'NONE';
      aggregate = {
        valueFiat: 70,
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 10,
      };
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(
        makeLifecycle({ hasFetched: true, isOffline: true }),
      );

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toMatchObject({
        valueFiat: 70,
        status: 'ready',
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 10,
      });
    });

    it('stays ineligible without a provider even when positions are cached', () => {
      aggregate = {
        valueFiat: 70,
        hasPositions: true,
        overlappingTokensFiat: 40,
        overlappingTokensPreviousFiat: 10,
      };

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toMatchObject({
        valueFiat: 0,
        status: 'ineligible',
      });
    });

    it('keeps a confirmed empty fetch ready so the row can hide itself', () => {
      mockUseDeFiPositionsV2Lifecycle.mockReturnValue(makeLifecycle());

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toMatchObject({
        valueFiat: 0,
        status: 'ready',
        hasPositions: false,
      });
    });
  });
});
