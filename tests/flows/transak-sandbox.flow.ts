import { KYC_PROCESSING_TEST_IDS } from '../../app/components/UI/Ramp/Views/NativeFlow/KycProcessing.testIds';
import {
  Assertions,
  Matchers,
  Utilities,
  createLogger,
  type AppiumElement,
} from '../framework';
import { waitForTransakOtp } from '../framework/transakSandboxInbox';
import type CommandQueueServer from '../framework/fixtures/CommandQueueServer';
import { E2ECommandTypes } from '../framework/types';
import { sleep } from '../framework/Utilities';
import type { TransakSandboxToken } from '../framework/transakSandboxToken';
import { TRANSAK_TOKEN_REJECTED_MARKER } from '../framework/transakSandboxStatus';
import KYCScreen, {
  type KycAddress,
  type KycBasicInfo,
} from '../page-objects/Ramps/KYCScreen';
import TransakWidget from '../page-objects/Ramps/TransakWidget';

const logger = createLogger({ name: 'TransakSandboxFlow' });

/** EU customer typed into Basic Info / Address when Staging asks for KYC. */
export const TRANSAK_SANDBOX_EU_PERSONA: KycBasicInfo & KycAddress = {
  firstName: 'Marie',
  lastName: 'Martin',
  // +33 comes from the France region on the phone field.
  mobileNumberLocal: '612345678',
  dateOfBirth: { day: 1, month: 1, year: 1990 },
  addressLine1: '10 Rue de Rivoli',
  city: 'Paris',
  postalCode: '75001',
};

/** Transak's published US sandbox customer. State comes from the region. */
export const TRANSAK_SANDBOX_US_PERSONA: KycBasicInfo & KycAddress = {
  firstName: 'Doe',
  lastName: 'Jane',
  mobileNumberLocal: '2125550142',
  dateOfBirth: { day: 1, month: 1, year: 1998 },
  addressLine1: '179 Richmond Oak',
  city: 'California',
  postalCode: '94016',
};

/** Transak's published EEA (Austria) sandbox customer, with a unique phone. */
export const TRANSAK_SANDBOX_AT_PERSONA: KycBasicInfo & KycAddress = {
  firstName: 'Karl',
  lastName: 'Renner',
  mobileNumberLocal: '6648764591',
  dateOfBirth: { day: 1, month: 1, year: 1990 },
  addressLine1: 'Otto-Wagner-Platz 5',
  city: 'Vienna',
  postalCode: '1090',
};

type PostOtpStep =
  | 'checkout'
  | 'basicInfo'
  | 'address'
  | 'additionalVerification'
  | 'kycProcessing'
  | 'signInRequired';

const POST_OTP_STEP_TIMEOUT_MS = 90_000;
const MAX_KYC_STEPS = 6;
// The app polls the command queue every 2s, then writes the keychain.
const TOKEN_SEED_SETTLE_MS = 6_000;

/**
 * Seeds a Transak access token through the E2E command queue (the app stores
 * it with `storeProviderToken`, as OTP sign-in does). Call after the wallet is
 * unlocked and before Confirm, so the native quote finds the token and skips
 * VerifyIdentity, EnterEmail and OTP. Needs `useCommandQueueServer: true`.
 *
 * @param commandQueueServer - The fixture's command queue server.
 * @param token - Token from `resolveTransakSandboxAccessToken`.
 */
export async function seedTransakSandboxAccessToken(
  commandQueueServer: CommandQueueServer,
  token: TransakSandboxToken,
): Promise<void> {
  commandQueueServer.addToQueue({
    type: E2ECommandTypes.seedTransakAccessToken,
    args: {
      accessToken: token.accessToken,
      ttl: token.ttl,
      created: token.created,
    },
  });
  logger.info('Queued Transak sandbox access token seed');
  await sleep(TOKEN_SEED_SETTLE_MS);
}

/**
 * Taps through VerifyIdentity (fresh installs have not accepted the Transak
 * policy), submits `recipient`, then types the OTP read from the sandbox inbox.
 *
 * @param recipient - Email to sign in with, e.g. the base inbox or its `+failed` alias.
 */
