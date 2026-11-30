import { Mockttp } from 'mockttp';
import { TransactionType } from '@metamask/transaction-controller';
import {
  test as appiumTest,
  type CurrentDeviceDetails,
} from '../../../framework/fixtures/playwright/index.js';
import { withFixtures } from '../../../framework/fixtures/FixtureHelper.js';
import FixtureBuilder, {
  DEFAULT_FIXTURE_ACCOUNT,
} from '../../../framework/fixtures/FixtureBuilder.js';
import {
  PREDEFINED_TOKENS,
  type TokenHolding,
} from '../../../framework/fixtures/mmpay-token-holdings-registry.js';
import {
  RampsRegions,
  RampsRegionsEnum,
} from '../../../framework/Constants.js';
import {
  fetchTransakStagingApiKey,
  resolveTransakSandboxAccessToken,
  type TransakSandboxToken,
  type TransakSandboxTokenPrefix,
} from '../../../framework/transakSandboxToken.js';
import type CommandQueueServer from '../../../framework/fixtures/CommandQueueServer.js';
import { SmokeHeadlessBuySandbox } from '../../../tags.js';
import { loginToAppPlaywright } from '../../../flows/wallet.flow.js';
import {
  completeTransakKycUntilCheckout,
  requireTransakSandboxToken,
  seedTransakSandboxAccessToken,
  TRANSAK_SANDBOX_AT_PERSONA,
  TRANSAK_SANDBOX_US_PERSONA,
} from '../../../flows/transak-sandbox.flow.js';
import TabBarComponent from '../../../page-objects/wallet/TabBarComponent.js';
import MoneyHomeView from '../../../page-objects/Money/MoneyHomeView.js';
import MoneyAddMoneySheet from '../../../page-objects/Money/MoneyAddMoneySheet.js';
import TransactionPayConfirmation from '../../../page-objects/Confirmation/TransactionPayConfirmation.js';
import FooterActions from '../../../page-objects/Browser/Confirmations/FooterActions.js';
import TransakWidget from '../../../page-objects/Ramps/TransakWidget.js';
import { setupRemoteFeatureFlagsMock } from '../../../api-mocking/helpers/remoteFeatureFlagsHelper.js';
import {
  getBaseFlags,
  moneyAccountDepositFlags,
} from '../../../api-mocking/mock-responses/pay/feature-flag-mocks.js';
import { MONEY_ACCOUNT_DEPOSIT_MOCKS } from '../../../api-mocking/mock-responses/pay/money-account-deposit-mocks.js';
import { applyTokenHoldingsMocks } from '../../../api-mocking/mock-responses/pay/holdings-mocks.js';
import { getDecodedProxiedURL } from '../../notifications/utils/helpers.js';
import { createLogger } from '../../../framework/logger.js';

const logger = createLogger({ name: 'HeadlessBuySandbox' });

/**
 * Hosts forwarded to the real network for this spec only. The `main-e2e-uat`
 * build points the ramps API at UAT and Transak at Staging, which is the
 * Transak sandbox. The UAT auth hosts are live because the ramps API rejects
 * the default mocked JWT with 403 "invalid access token". The other UAT
 * services have no mocks (the defaults target Production hosts).
 */
const TRANSAK_STAGING_LIVE_HOSTS = [
  'authentication.uat-api.cx.metamask.io',
  'oidc.uat-api.cx.metamask.io',
  'user-storage.uat-api.cx.metamask.io',
  'trigger.uat-api.cx.metamask.io',
  'money.uat-api.cx.metamask.io',
  'api-gateway-stg.transak.com',
  'global-stg.transak.com',
  'on-ramp.uat-api.cx.metamask.io',
  'on-ramp-cache.uat-api.cx.metamask.io',
  'uat-static.cx.metamask.io',
];

/**
 * `HEADLESS_BUY_SANDBOX_REGION` picks the sandbox customer: `us` (California,
 * USD) or `eu` (Austria, EUR, the default). The stored token decides which
 * Transak user signs in.
 */
const SANDBOX_TARGETS = {
  us: {
    region: RampsRegions[RampsRegionsEnum.UNITED_STATES],
    persona: TRANSAK_SANDBOX_US_PERSONA,
  },
  eu: {
    region: RampsRegions[RampsRegionsEnum.AUSTRIA],
    persona: TRANSAK_SANDBOX_AT_PERSONA,
  },
} as const;

const SANDBOX_TARGET =
  process.env.HEADLESS_BUY_SANDBOX_REGION === 'us'
    ? SANDBOX_TARGETS.us
    : SANDBOX_TARGETS.eu;

const DEPOSIT_AMOUNT = '50';

const MONEY_DEPOSIT_HOLDINGS: TokenHolding[] = [
  { ...PREDEFINED_TOKENS.ETHEREUM.ETH, amount: '1' },
  { ...PREDEFINED_TOKENS.MONAD.MON, amount: '20' },
];

