import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { PullIntervalsSection } from '#app/features/Collectibles/components/packs/PullIntervalsSection';

const mockUsePackType = jest.fn();
const mockUseStats = jest.fn();
const mockUseIntervals = jest.fn();
const mockUsePacks = jest.fn();

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/usePackType',
  () => ({
    usePackType: (packType: string) => mockUsePackType(packType),
  }),
);

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeStats',
  () => ({
    useCollectiblesPackTypeStats: (input: unknown) => mockUseStats(input),
  }),
);

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeEpicIntervals',
  () => ({
    useCollectiblesPackTypeEpicIntervals: (input: unknown) =>
      mockUseIntervals(input),
  }),
);

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: (input: unknown) => mockUsePacks(input),
  }),
);

describe('PullIntervalsSection', () => {
  beforeEach(() => {
    mockUsePackType.mockReturnValue({ data: { odds: { epic: 0.01 } } });
    mockUseStats.mockReturnValue({ data: { pulledSinceLastEpic: 42 } });
    mockUsePacks.mockReturnValue({
      data: [{ card: { insuredValue: '1200000000' } }],
    });
    mockUseIntervals.mockReturnValue({
      data: {
        items: [
          { startPackId: 'ongoing', pullCount: 42, status: 'ongoing' },
          {
            startPackId: 'p2',
            endPackId: 'p2-end',
            pullCount: 150,
            status: 'completed',
          },
          {
            startPackId: 'p1',
            endPackId: 'p1-end',
            pullCount: 50,
            status: 'completed',
          },
        ],
      },
    });
  });

  it('renders count, average, chart title, and shortest/longest/last epic summary', () => {
    render(<PullIntervalsSection packType="pokemon-basic" />);

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailEpicHunt),
    ).toBeOnTheScreen();
    expect(screen.getAllByText('42').length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        strings('collectibles.pack_detail.epic_hunt_average', { count: '100' }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('collectibles.pack_detail.epic_hunt_chart_title', { count: 2 }),
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('50')).toBeOnTheScreen();
    expect(screen.getByText('150')).toBeOnTheScreen();
    expect(screen.getByText('$1,200')).toBeOnTheScreen();
  });

  it('stays visible when the computed average is 0', () => {
    mockUseStats.mockReturnValue({ data: { pulledSinceLastEpic: 0 } });
    mockUseIntervals.mockReturnValue({
      data: {
        items: [
          {
            startPackId: 'p1',
            endPackId: 'p1-end',
            pullCount: 0,
            status: 'completed',
          },
        ],
      },
    });

    render(<PullIntervalsSection packType="pokemon-basic" />);

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailEpicHunt),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('collectibles.pack_detail.epic_hunt_average', { count: '0' }),
      ),
    ).toBeOnTheScreen();
  });

  it('falls back to pack odds average when no completed intervals exist', () => {
    mockUseIntervals.mockReturnValue({
      data: {
        items: [{ startPackId: 'ongoing', pullCount: 42, status: 'ongoing' }],
      },
    });

    render(<PullIntervalsSection packType="pokemon-basic" />);

    expect(
      screen.getByText(
        strings('collectibles.pack_detail.epic_hunt_average', { count: '100' }),
      ),
    ).toBeOnTheScreen();
  });

  it('opens the How it works sheet from the InlineInfo trigger', () => {
    render(<PullIntervalsSection packType="pokemon-basic" />);

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.pack_detail.epic_hunt_since'),
      }),
    );

    expect(
      screen.getByText(strings('collectibles.epic_hunt.how_it_works')),
    ).toBeOnTheScreen();
  });

  it('renders nothing when stats and intervals are missing', () => {
    mockUsePackType.mockReturnValue({ data: undefined });
    mockUseStats.mockReturnValue({ data: undefined });
    mockUseIntervals.mockReturnValue({ data: undefined });

    render(<PullIntervalsSection packType="pokemon-basic" />);

    expect(
      screen.queryByTestId(collectiblesTestIds.packDetailEpicHunt),
    ).toBeNull();
  });
});
