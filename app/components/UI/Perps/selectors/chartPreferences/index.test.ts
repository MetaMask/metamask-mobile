import type { RootState } from '../../../../../reducers';
import { selectPerpsChartIndicators } from '.';

const stateWith = (perpsChartPreferences?: Record<string, unknown>) =>
  ({ settings: { perpsChartPreferences } }) as unknown as RootState;

describe('selectPerpsChartIndicators', () => {
  it('defaults to Volume when nothing is saved', () => {
    expect(selectPerpsChartIndicators(stateWith({}))).toEqual(['Volume']);
  });

  it('keeps known indicators and drops unknown ones', () => {
    expect(
      selectPerpsChartIndicators(
        stateWith({ indicators: ['RSI', 'MA20', 'FOO', 5] }),
      ),
    ).toEqual(['RSI', 'MA20']);
  });

  it('returns the same reference after an unrelated settings change', () => {
    const indicators = ['RSI'];
    const first = selectPerpsChartIndicators(
      stateWith({ indicators, preferredCandlePeriod: '1h' }),
    );
    const second = selectPerpsChartIndicators(
      stateWith({ indicators, preferredCandlePeriod: '5m' }),
    );

    expect(second).toBe(first);
  });

  it('keeps an explicitly empty selection', () => {
    expect(selectPerpsChartIndicators(stateWith({ indicators: [] }))).toEqual(
      [],
    );
  });
});
