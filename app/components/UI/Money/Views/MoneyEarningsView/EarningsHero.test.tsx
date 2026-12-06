import React from 'react';
import { Skeleton, TextColor } from '@metamask/design-system-react-native';
import type { InterestHistoryGranularity } from '@metamask/money-account-api-data-service';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import EarningsHero from './EarningsHero';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';

const renderHero = (
  totalEarnedUsd: number,
  periodStart = '2026-11-15T00:00:00.000Z',
  periodEndExclusive = '2026-11-16T00:00:00.000Z',
  periodGranularity: InterestHistoryGranularity = 'day',
) =>
  renderWithProvider(
    <EarningsHero
      totalEarnedUsd={totalEarnedUsd}
      periodStart={periodStart}
      periodEndExclusive={periodEndExclusive}
      periodGranularity={periodGranularity}
      rangeStart={periodStart}
      rangeEndExclusive={periodEndExclusive}
    />,
  );

describe('EarningsHero', () => {
  it('disables loading skeleton animations when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <EarningsHero isLoading animationsEnabled={false} />,
    );

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual([
      false,
      false,
    ]);
  });

  it('adds a positive prefix to positive earnings', () => {
    const { getByTestId } = renderHero(2);

    expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
      '+$2.00',
    );
  });

  it('omits a positive prefix for zero earnings', () => {
    const { getByTestId, UNSAFE_getAllByProps: getAllByProps } = renderHero(0);

    expect(getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL)).toHaveTextContent(
      '$0.00',
    );
    expect(
      getAllByProps({
        testID: MoneyEarningsViewTestIds.HERO_TOTAL,
      }).find((node) => node.props.color !== undefined)?.props.color,
    ).toBe(TextColor.TextDefault);
  });

  it('omits the year for a same-year date range', () => {
    const { getByText } = renderHero(
      0,
      '2026-08-25T00:00:00.000Z',
      '2026-11-23T00:00:00.000Z',
    );

    expect(getByText('Aug 25 – Nov 22')).toBeOnTheScreen();
  });

  it.each(['day', 'week'] as const)(
    'includes the year for a cross-year %s range',
    (granularity) => {
      const { getByText } = renderHero(
        0,
        '2026-12-30T00:00:00.000Z',
        '2027-01-06T00:00:00.000Z',
        granularity,
      );

      expect(getByText('Dec 30, 2026 – Jan 5, 2027')).toBeOnTheScreen();
    },
  );

  it('includes the year for a cross-year monthly range', () => {
    const { getByText } = renderHero(
      0,
      '2026-11-01T00:00:00.000Z',
      '2027-02-01T00:00:00.000Z',
      'month',
    );

    expect(getByText('Nov 2026 – Jan 2027')).toBeOnTheScreen();
  });

  it('omits the year for a same-year monthly range', () => {
    const { getByText } = renderHero(
      0,
      '2026-08-01T00:00:00.000Z',
      '2026-12-01T00:00:00.000Z',
      'month',
    );

    expect(getByText('Aug – Nov')).toBeOnTheScreen();
  });
});
