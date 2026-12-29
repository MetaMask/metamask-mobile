import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { SmokePredictions } from '../../tags.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import FixtureBuilder from '../../framework/fixtures/FixtureBuilder.js';
import {
  PREDEFINED_TOKENS,
  type TokenHolding,
} from '../../framework/fixtures/mmpay-token-holdings-registry.js';
import {
  remoteFeatureFlagPredictEnabled,
  confirmationFeatureFlags,
} from '../../api-mocking/mock-responses/feature-flags-mocks.js';
import {
  POLYMARKET_ACTIVITY_MOCKS,
  POLYMARKET_LEGACY_SAFE_ACCOUNT_MOCKS,
  POLYMARKET_POLYGON_RELAY_NETWORK_FLAGS_MOCKS,
  POLYMARKET_POLYGON_RELAY_POLLING_MOCKS,
  POLYMARKET_POSITIONS_WITH_WINNINGS_MOCKS,
  POLYMARKET_TRANSACTION_SENTINEL_MOCKS,
  POLYMARKET_USDC_BALANCE_MOCKS,
  POLYMARKET_WITHDRAW_BALANCE_LOAD_MOCKS,
} from '../../api-mocking/mock-responses/polymarket/polymarket-mocks.js';
import { applyTokenHoldingsMocks } from '../../api-mocking/mock-responses/pay/holdings-mocks.js';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { Mockttp } from 'mockttp';
import { setupRemoteFeatureFlagsMock } from '../../api-mocking/helpers/remoteFeatureFlagsHelper.js';
import PredictHome from '../../page-objects/Predict/PredictHome.js';
import {
  confirmLegacyPredictWithdraw,
  openPredictHomeFromWallet,
} from '../../flows/predict.flow.js';
import {
  loginForPredictTests,
  remoteFeatureFlagExtendedSportsMarketsDisabledForPredictSmoke,
  remoteFeatureFlagPerpsDisabledForPredictSmoke,
  remoteFeatureFlagPolygonStableTokensForPredictSmoke,
  remoteFeatureFlagWithdrawAnyTokenDisabled,
} from './helpers/predict-helpers.js';
import { PlatformDetector } from '../../framework/PlatformLocator.js';

// Mirror MM Pay predict-withdraw: seed native MATIC/POL so insufficient-gas
// alerts do not block confirm while Safe pUSD gas-fee-token check races.
const LEGACY_PREDICT_WITHDRAW_HOLDINGS: TokenHolding[] = [
  { ...PREDEFINED_TOKENS.POLYGON.POL, symbol: 'MATIC', amount: '1' },
  { ...PREDEFINED_TOKENS.POLYGON.POL, amount: '1' },
];

const PredictionMarketFeature = async (mockServer: Mockttp) => {
  // Polygon predict withdraw publishes via EIP-7702 transaction relay, not Infura eth_sendRawTransaction.
  await POLYMARKET_POLYGON_RELAY_NETWORK_FLAGS_MOCKS(mockServer);
  await POLYMARKET_POLYGON_RELAY_POLLING_MOCKS(mockServer);
  await setupRemoteFeatureFlagsMock(mockServer, {
    ...remoteFeatureFlagPerpsDisabledForPredictSmoke(),
    ...remoteFeatureFlagExtendedSportsMarketsDisabledForPredictSmoke(),
    ...remoteFeatureFlagPredictEnabled(true),
    ...Object.assign({}, ...confirmationFeatureFlags),
    ...remoteFeatureFlagPolygonStableTokensForPredictSmoke(),
    ...remoteFeatureFlagWithdrawAnyTokenDisabled(),
    carouselBanners: false,
  });
  await applyTokenHoldingsMocks(mockServer, LEGACY_PREDICT_WITHDRAW_HOLDINGS);
  await POLYMARKET_USDC_BALANCE_MOCKS(mockServer); // Sets up all RPC mocks needed for withdraw flow
  // Keep this smoke test on the legacy Safe withdraw path.
  await POLYMARKET_LEGACY_SAFE_ACCOUNT_MOCKS(mockServer);
  await POLYMARKET_ACTIVITY_MOCKS(mockServer);
  await POLYMARKET_TRANSACTION_SENTINEL_MOCKS(mockServer); // needed to load the withdraw/deposit/claim screen
  await POLYMARKET_POSITIONS_WITH_WINNINGS_MOCKS(mockServer, false); // do not include winnings for claim flow
  await POLYMARKET_WITHDRAW_BALANCE_LOAD_MOCKS(mockServer);
};

appiumTest.describe(SmokePredictions('Predictions Withdraw'), () => {
  // Skipped on iOS (flaky on main): confirm button stays disabled after 60s.
  // Tracked in MMQA-2678 (https://consensyssoftware.atlassian.net/browse/MMQA-2678).
  // Fix in progress: https://github.com/MetaMask/metamask-mobile/pull/41137
  appiumTest(
    'withdraws from Predict balance',
    async ({ driver: _driver, currentDeviceDetails }) => {
      appiumTest.skip(
        PlatformDetector.isIOS(),
        'Flaky on main (iOS): confirm-button never enables; tracked in MMQA-2678',
      );

      await withFixtures(
        {
          fixture: new FixtureBuilder()
            .withPolygon()
            // Override ticker MATIC (stale, from withPolygon) with POL so the
            // app's native-fiat lookup hits the seeded POL rate.
            .withNetworkController({
              type: 'rpc',
              chainId: '0x89',
              rpcUrl: 'https://polygon-mainnet.infura.io/v3/mock',
              nickname: 'Polygon',
              ticker: 'POL',
            })
            // Polygon bridged USDC must be in TokenController so confirmation's
            // useUpdateTokenAmount gets decimals=6. Otherwise decimals fall back to 18 and
            // "5" USDC is encoded as 5e18 raw — Predict signWithdraw then throws
            // "Decoded USDC amount is invalid or too large".
            .withTokens(
              [
                {
                  address: '0x2791bca1f2de4661ed88a30c99a7a9449aa84174',
                  decimals: 6,
                  name: 'USD Coin (PoS)',
                  symbol: 'USDC.e',
                },
              ],
              CHAIN_IDS.POLYGON,
            )
            .withTokenHoldings(LEGACY_PREDICT_WITHDRAW_HOLDINGS)
            // STX + sendBundle on Polygon would skip Delegation7702PublishHook and use the
            // smart-transaction publish path (not covered by POLYMARKET_TRANSACTION_SENTINEL_MOCKS).
            .withDisabledSmartTransactions()
            .build(),
          restartDevice: true,
          disableLocalNodes: true,
          testSpecificMock: PredictionMarketFeature,
          currentDeviceDetails,
        },
        async () => {
          await loginForPredictTests();

          await openPredictHomeFromWallet();
          await PredictHome.expectPrimaryValueVisible();
          await PredictHome.tapWithdraw();
          // Safe gas-fee-token preflight (Sentinel tokenFees → pUSD) can keep
          // confirm disabled >30s under CI load; helper uses a 60s enable budget.
          await confirmLegacyPredictWithdraw('5');

          await PredictHome.waitForScreenToDisplay({
            description:
              'Predict home should be visible after withdraw confirmation',
          });
        },
      );
    },
  );
});
