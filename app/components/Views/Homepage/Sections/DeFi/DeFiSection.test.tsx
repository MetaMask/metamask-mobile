import React, { createRef } from 'react';
import { screen, act, fireEvent } from '@testing-library/react-native';
import type { DeFiProtocolPositionGroup } from '@metamask/assets-controllers';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import DeFiSection from './DeFiSection';
import { SectionRefreshHandle } from '../../types';
import Routes from '../../../../../constants/navigation/Routes';
import {
  useDeFiPositionsV2Lifecycle,
  type HomepageDeFiPositionsV2Lifecycle,
} from '../../context/DeFiPositionsV2Context';
import { strings } from '../../../../../../locales/i18n';

const mockNavigate = jest.fn();
const mockExecutePoll = jest.fn().mockResolvedValue(undefined);

jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
    useFocusEffect: (callback: () => void | (() => void)) => {
      ReactActual.useEffect(() => {
        const cleanup = callback();
        return typeof cleanup === 'function' ? cleanup : undefined;
        // Intentionally run once on mount to mirror initial screen focus in tests.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
    },
  };
});

jest.mock('../../../../../core/Engine', () => ({
  context: {
    DeFiPositionsController: {
      _executePoll: (...args: unknown[]) => mockExecutePoll(...args),
    },
  },
}));

jest.mock('../../../../../selectors/deFiPositionsSectionEnabled', () => ({
  selectDeFiPositionsSectionEnabled: jest.fn(() => true),
}));

jest.mock('../../../../../selectors/deFiPositionsV2SectionEnabled', () => ({
  selectDeFiPositionsV2SectionEnabled: jest.fn(() => false),
}));

jest.mock('../../../../../selectors/preferencesController', () => ({
  selectPrivacyMode: jest.fn(() => false),
}));

const mockSelectEnabledNetworks = jest.fn();
jest.mock('../../../../../selectors/networkEnablementController', () => ({
  ...jest.requireActual('../../../../../selectors/networkEnablementController'),
  selectEnabledNetworksByNamespace: () => mockSelectEnabledNetworks(),
}));

jest.mock('../../hooks/useHomeViewedEvent', () => ({
  __esModule: true,
  default: jest.fn(() => ({ onLayout: jest.fn() })),
  HomeSectionNames: {
    TOKENS: 'tokens',
    PERPS: 'perps',
    DEFI: 'defi',
    PREDICT: 'predict',
    NFTS: 'nfts',
  },
}));

jest.mock('../../hooks/useSectionViewportVisible', () => ({
  __esModule: true,
  default: jest.fn(() => ({ isVisible: false, onLayout: jest.fn() })),
}));

jest.mock('../../hooks/useSectionPerformance', () => ({
  __esModule: true,
  useSectionPerformance: jest.fn(),
}));

jest.mock('../../context/DeFiPositionsV2Context', () => ({
  useDeFiPositionsV2Lifecycle: jest.fn(),
}));

const mockUseDeFiPositionsV2Lifecycle = jest.mocked(
  useDeFiPositionsV2Lifecycle,
);

const mockUseDeFiPositionsForHomepage = jest.fn();
const mockUseDeFiPositionsV2 = (
  overrides: Partial<HomepageDeFiPositionsV2Lifecycle> = {},
) => {
  mockUseDeFiPositionsV2Lifecycle.mockReturnValue({
    positions: [],
    isLoading: false,
    isError: false,
    hasFetched: true,
    hasVerifiedPositions: overrides.hasFetched ?? true,
    refresh: jest.fn(),
    isOffline: false,
    ...overrides,
  });
};
const mockUseSectionViewportVisible = jest.requireMock(
  '../../hooks/useSectionViewportVisible',
).default as jest.Mock;
const mockUseSectionPerformance = jest.requireMock(
  '../../hooks/useSectionPerformance',
).useSectionPerformance as jest.Mock;

jest.mock('./hooks', () => ({
  useDeFiPositionsForHomepage: (...args: unknown[]) =>
    mockUseDeFiPositionsForHomepage(...args),
  DeFiPositionEntry: {},
}));

jest.mock('../../../../UI/DeFiPositions/DeFiPositionsListItem', () => {
  const { Text } = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  const MockComponent = ({
    protocolAggregate,
  }: {
    protocolAggregate: { protocolDetails: { name: string } };
  }) =>
    ReactActual.createElement(
      Text,
      null,
      protocolAggregate.protocolDetails.name,
    );
  MockComponent.displayName = 'DeFiPositionsListItem';
  return MockComponent;
});

jest.mock(
  '../../../../UI/Assets/DeFiPositions/components/DeFiPositionsListItemV2',
  () => {
    const { Text } = jest.requireActual('react-native');
    const ReactActual = jest.requireActual('react');
    const MockComponent = ({
      position,
    }: {
      position: { protocolId: string };
    }) => ReactActual.createElement(Text, null, position.protocolId);
    MockComponent.displayName = 'DeFiPositionsListItemV2';
    return MockComponent;
  },
);

