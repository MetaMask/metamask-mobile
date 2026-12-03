/**
 * Cold start with a persisted direct Hyperliquid session, through the installed
 * PerpsController, for each value of the multi-provider flag.
 */
// Register the harness's I/O mocks before importing the controller package.
import { buildPerpsPersistedStateHarness } from '../../../../../tests/integration/harnesses/perps/perps';
import type { PerpsControllerState } from '@metamask/perps-controller';

const persistedBalances = {
  hyperliquid: {
    totalBalance: '123.45',
    unrealizedPnl: '1.5',
    lastUpdated: 1,
  },
} as unknown as PerpsControllerState['perpsBalances'];

const persistedAccountState = {
  availableBalance: '100',
  totalBalance: '123.45',
  marginUsed: '0',
  unrealizedPnl: '1.5',
  returnOnEquity: '0',
} as unknown as PerpsControllerState['accountState'];

function directHyperliquidState(): Partial<PerpsControllerState> {
  return {
    activeProvider: 'hyperliquid',
    hasExplicitProviderSelection: false,
    hasMigratedToMultiProvider: false,
    accountState: persistedAccountState,
    perpsBalances: persistedBalances,
  };
}

describe('Perps multi-provider startup — integration', () => {
  it('keeps the saved mode and cached balances when multi-provider mode is off', async () => {
    const { controller } = buildPerpsPersistedStateHarness(
      directHyperliquidState(),
      { multiProviderModeEnabled: false },
    );

    try {
      expect(controller.state.activeProvider).toBe('hyperliquid');
      expect(controller.state.perpsBalances).toEqual(persistedBalances);
      expect(controller.state.accountState).toEqual(persistedAccountState);
    } finally {
      await controller.disconnect();
    }
  });

  it('moves the saved session to aggregated mode when multi-provider mode is on', async () => {
    const { controller } = buildPerpsPersistedStateHarness(
      directHyperliquidState(),
      { multiProviderModeEnabled: true },
    );

    try {
      expect(controller.state.activeProvider).toBe('aggregated');
      expect(controller.state.defaultProvider).toBe('hyperliquid');
    } finally {
      await controller.disconnect();
    }
  });
});