export async function signInToTransakSandbox(recipient: string): Promise<void> {
  await KYCScreen.tapVerifyIdentityContinueButton();
  const otpRequestedAt = new Date();
  await KYCScreen.enterEmail(recipient);
  await Assertions.expectElementToBeVisible(KYCScreen.otpScreen, {
    description: 'Transak OTP screen should be visible',
    timeout: 30_000,
  });
  const code = await waitForTransakOtp({ recipient, since: otpRequestedAt });
  await KYCScreen.enterOtpCode(code);
}

async function detectPostOtpStep(
  signedInWithToken: boolean,
): Promise<PostOtpStep> {
  // With a seeded token, a sign-in screen means the token was missing or the
  // app got a 401 and logged out (it then routes to EnterEmail).
  const signInCandidates: [PostOtpStep, () => Promise<AppiumElement>][] =
    signedInWithToken
      ? [
          [
            'signInRequired',
            async () => KYCScreen.verifyIdentityContinueButton,
          ],
          ['signInRequired', async () => KYCScreen.emailInput],
        ]
      : [];
  const candidates: [PostOtpStep, () => Promise<AppiumElement>][] = [
    ...signInCandidates,
    ['checkout', async () => TransakWidget.webview],
    ['basicInfo', async () => KYCScreen.firstNameInput],
    ['address', async () => KYCScreen.addressLine1Input],
    [
      'additionalVerification',
      async () => KYCScreen.additionalVerificationTitle,
    ],
    [
      'kycProcessing',
      async () =>
        Matchers.getElementByID(KYC_PROCESSING_TEST_IDS.ACTIVITY_INDICATOR),
    ],
  ];
  let found: PostOtpStep | undefined;
  await Utilities.waitUntil(
    async () => {
      for (const [step, getElement] of candidates) {
        if (await Utilities.isElementVisible(getElement(), 1_000)) {
          found = step;
          return true;
        }
      }
      return false;
    },
    { interval: 1_000, timeout: POST_OTP_STEP_TIMEOUT_MS },
  );
  if (!found) {
    throw new Error('No Transak step appeared after OTP');
  }
  return found;
}

/**
 * After OTP, Staging routes on the user's KYC status. An approved returning
 * user goes straight to the card widget. A new user gets Basic Info and
 * Address (staging approves those on submit). ID proof and a live selfie
 * cannot be automated on a simulator, so that step fails with setup guidance.
 *
 * @param persona - Customer details for the native KYC forms.
 * @param options - Flow options.
 * @param options.signedInWithToken - True when the token was seeded instead of OTP.
 */
export async function completeTransakKycUntilCheckout(
  persona: KycBasicInfo & KycAddress = TRANSAK_SANDBOX_EU_PERSONA,
  { signedInWithToken = false }: { signedInWithToken?: boolean } = {},
): Promise<void> {
  for (let i = 0; i < MAX_KYC_STEPS; i++) {
    const step = await detectPostOtpStep(signedInWithToken);
    logger.info(`Transak sandbox step after sign-in: ${step}`);
    switch (step) {
      case 'checkout':
        return;
      case 'signInRequired':
        throw new Error(
          `${TRANSAK_TOKEN_REJECTED_MARKER}: the app asked for Transak sign-in after the token was seeded. ` +
            'The token is expired or invalid; mint a new one with scripts/transak-sandbox-token.ts.',
        );
      case 'basicInfo':
        await KYCScreen.fillBasicInfo(persona);
        break;
      case 'address':
        await KYCScreen.fillAddress(persona);
        break;
      case 'kycProcessing':
        await Utilities.waitForElementToDisappear(
          Matchers.getElementByID(KYC_PROCESSING_TEST_IDS.ACTIVITY_INDICATOR),
          POST_OTP_STEP_TIMEOUT_MS,
        );
        break;
      case 'additionalVerification':
        throw new Error(
          'Transak Staging asked for ID proof and a live selfie for this sandbox user. ' +
            'Finish KYC once on a real device for TRANSAK_SANDBOX_EMAIL (and its +failed alias), then re-run.',
        );
    }
  }
  throw new Error(
    `Transak checkout did not appear after ${MAX_KYC_STEPS} steps`,
  );
}
