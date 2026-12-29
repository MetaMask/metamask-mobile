/**
 * Cold start with a persisted direct Hyperliquid session, through the installed
 * PerpsController, for each value of the multi-provider flag.
 */
// Register the harness's I/O mocks before importing the controller package.
import {
  buildDirectHyperliquidPersistedState,
  buildPerpsPersistedStateHarness,
} from '../../../../../tests/integration/harnesses/perps/perps';
import type { PerpsControllerState } from '@metamask/perps-controller';

const persistedBalances = {
  hyperliquid: {
    totalBalance: '123.45',
    unrealizedPnl: '1.5',
    lastUpdated: 1,
  },
} as unknown as PerpsControllerState['perpsBalances'];

describe('Perps multi-provider startup — integration', () => {
  it.each([
    { multiProviderModeEnabled: false, mode: 'hyperliquid' },
    { multiProviderModeEnabled: true, mode: 'aggregated' },
  ])(
    'keeps cached balances on startup when multi-provider mode is $multiProviderModeEnabled',
    async ({ multiProviderModeEnabled, mode }) => {
      const { controller } = buildPerpsPersistedStateHarness(
        buildDirectHyperliquidPersistedState({
          perpsBalances: persistedBalances,
        }),
        { multiProviderModeEnabled },
      );

      try {
        expect(controller.state.activeProvider).toBe(mode);
        expect(controller.state.perpsBalances).toEqual(persistedBalances);
      } finally {
        await controller.disconnect();
      }
    },
  );
});
