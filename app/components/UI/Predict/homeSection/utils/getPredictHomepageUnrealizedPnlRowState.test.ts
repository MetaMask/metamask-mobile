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

  it('shows a loading row when positions exist and pnl is loading', () => {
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

    expect(result).toEqual({
      show: true,
      isLoading: false,
      valueText: '-$10.00 (-50%)',
      tone: 'negative',
    });
  });

  it('uses neutral tone for a sub-cent loss that rounds to zero', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      pnl: { amount: -0.004, percent: -0.004 },
    });

    expect(result).toEqual({
      show: true,
      isLoading: false,
      valueText: '+$0.00 (+0%)',
      tone: 'neutral',
    });
  });

  it('leaves a percent that rounds to zero unsigned next to a cent loss', () => {
    // A $500 position that falls to $499.99.
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      pnl: { amount: -0.01, percent: -0.002 },
    });

    expect(result).toEqual({
      show: true,
      isLoading: false,
      valueText: '-$0.01 (0%)',
      tone: 'negative',
    });
  });

  it('leaves an amount that rounds to zero unsigned next to a percent loss', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      pnl: { amount: -0.004, percent: -40 },
    });

    expect(result).toEqual({
      show: true,
      isLoading: false,
      valueText: '$0.00 (-40%)',
      tone: 'negative',
    });
  });

  it('shows only the amount when percent is undefined', () => {
    const result = getPredictHomepageUnrealizedPnlRowState({
      ...baseInput,
      pnl: { amount: 4, percent: undefined },
    });

    expect(result).toEqual({
      show: true,
      isLoading: false,
      valueText: '+$4.00',
      tone: 'positive',
    });
  });
});
