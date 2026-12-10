import type {
  DeFiProtocolPositionGroup,
  GroupedDeFiPositions,
} from '@metamask/assets-controllers';
import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { selectDefiPositionsByChainIds } from '../../../../../../selectors/defiPositionsController';
import { selectDeFiPositionsSectionEnabled } from '../../../../../../selectors/deFiPositionsSectionEnabled';
import { selectDeFiPositionsV2SectionEnabled } from '../../../../../../selectors/deFiPositionsV2SectionEnabled';
import { selectEnabledNetworksByNamespace } from '../../../../../../selectors/networkEnablementController';
import { useNetworkEnablement } from '../../../../../hooks/useNetworkEnablement/useNetworkEnablement';
import {
  useDeFiPositionsV2Lifecycle,
  type HomepageDeFiPositionsV2Lifecycle,
} from '../../../context/DeFiPositionsV2Context';
import { sumDefiPositionsUsd, useDefiSlice } from './useDefiSlice';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../../../selectors/defiPositionsController', () => ({
  selectDefiPositionsByChainIds: jest.fn(),
}));
jest.mock('../../../../../hooks/useNetworkEnablement/useNetworkEnablement');
jest.mock('../../../context/DeFiPositionsV2Context', () => ({
  useDeFiPositionsV2Lifecycle: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockV1Positions: jest.Mock = jest.mocked(selectDefiPositionsByChainIds);
const mockLifecycle = jest.mocked(useDeFiPositionsV2Lifecycle);

const position: DeFiProtocolPositionGroup = {
  protocolId: 'aave',
  productName: 'Aave',
  protocolIconUrl: '',
  chainId: 'eip155:1',
  marketValue: 70,
  iconGroup: [],
  sections: [],
};

const lifecycle = (
  overrides: Partial<HomepageDeFiPositionsV2Lifecycle> = {},
): HomepageDeFiPositionsV2Lifecycle => ({
  positions: [position],
  isLoading: false,
  isError: false,
  hasFetched: true,
  hasVerifiedPositions: true,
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
  it('aggregates legacy positions across chains and preserves debt signs', () => {
    const positions = {
      '0x1': {
        protocols: { aave: protocol('Aave', 100), debt: protocol('Debt', -25) },
      },
      '0xa': { protocols: { aave: protocol('Aave', 50) } },
    } as unknown as Parameters<typeof sumDefiPositionsUsd>[0];

    expect(sumDefiPositionsUsd(positions)).toBe(125);
  });
});

describe('useDefiSlice', () => {
  let v1Enabled: boolean;
  let v2Enabled: boolean;

  beforeEach(() => {
    jest.clearAllMocks();
    v1Enabled = true;
    v2Enabled = true;
    mockLifecycle.mockReturnValue(lifecycle());
    mockV1Positions.mockReturnValue({
      '0x1': { protocols: { aave: protocol('Aave', 100) } },
    });
    jest.mocked(useNetworkEnablement).mockReturnValue({
      popularEvmNetworks: ['0x1'],
      popularNetworks: ['eip155:1'],
    } as unknown as ReturnType<typeof useNetworkEnablement>);
    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectDeFiPositionsSectionEnabled) return v1Enabled;
      if (selector === selectDeFiPositionsV2SectionEnabled) return v2Enabled;
      if (selector === selectEnabledNetworksByNamespace) return {};
      return selector({});
    });
  });

  it('converts only the legacy value when V2 is disabled', () => {
    v2Enabled = false;

    const { result } = renderHook(() => useDefiSlice((amount) => amount * 2));

    expect(result.current).toMatchObject({ valueFiat: 200, status: 'ready' });
  });

  it.each([
    ['disabled', false, undefined, 'ineligible'],
    ['not fetched', true, undefined, 'loading'],
    ['failed', true, null, 'error'],
  ] as const)(
    'withholds the legacy value when %s',
    (_, enabled, positions, status) => {
      v2Enabled = false;
      v1Enabled = enabled;
      mockV1Positions.mockReturnValue(positions);

      const { result } = renderHook(() => useDefiSlice((amount) => amount));

      expect(result.current).toMatchObject({ valueFiat: 0, status });
    },
  );

  it('reports an error when legacy fiat conversion is unavailable', () => {
    v2Enabled = false;

    const { result } = renderHook(() => useDefiSlice(() => undefined));

    expect(result.current).toMatchObject({ valueFiat: 0, status: 'error' });
  });

  it.each([
    ['online', {}],
    ['after a failed refresh', { isError: true }],
    ['offline', { isOffline: true }],
  ])(
    'credits the verified value without another conversion %s',
    (_, options) => {
      mockLifecycle.mockReturnValue(lifecycle(options));

      const { result } = renderHook(() => useDefiSlice((amount) => amount * 2));

      expect(result.current).toMatchObject({
        valueFiat: 70,
        hasPositions: true,
        status: 'ready',
      });
    },
  );

  it.each([
    [lifecycle({ hasVerifiedPositions: false, hasFetched: false }), 'loading'],
    [lifecycle({ hasVerifiedPositions: false, isError: true }), 'error'],
    [lifecycle({ hasVerifiedPositions: false, isOffline: true }), 'ineligible'],
    [null, 'ineligible'],
  ] as const)('withholds unverified value in state %#', (request, status) => {
    mockLifecycle.mockReturnValue(request);

    const { result } = renderHook(() => useDefiSlice((amount) => amount));

    expect(result.current).toMatchObject({ valueFiat: 0, status });
  });

  it('reports a verified empty portfolio without showing a DeFi position', () => {
    mockLifecycle.mockReturnValue(lifecycle({ positions: [] }));

    const { result } = renderHook(() => useDefiSlice((amount) => amount));

    expect(result.current).toMatchObject({
      valueFiat: 0,
      hasPositions: false,
      status: 'ready',
    });
  });
});
