import React from 'react';
import { Skeleton } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import EarningsApyHero from './EarningsApyHero';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import type {
  MoneyVaultApysChartModel,
  MoneyVaultApysChartPoint,
} from './MoneyVaultApysChart.types';
import {
  formatApyDate,
  formatApyDateRange,
  formatApyPercentageValue,
} from './MoneyVaultApysChart.utils';

const DEFAULT_DATE_RANGE = {
  start: '2026-11-09T00:00:00.000Z',
  end: '2026-11-15T00:00:00.000Z',
};

const createModel = (
  overrides: Partial<MoneyVaultApysChartModel> = {},
): MoneyVaultApysChartModel => ({
  points: [
    {
      timestamp: DEFAULT_DATE_RANGE.end,
      apyPercent: 6.3,
    },
  ],
  minApyPercent: 5,
  maxApyPercent: 6.3,
  currentApyPercent: 6.3,
  currentApyChangePercent: 0.2,
  currentApyDateRange: DEFAULT_DATE_RANGE,
  selectedRangeApyChangePercent: 0.2,
  selectedRangeApyChangeDirection: 'increase',
  selectedRangeApyDateRange: DEFAULT_DATE_RANGE,
  ...overrides,
});

const renderHero = (
  model: MoneyVaultApysChartModel = createModel(),
  selectedPoint?: MoneyVaultApysChartPoint,
) =>
  renderWithProvider(
    <EarningsApyHero model={model} selectedPoint={selectedPoint} />,
  );

describe('EarningsApyHero', () => {
  it('disables loading skeleton animations when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <EarningsApyHero isLoading animationsEnabled={false} />,
    );

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('renders localized current APY, positive change, and UTC date range', () => {
    const { getByTestId, getByText } = renderHero();

    expect(getByText(strings('money.earnings.apy_current'))).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_PERCENTAGE),
    ).toHaveTextContent(formatApyPercentageValue(6.3) as string);
    expect(
      getByText(
        strings('money.earnings.apy_change', {
          change: '+0.2%',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      getByText(
        formatApyDateRange(DEFAULT_DATE_RANGE, 'en-US', false) as string,
      ),
    ).toBeOnTheScreen();
  });

  it('renders localized past APY and selected UTC date', () => {
    const selectedPoint = {
      timestamp: '2026-11-12T23:00:00.000Z',
      apyPercent: 5.4,
    };

    const { getByTestId, getByText, queryByText } = renderHero(
      createModel({ currentApyPercent: 6.3 }),
      selectedPoint,
    );

    expect(getByText(strings('money.earnings.apy_past'))).toBeOnTheScreen();
    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_PERCENTAGE),
    ).toHaveTextContent(formatApyPercentageValue(5.4) as string);
    expect(
      getByText(
        formatApyDate(selectedPoint.timestamp, 'en-US', false) as string,
      ),
    ).toBeOnTheScreen();
    expect(
      queryByText(
        strings('money.earnings.apy_change', {
          change: '+0.2%',
        }),
      ),
    ).not.toBeOnTheScreen();
  });

  it('renders a negative selected-range change', () => {
    const { getByText } = renderHero(
      createModel({
        selectedRangeApyChangePercent: 0.2,
        selectedRangeApyChangeDirection: 'decrease',
      }),
    );

    expect(getByText('-0.2%')).toBeOnTheScreen();
  });

  it('includes the year when the selected APY range crosses years', () => {
    const dateRange = {
      start: '2026-12-30T00:00:00.000Z',
      end: '2027-01-02T00:00:00.000Z',
    };
    const selectedPoint = {
      timestamp: '2027-01-01T00:00:00.000Z',
      apyPercent: 5.4,
    };

    const { getByText } = renderHero(
      createModel({
        selectedRangeApyDateRange: dateRange,
      }),
      selectedPoint,
    );

    expect(
      getByText(formatApyDate(selectedPoint.timestamp, 'en-US') as string),
    ).toBeOnTheScreen();
  });

  it('renders an unchanged selected-range change', () => {
    const { getByText } = renderHero(
      createModel({
        selectedRangeApyChangePercent: 0,
        selectedRangeApyChangeDirection: 'unchanged',
      }),
    );

    expect(getByText('0%')).toBeOnTheScreen();
  });

  it('renders zero APY without fallback data', () => {
    const { getByTestId } = renderHero(
      createModel({
        currentApyPercent: 0,
        currentApyChangePercent: 0,
      }),
    );

    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_PERCENTAGE),
    ).toHaveTextContent(formatApyPercentageValue(0) as string);
  });

  it('renders localized unavailable when live APY data is missing', () => {
    const { getByTestId, getByText } = renderHero(
      createModel({
        currentApyPercent: undefined,
        currentApyChangePercent: undefined,
      }),
    );

    expect(
      getByTestId(MoneyEarningsViewTestIds.APY_PERCENTAGE),
    ).toHaveTextContent(strings('money.earnings.unavailable'));
    expect(
      getByText(
        formatApyDateRange(DEFAULT_DATE_RANGE, 'en-US', false) as string,
      ),
    ).toBeOnTheScreen();
  });
});
