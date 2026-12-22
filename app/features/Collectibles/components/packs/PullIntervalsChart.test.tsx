import React from 'react';
import { screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import type { CollectiblesEpicInterval } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import { PullIntervalsChart } from '#app/features/Collectibles/components/packs/PullIntervalsChart';

function interval(
  startPackId: string,
  pullCount: number,
): CollectiblesEpicInterval {
  return {
    startPackId,
    startOpenedAt: '2026-01-01T00:00:00Z',
    endPackId: `${startPackId}-end`,
    endOpenedAt: '2026-01-02T00:00:00Z',
    pullCount,
    status: 'completed',
  };
}

describe('PullIntervalsChart', () => {
  it('renders interval range labels and the current count', () => {
    render(
      <PullIntervalsChart
        intervals={[interval('p1', 120), interval('p2', 80)]}
        currentCount={45}
        average={100}
      />,
    );

    expect(
      screen.getByText(
        strings('collectibles.pack_detail.epic_hunt_chart_start', { count: 2 }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.pack_detail.epic_hunt_chart_now')),
    ).toBeOnTheScreen();
    expect(screen.getByText('45')).toBeOnTheScreen();
  });

  it('keeps the Now bar visible when currentCount is 0', () => {
    render(
      <PullIntervalsChart
        intervals={[interval('p1', 100)]}
        currentCount={0}
        average={100}
      />,
    );

    expect(
      screen.getByText(
        strings('collectibles.pack_detail.epic_hunt_chart_start', { count: 1 }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.pack_detail.epic_hunt_chart_now')),
    ).toBeOnTheScreen();
    expect(screen.getByText('0')).toBeOnTheScreen();
  });

  it('omits the Now label when currentCount is null', () => {
    render(
      <PullIntervalsChart
        intervals={[interval('p1', 100)]}
        currentCount={null}
        average={100}
      />,
    );

    expect(
      screen.queryByText(
        strings('collectibles.pack_detail.epic_hunt_chart_now'),
      ),
    ).toBeNull();
  });
});