const baseFiatFlagVersion = (
  getBaseFlags().confirmations_pay_fiat as {
    versions: Record<string, Record<string, unknown>>;
  }
).versions['8.0.0'];

// The Staging gateway rejects a dummy partner key, so the real Staging key
// (from the exp flags or TRANSAK_SANDBOX_API_KEY) is served to the app.
const sandboxFeatureFlags = (
  transakApiKey: string,
): Record<string, unknown> => ({
  ...moneyAccountDepositFlags(),
  confirmations_pay_fiat: {
    versions: {
      '8.0.0': {
        ...baseFiatFlagVersion,
        enabledTransactionTypes: [TransactionType.moneyAccountDeposit],
      },
    },
  },
  depositConfig: {
    active: true,
    providerApiKey: transakApiKey,
    entrypoints: { walletActions: true },
    minimumVersion: '1.0.0',
  },
});

const FORWARD_SKIP_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding',
]);

/**
 * Forwards ramps quotes calls to whichever cluster the build targets and logs
 * the real status and body, so a failed quote shows the backend's reason.
 *
 * @param mockServer - The mock server instance.
 */
const logLiveRampsQuotes = async (mockServer: Mockttp) => {
  await mockServer
    .forGet('/proxy')
    .matching((request) =>
      /on-ramp\.[a-z-]*api\.cx\.metamask\.io\/v2\/quotes/.test(
        getDecodedProxiedURL(request.url),
      ),
    )
    .asPriority(1000)
    .thenCallback(async (request) => {
      const url = getDecodedProxiedURL(request.url);
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(request.headers)) {
        if (value && !FORWARD_SKIP_HEADERS.has(key.toLowerCase())) {
          headers[key] = Array.isArray(value) ? value[0] : value;
        }
      }
      const response = await fetch(url, { headers });
      const body = await response.text();
      logger.info(`Live quotes ${response.status} for ${url}`);
      logger.info(`Live quotes body: ${body.slice(0, 2_000)}`);
      return {
        statusCode: response.status,
        body,
        headers: { 'content-type': 'application/json' },
      };
    });
};

/**
 * Forwards Transak Staging gateway calls and logs each status. Bodies carry
 * the email, API key, and access tokens, so only an error body is logged.
 *
 * @param mockServer - The mock server instance.
 */
const logLiveTransakGateway = async (mockServer: Mockttp) => {
  await mockServer
    .forAnyRequest()
    .matching(
      (request) =>
        request.path.startsWith('/proxy') &&
        getDecodedProxiedURL(request.url).startsWith(
          'https://api-gateway-stg.transak.com/',
        ),
    )
    .asPriority(1000)
    .thenCallback(async (request) => {
      const url = getDecodedProxiedURL(request.url);
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(request.headers)) {
        if (value && !FORWARD_SKIP_HEADERS.has(key.toLowerCase())) {
          headers[key] = Array.isArray(value) ? value[0] : value;
        }
      }
      const hasBody = !['GET', 'HEAD'].includes(request.method);
      const response = await fetch(url, {
        method: request.method,
        headers,
        body: hasBody ? await request.body.getText() : undefined,
      });
      const body = await response.text();
      const { pathname } = new URL(url);
      logger.info(`Transak ${request.method} ${pathname} ${response.status}`);
      if (!response.ok) {
        logger.info(`Transak error body: ${body.slice(0, 1_000)}`);
      }
      return {
        statusCode: response.status,
        body,
        headers: {
          'content-type':
            response.headers.get('content-type') ?? 'application/json',
        },
      };
    });
};

const sandboxMocks = async (mockServer: Mockttp) => {
  await logLiveRampsQuotes(mockServer);
  await logLiveTransakGateway(mockServer);
  await setupRemoteFeatureFlagsMock(
    mockServer,
    sandboxFeatureFlags(await fetchTransakStagingApiKey()),
  );
  await applyTokenHoldingsMocks(mockServer, MONEY_DEPOSIT_HOLDINGS);
  await MONEY_ACCOUNT_DEPOSIT_MOCKS(mockServer, 'eth');
};

const sandboxFixture = () =>
  new FixtureBuilder()
    .withDisabledSmartTransactions()
    .withTokenHoldings(MONEY_DEPOSIT_HOLDINGS)
    .withRampsSelectedRegion(SANDBOX_TARGET.region)
    .withTransactions([
      {
        id: 'prior-money-deposit-tx',
        type: TransactionType.moneyAccountDeposit,
        status: 'confirmed',
        txParams: { from: DEFAULT_FIXTURE_ACCOUNT },
      },
    ])
    .withCompletedOnboardingStepper('money-home-onboarding-stepper', 2)
    .build();

/**
 * Reads the stored Transak token (`<prefix>_ACCESS_TOKEN` or `_FILE`). There
 * is no OTP fallback, so a missing token fails the case before the app starts.
 *
 * @param prefix - Token variables to read.
 * @returns The token.
 */
