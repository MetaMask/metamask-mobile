import type { PredictAccountReadinessView } from '../../../accountReadiness';
import { PredictError, PredictErrorCode } from '../../../errors';
import {
  getHomeBalanceState,
  getHomePortfolioMode,
  type HomeBalanceState,
  type HomePortfolioMode,
} from './homePortfolioMode';

const SETTLED_SUMMARY = { isPending: false, hasData: true, error: null };

describe('getHomeBalanceState', () => {
  it.each<[HomePortfolioMode, HomeBalanceState | undefined]>([
    ['checking', 'loading'],
    ['check_failed', undefined],
    ['setup', undefined],
    ['ineligible', undefined],
  ])('reports a %s portfolio as %s', (portfolioMode, balanceState) => {
    expect(
      getHomeBalanceState({
        isBlocked: false,
        portfolioMode,
        summary: SETTLED_SUMMARY,
      }),
    ).toBe(balanceState);
  });

  it('reports a regional block first, whatever the portfolio mode', () => {
    expect(
      getHomeBalanceState({
        isBlocked: true,
        portfolioMode: 'setup',
        summary: SETTLED_SUMMARY,
      }),
    ).toBe('geo_blocked');
  });

  it.each<
    [
      string,
      Parameters<typeof getHomeBalanceState>[0]['summary'],
      HomeBalanceState,
    ]
  >([
    ['a loaded Summary', SETTLED_SUMMARY, 'ready'],
    [
      'a pending Summary',
      { isPending: true, hasData: false, error: null },
      'loading',
    ],
    [
      'a geo-blocked Summary',
      {
        isPending: false,
        hasData: false,
        error: PredictError.from(PredictErrorCode.GEO_BLOCKED),
      },
      'geo_blocked',
    ],
    [
      'a failed Summary',
      { isPending: false, hasData: false, error: new Error('failed') },
      'error',
    ],
  ])(
    'reports a ready account with %s as %s',
    (_label, summary, balanceState) => {
      expect(
        getHomeBalanceState({
          isBlocked: false,
          portfolioMode: 'ready',
          summary,
        }),
      ).toBe(balanceState);
    },
  );
});

describe('getHomePortfolioMode', () => {
  it.each<
    [
      PredictAccountReadinessView['readiness'],
      PredictAccountReadinessView['check'],
      HomePortfolioMode,
    ]
  >([
    ['ready', 'settled', 'ready'],
    ['setup_required', 'settled', 'setup'],
    ['setup_in_progress', 'settled', 'setup'],
    ['ineligible', 'settled', 'ineligible'],
    ['unknown', 'settled', 'setup'],
    ['unknown', 'checking', 'checking'],
    ['unknown', 'failed', 'check_failed'],
    ['unknown', 'unavailable', 'check_failed'],
  ])('maps %s with a %s check to %s', (readiness, check, mode) => {
    expect(getHomePortfolioMode({ readiness, check })).toBe(mode);
  });
});
