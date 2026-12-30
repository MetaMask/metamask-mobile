/**
 * Integration tests — Lighter batch close through the real controller and
 * provider seam with simulated venue I/O.
 *
 * REAL: installed Core PerpsController, TradingService, LighterProvider and
 * response validation.
 * MOCKED: Lighter venue HTTP, signer WASM and disk storage (harness I/O).
 */
import { buildLighterRecoveryHarness } from '../../../../../tests/integration/harnesses/perps/lighter-recovery';
import {
  getBatchOperationStatus,
  PERPS_ERROR_CODES,
  type PerpsProvider,
  type Position,
} from '@metamask/perps-controller';
import { hasUnconfirmedSubmission } from '../utils/perpsBatchFeedback';

describe('Lighter batch close — controller/provider integration', () => {
  it('closes a position whose account row omits optional allocatedMargin', async () => {
    const perps = buildLighterRecoveryHarness({ mode: 'isolated-write' });
    try {
      expect(perps.venue.positions[0]).not.toHaveProperty('allocatedMargin');
      await perps.controller.init();

      const result = await perps.controller.closePositions({
        providerId: 'lighter',
        symbols: ['BTC'],
      });

      expect(result).toMatchObject({
        success: true,
        successCount: 1,
        failureCount: 0,
      });
      expect(getBatchOperationStatus(result)).toBe('all');
      expect(perps.submissions.map(({ txType }) => txType)).toEqual([14]);
      expect(perps.venue.active).toEqual([
        expect.objectContaining({
          marketIndex: 1,
          initialBaseAmount: '0.1',
          reduceOnly: 1,
          isAsk: true,
        }),
      ]);
    } finally {
      await perps.teardown();
    }
  });

  it('keeps an absent venue acknowledgement unconfirmed', async () => {
    const perps = buildLighterRecoveryHarness({ mode: 'isolated-write' });
    try {
      await perps.controller.init();
      perps.venue.submission = 'unknown';

      const result = await perps.controller.closePositions({
        providerId: 'lighter',
        symbols: ['BTC'],
      });

      expect(hasUnconfirmedSubmission(result)).toBe(true);
      expect(getBatchOperationStatus(result)).not.toBe('all');
      expect(result.results).toEqual([
        expect.objectContaining({
          symbol: 'BTC',
          success: false,
          providerId: 'lighter',
          error: PERPS_ERROR_CODES.BATCH_SUBMISSION_UNCONFIRMED,
        }),
      ]);
    } finally {
      await perps.teardown();
    }
  });

  it('closes only the selected venue when both venues hold the same symbol', async () => {
    const perps = buildLighterRecoveryHarness({ mode: 'isolated-write' });
    try {
      await perps.controller.init();
      const switched = await perps.controller.switchProvider('aggregated');
      expect(switched).toMatchObject({
        success: true,
        providerId: 'aggregated',
      });
      const providers = (
        perps.controller as unknown as {
          providers: Map<string, PerpsProvider>;
        }
      ).providers;
      const hyperliquid = providers.get('hyperliquid') as PerpsProvider;
      const siblingPosition: Position = {
        symbol: 'BTC',
        providerId: 'hyperliquid',
        size: '0.05',
        entryPrice: '100000',
        positionValue: '5000',
        unrealizedPnl: '0',
        marginUsed: '1000',
        leverage: { type: 'cross', value: 5 },
        liquidationPrice: '80000',
        maxLeverage: 50,
        returnOnEquity: '0',
        cumulativeFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' },
        takeProfitPrice: undefined,
        stopLossPrice: undefined,
        takeProfitCount: 0,
        stopLossCount: 0,
      };
      jest
        .spyOn(hyperliquid, 'getPositions')
        .mockResolvedValue([siblingPosition]);
      const siblingClose = jest.spyOn(hyperliquid, 'closePositions' as never);

      const result = await perps.controller.closePositions({
        providerId: 'lighter',
        symbols: ['BTC'],
      });

      expect(result).toMatchObject({
        success: true,
        successCount: 1,
        failureCount: 0,
      });
      expect(getBatchOperationStatus(result)).toBe('all');
      expect(siblingClose).not.toHaveBeenCalled();
      expect(perps.submissions.map(({ txType }) => txType)).toEqual([14]);
      expect(perps.venue.active).toHaveLength(1);
    } finally {
      await perps.teardown();
    }
  });
});