async function requireSandboxToken(
  prefix: TransakSandboxTokenPrefix,
): Promise<TransakSandboxToken> {
  return requireTransakSandboxToken(
    await resolveTransakSandboxAccessToken(process.env, prefix),
    prefix,
  );
}

/**
 * Login, seed the token, Money tab, Add, fiat card, amount, Confirm: opens
 * HEADLESS_ENTRY, then walks KYC until the card checkout shows.
 *
 * @param token - Stored Transak token to seed.
 * @param commandQueueServer - Fixture command queue, used to seed the token.
 */
async function startHeadlessBuyUntilCheckout(
  token: TransakSandboxToken,
  commandQueueServer: CommandQueueServer | undefined,
): Promise<void> {
  await loginToAppPlaywright({ scenarioType: 'e2e' });
  if (!commandQueueServer) {
    throw new Error('Token sign-in needs useCommandQueueServer: true');
  }
  // Seed before Confirm: the native quote checks the token vault on Confirm.
  await seedTransakSandboxAccessToken(commandQueueServer, token);
  await TabBarComponent.tapMoney();
  await MoneyHomeView.expectMoneyHomeVisible();
  await MoneyHomeView.tapAdd();
  await MoneyAddMoneySheet.expectVisible();
  await MoneyAddMoneySheet.tapFiatCard();

  await TransactionPayConfirmation.expectKeypadDigitsLoaded();
  await TransactionPayConfirmation.enterAmountAndContinue(DEPOSIT_AMOUNT);
  await TransactionPayConfirmation.selectDebitCardPayment();
  await FooterActions.tapConfirmToStartHeadlessBuy();

  await completeTransakKycUntilCheckout(SANDBOX_TARGET.persona);
}

const fixtureOptions = (currentDeviceDetails: CurrentDeviceDetails) => ({
  fixture: sandboxFixture(),
  currentDeviceDetails,
  restartDevice: true,
  disableLocalNodes: true,
  liveHosts: TRANSAK_STAGING_LIVE_HOSTS,
  testSpecificMock: sandboxMocks,
  useCommandQueueServer: true,
});

appiumTest.describe(
  SmokeHeadlessBuySandbox('Headless Buy from MM Pay against Transak Staging'),
  () => {
    // Three live cases; each seeds a stored token, then may need KYC forms and 3DS.
    appiumTest.describe.configure({ timeout: 18 * 60_000 });

    appiumTest(
      'completed card order dismisses the headless overlay',
      async ({ driver: _driver, currentDeviceDetails }) => {
        appiumTest.setTimeout(6 * 60_000);
        const token = await requireSandboxToken('TRANSAK_SANDBOX');

        await withFixtures(
          fixtureOptions(currentDeviceDetails),
          async ({ commandQueueServer }) => {
            await startHeadlessBuyUntilCheckout(token, commandQueueServer);

            await TransakWidget.payWithSandboxCard();
            await TransakWidget.expectClosed(120_000);
            await TransactionPayConfirmation.expectHeadlessOverlayDismissed();

            // The order auto-submits the deposit, which returns to Money
            // home. A tap there only lands if the overlay is gone.
            await MoneyHomeView.expectMoneyHomeVisible();
            await MoneyHomeView.tapAdd();
            await MoneyAddMoneySheet.expectVisible();
          },
        );
      },
    );

    appiumTest(
      'closing the checkout sheet dismisses the headless overlay',
      async ({ driver: _driver, currentDeviceDetails }) => {
        appiumTest.setTimeout(6 * 60_000);
        const token = await requireSandboxToken('TRANSAK_SANDBOX');

        await withFixtures(
          fixtureOptions(currentDeviceDetails),
          async ({ commandQueueServer }) => {
            await startHeadlessBuyUntilCheckout(token, commandQueueServer);

            await TransakWidget.expectVisible();
            await TransakWidget.tapClose();
            await TransakWidget.expectClosed();
            await TransactionPayConfirmation.expectHeadlessOverlayDismissed();

            await TransactionPayConfirmation.expectBackControlNavigatesAway();
            await MoneyHomeView.expectMoneyHomeVisible();
          },
        );
      },
    );

    appiumTest(
      'failed order from the widget dismisses the headless overlay',
      async ({ driver: _driver, currentDeviceDetails }) => {
        appiumTest.setTimeout(6 * 60_000);
        // Staging marks every order from the `+failed` user as FAILED; that
        // user has its own stored token.
        const token = await requireSandboxToken('TRANSAK_SANDBOX_FAILED');

        await withFixtures(
          fixtureOptions(currentDeviceDetails),
          async ({ commandQueueServer }) => {
            await startHeadlessBuyUntilCheckout(token, commandQueueServer);

            await TransakWidget.payWithSandboxCard();
            await TransakWidget.waitForCloseOrTapClose();
            await TransactionPayConfirmation.expectHeadlessOverlayDismissed();

            await TransactionPayConfirmation.expectBackControlNavigatesAway();
            await MoneyHomeView.expectMoneyHomeVisible();
          },
        );
      },
    );
  },
);
