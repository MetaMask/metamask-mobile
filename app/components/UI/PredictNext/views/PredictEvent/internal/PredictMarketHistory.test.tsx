import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictMarket,
  PredictTimestamp,
  PredictVenueId,
} from '../../../types';
import { useMarketHistory } from '../../../hooks/useMarketHistory';
import { createChartModel } from './chartModel';
import {
  PredictMarketHistory,
  PredictTopMarketsHistory,
} from './PredictMarketHistory';
import { PredictMarketHistoryTestIds } from './PredictMarketHistory.testIds';

/**
 * Unit, not component-view: the contract is how many times the d3 path builder
 * runs. A view test only sees the painted chart, which looks the same either way.
 */
jest.mock('./chartModel', () => {
  const actual = jest.requireActual('./chartModel');
  return {
    ...actual,
    createChartModel: jest.fn(actual.createChartModel),
  };
});

jest.mock('../../../hooks/useMarketHistory', () => ({
  useMarketHistory: jest.fn(),
}));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 812, scale: 2, fontScale: 1 }),
}));

const venueId = 'kalshi' as PredictVenueId;

const historyPoints = [
  {
    timestamp: '2026-09-17T09:00:00.000Z' as PredictTimestamp,
    yesPrice: '0.40' as PredictDecimal,
    noPrice: '0.60' as PredictDecimal,
  },
  {
    timestamp: '2026-09-17T10:00:00.000Z' as PredictTimestamp,
    yesPrice: '0.55' as PredictDecimal,
    noPrice: '0.45' as PredictDecimal,
  },
];

const market = {
  id: 'market-1' as PredictEntityId,
  question: 'Will it rain?',
  status: 'active',
  lastPrice: '0.55' as PredictDecimal,
  updatedAt: '2026-09-17T10:00:00.000Z' as PredictTimestamp,
  outcomes: [
    {
      id: 'market-1-yes' as PredictEntityId,
      side: 'yes',
      label: 'Yes',
    },
    {
      id: 'market-1-no' as PredictEntityId,
      side: 'no',
      label: 'No',
    },
  ],
} satisfies PredictMarket;

describe('PredictMarketHistory chart paths', () => {
  beforeEach(() => {
    jest.mocked(createChartModel).mockClear();
    jest.mocked(useMarketHistory).mockReturnValue({
      data: { points: historyPoints },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useMarketHistory>);
  });

  it('does not rebuild d3 paths when the Market object is unchanged', () => {
    const view = render(
      <PredictMarketHistory
        venueId={venueId}
        market={market}
        isStandardEvent
      />,
    );
    fireEvent(view.getByTestId(PredictMarketHistoryTestIds.CHART), 'layout', {
      nativeEvent: { layout: { width: 343, height: 150 } },
    });
    const buildsAfterLayout = jest.mocked(createChartModel).mock.calls.length;

    view.rerender(
      <PredictMarketHistory
        venueId={venueId}
        market={market}
        isStandardEvent
      />,
    );

    expect(jest.mocked(createChartModel).mock.calls.length).toBe(
      buildsAfterLayout,
    );
  });

  it('rebuilds d3 paths when this Market quote changes', () => {
    const view = render(
      <PredictMarketHistory
        venueId={venueId}
        market={market}
        isStandardEvent
      />,
    );
    fireEvent(view.getByTestId(PredictMarketHistoryTestIds.CHART), 'layout', {
      nativeEvent: { layout: { width: 343, height: 150 } },
    });
    const buildsAfterLayout = jest.mocked(createChartModel).mock.calls.length;

    view.rerender(
      <PredictMarketHistory
        venueId={venueId}
        market={{
          ...market,
          lastPrice: '0.20' as PredictDecimal,
          updatedAt: '2026-09-17T12:00:00.000Z' as PredictTimestamp,
        }}
        isStandardEvent
      />,
    );

    expect(jest.mocked(createChartModel).mock.calls.length).toBe(
      buildsAfterLayout + 1,
    );
  });

  it.each([
    { marketCount: 2, showNames: true, fontSize: 28 },
    { marketCount: 3, showNames: false, fontSize: 16 },
  ])(
    'renders endpoint labels for $marketCount Markets (names visible: $showNames)',
    ({ marketCount, showNames, fontSize }) => {
      const markets = Array.from({ length: marketCount }, (_, index) => ({
        ...market,
        id: `market-${index}` as PredictEntityId,
        outcomes: [
          {
            ...market.outcomes[0],
            label: `Candidate ${index}`,
            askPrice: '0.55' as PredictDecimal,
          },
          market.outcomes[1],
        ],
      }));
      const chartId = PredictMarketHistoryTestIds.CHART;
      const view = render(
        <PredictTopMarketsHistory venueId={venueId} markets={markets} />,
      );

      fireEvent(view.getByTestId(chartId), 'layout', {
        nativeEvent: { layout: { width: 343, height: 150 } },
      });

      const baselines = markets.map(({ id }, index) => {
        const label = view.queryByTestId(`${chartId}-label-${id}`);
        const value = view.getByTestId(`${chartId}-value-${id}`);
        expect(label !== null).toBe(showNames);
        expect(Number(value.props.font.fontSize)).toBe(fontSize);
        expect(view.getByTestId(chartId).props.accessibilityLabel).toContain(
          `Candidate ${index} 55%`,
        );
        expect(
          within(
            view.getByTestId(PredictMarketHistoryTestIds.legendItem(id)),
          ).getByText(`Candidate ${index}`),
        ).toBeOnTheScreen();
        return value.props.matrix[5] as number;
      });
      baselines.sort((a, b) => a - b);
      expect(baselines[0]).toBeGreaterThan(fontSize);
      expect(baselines.at(-1)).toBeLessThan(150);
      baselines.slice(1).forEach((baseline, index) => {
        expect(baseline - baselines[index]).toBeGreaterThan(fontSize);
      });
    },
  );
});
