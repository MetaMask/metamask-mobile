import type {
  AssetRoute,
  PerpsOrderCapabilities,
  SubscribeMarginAdjustmentLimitsParams,
} from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import { resetMarginModeControllerMocks as resetSharedMarginModeControllerMocks } from '../../../../../tests/component-view/helpers/perpsMarginModeTestHelpers';

/** Venue capabilities that allow a Cross order on the margin-mode markets. */
export const crossMarginCapabilities = {
  status: 'ready',
  providerId: 'hyperliquid',
  supportedStrategies: [],
  supportedMarginModes: ['isolated', 'cross'],
} as const satisfies PerpsOrderCapabilities;

/** A complete Arbitrum USDC withdrawal route, chain included. */
export const arbitrumWithdrawalRoute: AssetRoute = {
  assetId:
    'eip155:42161/erc20:0xaf88d065e77c8cC2239327C5EDb3A432268e5831/default',
  chainId: 'eip155:42161',
  contractAddress: '0x2df1c51e09aecf9cacb7bc98cb1742757f163df7',
  constraints: { minAmount: '10' },
};

/**
 * Controller reads the Perps views make that the shared component-view Engine
 * mock does not provide, or provides without a withdrawal route chain. Call
 * from `beforeEach` so each test starts from these defaults.
 */
export function installPerpsViewControllerMocks(): void {
  const controller = Engine.context.PerpsController as unknown as Record<
    string,
    unknown
  >;
  controller.subscribeToMarginAdjustmentLimits = jest.fn(
    ({ callback }: SubscribeMarginAdjustmentLimitsParams) => {
      callback({ status: 'unavailable', reason: 'provider' });
      return () => undefined;
    },
  );
  jest
    .mocked(Engine.context.PerpsController)
    .getWithdrawalRoutes.mockReturnValue([arbitrumWithdrawalRoute]);
}

/**
 * Shared margin-mode reset, plus the venue capabilities the order form reads
 * before it offers Cross.
 */
export function resetMarginModeControllerMocks(): void {
  resetSharedMarginModeControllerMocks();
  installPerpsViewControllerMocks();
  jest
    .mocked(Engine.context.PerpsController)
    .getOrderCapabilities.mockReset()
    .mockResolvedValue(crossMarginCapabilities);
}
