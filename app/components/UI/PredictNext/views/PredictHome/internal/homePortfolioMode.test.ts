import type { PredictAccountReadinessView } from '../../../accountReadiness';
import { PredictError, PredictErrorCode } from '../../../errors';
import type { PredictPortfolioSummary } from '../../../types';
import {
  getHomeBalanceState,
  getHomePortfolioMode,
  holdsFunds,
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
    ['unknown', 'idle', 'checking'],
    ['unknown', 'checking', 'checking'],
    ['unknown', 'failed', 'check_failed'],
    ['unknown', 'unavailable', 'check_failed'],
  ])('maps %s with a %s check to %s', (readiness, check, mode) => {
    expect(getHomePortfolioMode({ readiness, check })).toBe(mode);
  });
});

describe('getHomePortfolioMode with funds', () => {
  it.each<
    [
      PredictAccountReadinessView['readiness'],
      PredictAccountReadinessView['check'],
    ]
  >([
    ['setup_required', 'settled'],
    ['setup_in_progress', 'settled'],
    ['ineligible', 'settled'],
    ['unknown', 'settled'],
    ['unknown', 'checking'],
    ['unknown', 'failed'],
    ['unknown', 'unavailable'],
  ])('is ready for %s with a %s check', (readiness, check) => {
    expect(
      getHomePortfolioMode({ readiness, check }, { holdsFunds: true }),
    ).toBe('ready');
  });
});

describe('holdsFunds', () => {
  const summary = (totalValue: string): PredictPortfolioSummary =>
    ({ totalValue }) as PredictPortfolioSummary;

  it.each([
    [undefined, false],
    [summary('0'), false],
    [summary('0.00'), false],
    [summary('0.01'), true],
    [summary('168.13'), true],
  ])('reads %o as holding funds: %s', (value, expected) => {
    expect(holdsFunds(value)).toBe(expected);
  });
});
