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
  getTransakSandboxInboxConfig,
  hasTransakSandboxInboxConfig,
  withEmailAlias,
} from '../../../framework/transakSandboxInbox.js';
import {
  fetchTransakStagingApiKey,
  hasTransakSandboxAccessToken,
  resolveTransakSandboxAccessToken,
  type TransakSandboxTokenPrefix,
} from '../../../framework/transakSandboxToken.js';
import type CommandQueueServer from '../../../framework/fixtures/CommandQueueServer.js';
import { SmokeHeadlessBuySandbox } from '../../../tags.js';
import { loginToAppPlaywright } from '../../../flows/wallet.flow.js';
import {
  completeTransakKycUntilCheckout,
  seedTransakSandboxAccessToken,
  signInToTransakSandbox,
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
 * USD) or `eu` (Austria, EUR, the default). Each uses its own plus-address so
 * the two Transak users stay separate in one inbox.
 */
const SANDBOX_TARGETS = {
  us: {
    region: RampsRegions[RampsRegionsEnum.UNITED_STATES],
    persona: TRANSAK_SANDBOX_US_PERSONA,
    emailAlias: 'us-sandbox',
  },
  eu: {
    region: RampsRegions[RampsRegionsEnum.AUSTRIA],
    persona: TRANSAK_SANDBOX_AT_PERSONA,
    emailAlias: 'eu-sandbox',
  },
} as const;

const SANDBOX_TARGET =
  process.env.HEADLESS_BUY_SANDBOX_REGION === 'us'
    ? SANDBOX_TARGETS.us
    : SANDBOX_TARGETS.eu;

const sandboxEmail = (): string =>
  withEmailAlias(
    getTransakSandboxInboxConfig().email,
    SANDBOX_TARGET.emailAlias,
  );

const DEPOSIT_AMOUNT = '50';
// Staging marks every order from a `+failed` email as FAILED.
const FAILED_ORDER_ALIAS = 'failed';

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
 * How a case signs in to Transak. With `TRANSAK_SANDBOX_ACCESS_TOKEN` (or
 * `_FILE`) set, the token is seeded and the email and OTP screens are skipped.
 * Otherwise the OTP path reads the code from the sandbox inbox.
 */
type SandboxSignIn =
  | {
      kind: 'token';
      token: NonNullable<
        Awaited<ReturnType<typeof resolveTransakSandboxAccessToken>>
      >;
    }
  | { kind: 'otp'; email: string };

const isOtpInboxConfigured = (): boolean =>
  Boolean(process.env.TRANSAK_SANDBOX_OTP_FILE) ||
  hasTransakSandboxInboxConfig();

/**
 * @param prefix - Token variables to read.
 * @param otpEmail - Email for the OTP path, computed only when needed.
 * @returns The sign-in mode, or undefined when the case cannot sign in.
 */
async function resolveSandboxSignIn(
  prefix: TransakSandboxTokenPrefix,
  otpEmail: () => string,
): Promise<SandboxSignIn | undefined> {
  const token = await resolveTransakSandboxAccessToken(process.env, prefix);
  if (token) {
    return { kind: 'token', token };
  }
  // A token run (pod) has no OTP inbox; skip a case whose user has no token.
  if (hasTransakSandboxAccessToken() && !isOtpInboxConfigured()) {
    return undefined;
  }
  return { kind: 'otp', email: otpEmail() };
}

/**
 * Login, Money tab, Add, fiat card, amount, Confirm: opens HEADLESS_ENTRY,
 * then signs in to Transak and walks KYC until the card checkout shows.
 *
 * @param signIn - Token or OTP sign-in.
 * @param commandQueueServer - Fixture command queue, used to seed the token.
 */
async function startHeadlessBuyUntilCheckout(
  signIn: SandboxSignIn,
  commandQueueServer: CommandQueueServer | undefined,
): Promise<void> {
  await loginToAppPlaywright({ scenarioType: 'e2e' });
  if (signIn.kind === 'token') {
    if (!commandQueueServer) {
      throw new Error('Token sign-in needs useCommandQueueServer: true');
    }
    // Seed before Confirm: the native quote checks the token vault on Confirm.
    await seedTransakSandboxAccessToken(commandQueueServer, signIn.token);
  }
  await TabBarComponent.tapMoney();
  await MoneyHomeView.expectMoneyHomeVisible();
  await MoneyHomeView.tapAdd();
  await MoneyAddMoneySheet.expectVisible();
  await MoneyAddMoneySheet.tapFiatCard();

  await TransactionPayConfirmation.expectKeypadDigitsLoaded();
  await TransactionPayConfirmation.enterAmountAndContinue(DEPOSIT_AMOUNT);
  await TransactionPayConfirmation.selectDebitCardPayment();
  await FooterActions.tapConfirmToStartHeadlessBuy();

  if (signIn.kind === 'otp') {
    await signInToTransakSandbox(signIn.email);
  }
  await completeTransakKycUntilCheckout(SANDBOX_TARGET.persona, {
    signedInWithToken: signIn.kind === 'token',
  });
}

const fixtureOptions = (
  currentDeviceDetails: CurrentDeviceDetails,
  signIn: SandboxSignIn,
) => ({
  fixture: sandboxFixture(),
  currentDeviceDetails,
  restartDevice: true,
  disableLocalNodes: true,
  liveHosts: TRANSAK_STAGING_LIVE_HOSTS,
  testSpecificMock: sandboxMocks,
  useCommandQueueServer: signIn.kind === 'token',
});

appiumTest.describe(
  SmokeHeadlessBuySandbox('Headless Buy from MM Pay against Transak Staging'),
  () => {
    // Three live cases; each can need sign-in (token or OTP), KYC forms, and 3DS.
    appiumTest.describe.configure({ timeout: 18 * 60_000 });

    appiumTest(
      'completed card order dismisses the headless overlay',
      async ({ driver: _driver, currentDeviceDetails }) => {
        appiumTest.setTimeout(6 * 60_000);
        const signIn = await resolveSandboxSignIn(
          'TRANSAK_SANDBOX',
          sandboxEmail,
        );
        appiumTest.skip(!signIn, 'No Transak sign-in configured');
        if (!signIn) return;

        await withFixtures(
          fixtureOptions(currentDeviceDetails, signIn),
          async ({ commandQueueServer }) => {
            await startHeadlessBuyUntilCheckout(signIn, commandQueueServer);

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
        const signIn = await resolveSandboxSignIn(
          'TRANSAK_SANDBOX',
          sandboxEmail,
        );
        appiumTest.skip(!signIn, 'No Transak sign-in configured');
        if (!signIn) return;

        await withFixtures(
          fixtureOptions(currentDeviceDetails, signIn),
          async ({ commandQueueServer }) => {
            await startHeadlessBuyUntilCheckout(signIn, commandQueueServer);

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
        // The `+failed` alias is a separate Transak user with its own token.
        const signIn = await resolveSandboxSignIn(
          'TRANSAK_SANDBOX_FAILED',
          () =>
            withEmailAlias(
              getTransakSandboxInboxConfig().email,
              FAILED_ORDER_ALIAS,
            ),
        );
        appiumTest.skip(
          !signIn,
          'Set TRANSAK_SANDBOX_FAILED_ACCESS_TOKEN for the +failed user',
        );
        if (!signIn) return;

        await withFixtures(
          fixtureOptions(currentDeviceDetails, signIn),
          async ({ commandQueueServer }) => {
            await startHeadlessBuyUntilCheckout(signIn, commandQueueServer);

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
