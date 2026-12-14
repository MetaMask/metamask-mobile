import { getPredictHomepageUnrealizedPnlRowState } from './getPredictHomepageUnrealizedPnlRowState';

const baseInput = {
  hasPositions: true,
  privacyMode: false,
  isPnlLoading: false,
  pnl: { amount: 2454.896, percent: 45.4546 },
};

describe('getPredictHomepageUnrealizedPnlRowState', () => {
  it('hides the row when there are no positions', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      hasPositions: false,
    });

    expect(result).toEqual({ show: false, isLoading: false, tone: 'neutral' });
  });

  it('hides the row in privacy mode', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      privacyMode: true,
    });

    expect(result.show).toBe(false);
  });

  it('shows a loading row while positions load', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      isPnlLoading: true,
    });

    expect(result).toEqual({ show: true, isLoading: true, tone: 'neutral' });
  });

  it('hides the row when pnl is missing', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      pnl: undefined,
    });

    expect(result.show).toBe(false);
  });

  it('formats a positive amount and percent with positive tone', () => {
    const result = getPredictHomepageUnrealizedPnlRowState(baseInput);

    expect(result).toEqual({
      show: true,
      isLoading: false,
      valueText: '+$2,454.90 (+45.45%)',
      tone: 'positive',
    });
  });

  it('uses negative tone for a negative amount', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      pnl: { amount: -10, percent: -50 },
    });

    expect(result).toMatchObject({ show: true, tone: 'negative' });
  });

  it('uses neutral tone and zero percent when percent is undefined', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      pnl: { amount: 0, percent: undefined },
    });

    expect(result).toMatchObject({ show: true, tone: 'neutral' });
  });
});
