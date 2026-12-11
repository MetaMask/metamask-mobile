import type { PredictAccountReadinessView } from '../../../accountReadiness';
import {
  getHomePortfolioMode,
  type HomePortfolioMode,
} from './homePortfolioMode';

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