const createMockPosition = (name: string) => ({
  chainId: '0x1',
  protocolId: name.toLowerCase(),
  protocolAggregate: {
    protocolDetails: {
      name,
      iconUrl: `https://example.com/${name}.png`,
    },
    aggregatedMarketValue: 1000,
    positionTypes: {},
  },
});

const createMockV2Position = (
  protocolId: string,
  overrides: Partial<
    Pick<DeFiProtocolPositionGroup, 'chainId' | 'marketValue'>
  > = {},
): DeFiProtocolPositionGroup => ({
  protocolId,
  productName: protocolId,
  protocolIconUrl: `https://example.com/${protocolId}.png`,
  chainId: overrides.chainId ?? 'eip155:1',
  marketValue: overrides.marketValue ?? 1000,
  iconGroup: [],
  sections: [],
});

describe('DeFiSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseDeFiPositionsV2Lifecycle.mockReturnValue(null);
    jest
      .requireMock('../../../../../selectors/deFiPositionsSectionEnabled')
      .selectDeFiPositionsSectionEnabled.mockReturnValue(true);
    jest
      .requireMock('../../../../../selectors/deFiPositionsV2SectionEnabled')
      .selectDeFiPositionsV2SectionEnabled.mockReturnValue(false);

    mockSelectEnabledNetworks.mockReturnValue({ eip155: { '0x1': true } });

    mockUseDeFiPositionsForHomepage.mockReturnValue({
      positions: [],
      isLoading: false,
      hasError: false,
      isEmpty: true,
    });

    jest
      .requireMock('../../hooks/useSectionViewportVisible')
      .default.mockReturnValue({ isVisible: false, onLayout: jest.fn() });
  });

  describe('V1 path', () => {
    it('renders section title when enabled with positions', () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [createMockPosition('Aave')],
        isLoading: false,
        hasError: false,
        isEmpty: false,
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('DeFi')).toBeOnTheScreen();
    });

    it('returns null when DeFi is disabled', () => {
      jest
        .requireMock('../../../../../selectors/deFiPositionsSectionEnabled')
        .selectDeFiPositionsSectionEnabled.mockReturnValue(false);

      const { toJSON } = renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(toJSON()).toBeNull();
    });

    it('returns null when positions are empty and not loading', () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [],
        isLoading: false,
        hasError: false,
        isEmpty: true,
      });

      const { toJSON } = renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(toJSON()).toBeNull();
    });

    it('renders error state with retry when there is an error and not loading', () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [],
        isLoading: false,
        hasError: true,
        isEmpty: false,
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('DeFi')).toBeOnTheScreen();
      expect(screen.getByText(/unable to load/i)).toBeOnTheScreen();
      expect(screen.getByText(/retry/i)).toBeOnTheScreen();
    });

    it('calls _executePoll on retry button press', async () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [],
        isLoading: false,
        hasError: true,
        isEmpty: false,
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      await act(async () => {
        fireEvent.press(screen.getByText(/retry/i));
      });

      expect(mockExecutePoll).toHaveBeenCalled();
    });

    it('renders skeleton when loading', () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [],
        isLoading: true,
        hasError: false,
        isEmpty: false,
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('DeFi')).toBeOnTheScreen();
    });

    it('renders DeFi positions list items', () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [createMockPosition('Aave'), createMockPosition('Uniswap')],
        isLoading: false,
        hasError: false,
        isEmpty: false,
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('Aave')).toBeOnTheScreen();
      expect(screen.getByText('Uniswap')).toBeOnTheScreen();
    });

    it('navigates to DeFi full view when title is pressed', () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [createMockPosition('Aave')],
        isLoading: false,
        hasError: false,
        isEmpty: false,
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent.press(screen.getByText('DeFi'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.WALLET.DEFI_FULL_VIEW);
    });

    it('exposes refresh function via ref', async () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [createMockPosition('Aave')],
        isLoading: false,
        hasError: false,
        isEmpty: false,
      });

      const ref = createRef<SectionRefreshHandle>();

      renderWithProvider(
        <DeFiSection ref={ref} sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(ref.current).not.toBeNull();
      expect(typeof ref.current?.refresh).toBe('function');

      await act(async () => {
        await ref.current?.refresh();
      });

      expect(mockExecutePoll).toHaveBeenCalled();
    });

    it('calls _executePoll on focus when V1 is enabled', () => {
      mockUseDeFiPositionsForHomepage.mockReturnValue({
        positions: [createMockPosition('Aave')],
        isLoading: false,
        hasError: false,
        isEmpty: false,
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(mockExecutePoll).toHaveBeenCalled();
    });
  });

  describe('V2 path', () => {
    beforeEach(() => {
      jest
        .requireMock('../../../../../selectors/deFiPositionsV2SectionEnabled')
        .selectDeFiPositionsV2SectionEnabled.mockReturnValue(true);
      jest
        .requireMock('../../../../../selectors/deFiPositionsSectionEnabled')
        .selectDeFiPositionsSectionEnabled.mockReturnValue(false);
    });

    it('renders a measurable placeholder while idle (not yet fetched)', () => {
      mockUseDeFiPositionsV2({
        positions: [],
        isLoading: false,
        isError: false,
        hasFetched: false,
        refresh: jest.fn().mockResolvedValue(undefined),
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('DeFi')).toBeOnTheScreen();
    });

    it('collapses to null only after a completed empty fetch', () => {
      mockUseDeFiPositionsV2({
        positions: [],
        isLoading: false,
        isError: false,
        hasFetched: true,
        refresh: jest.fn().mockResolvedValue(undefined),
      });

      const { toJSON } = renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(toJSON()).toBeNull();
    });

    it.each([
      ['on an enabled network', 'eip155:1', true],
      ['on a disabled network', 'eip155:137', false],
      ['without a cache', undefined, false],
    ] as const)(
      'renders available offline positions %s',
      (_, chainId, visible) => {
        mockUseDeFiPositionsV2Lifecycle.mockReturnValue({
          positions: chainId
            ? [{ ...createMockV2Position('aave'), chainId }]
            : [],
          isLoading: false,
          isError: false,
          hasFetched: false,
          hasVerifiedPositions: false,
          isOffline: true,
          refresh: jest.fn(),
        });

        renderWithProvider(
          <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
        );

        if (visible) {
          expect(screen.getByText('aave')).toBeOnTheScreen();
        } else {
          expect(
            screen.queryByText(strings('homepage.sections.defi')),
          ).not.toBeOnTheScreen();
        }
      },
    );

    it('renders V2 positions when loaded', () => {
      mockUseDeFiPositionsV2({
        positions: [
          createMockV2Position('aave'),
          createMockV2Position('uniswap'),
        ],
        isLoading: false,
        isError: false,
        hasFetched: true,
        refresh: jest.fn().mockResolvedValue(undefined),
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('aave')).toBeOnTheScreen();
      expect(screen.getByText('uniswap')).toBeOnTheScreen();
    });

    it('does not mark cached positions as ready before the first fetch', () => {
      let isVisible = false;
      mockUseSectionViewportVisible.mockImplementation(() => ({
        isVisible,
        onLayout: jest.fn(),
      }));
      mockUseDeFiPositionsV2({
        positions: [createMockV2Position('aave')],
        isLoading: false,
        isError: false,
        hasFetched: false,
        refresh: jest.fn().mockResolvedValue(undefined),
      });

      const { rerender } = renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(mockUseSectionPerformance).toHaveBeenLastCalledWith(
        expect.objectContaining({
          contentReady: false,
          demandStarted: false,
        }),
      );

      isVisible = true;
      rerender(<DeFiSection sectionIndex={0} totalSectionsLoaded={1} />);

      expect(mockUseSectionPerformance).toHaveBeenLastCalledWith(
        expect.objectContaining({
          contentReady: false,
          demandStarted: true,
        }),
      );
    });

    it('filters out V2 positions on disabled EVM networks', () => {
      mockSelectEnabledNetworks.mockReturnValue({ eip155: { '0x1': true } });
      mockUseDeFiPositionsV2({
        positions: [
          createMockV2Position('aave'),
          createMockV2Position('avalanche-lending', {
            chainId: 'eip155:43114',
          }),
        ],
        isLoading: false,
        isError: false,
        hasFetched: true,
        refresh: jest.fn().mockResolvedValue(undefined),
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(screen.getByText('aave')).toBeOnTheScreen();
      expect(screen.queryByText('avalanche-lending')).toBeNull();
    });

    it('collapses when all V2 positions are on disabled networks', () => {
      mockSelectEnabledNetworks.mockReturnValue({ eip155: { '0x1': true } });
      mockUseDeFiPositionsV2({
        positions: [
          createMockV2Position('avalanche-only', { chainId: 'eip155:43114' }),
        ],
        isLoading: false,
        isError: false,
        hasFetched: true,
        refresh: jest.fn().mockResolvedValue(undefined),
      });

      const { toJSON } = renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(toJSON()).toBeNull();
    });

    it('does not call V1 _executePoll on focus when V2 is enabled', () => {
      mockUseDeFiPositionsV2({
        positions: [createMockV2Position('aave')],
        isLoading: false,
        isError: false,
        hasFetched: true,
        refresh: jest.fn().mockResolvedValue(undefined),
      });

      renderWithProvider(
        <DeFiSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      expect(mockExecutePoll).not.toHaveBeenCalled();
    });

    it('refresh via ref calls V2 refresh', async () => {
      const mockRefresh = jest.fn().mockResolvedValue(undefined);
      mockUseDeFiPositionsV2({
        positions: [createMockV2Position('aave')],
        isLoading: false,
        isError: false,
        hasFetched: true,
        refresh: mockRefresh,
      });

      const ref = createRef<SectionRefreshHandle>();

      renderWithProvider(
        <DeFiSection ref={ref} sectionIndex={0} totalSectionsLoaded={1} />,
      );

      await act(async () => {
        await ref.current?.refresh();
      });

      expect(mockRefresh).toHaveBeenCalled();
      expect(mockExecutePoll).not.toHaveBeenCalled();
    });
  });
});
