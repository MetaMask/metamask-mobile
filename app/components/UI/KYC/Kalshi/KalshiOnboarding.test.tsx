import React from 'react';
import { Alert, Linking } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import {
  KycApiError,
  type KycStep,
  type KycStepStatus,
} from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import { updateBgState } from '../../../../core/redux/slices/engine';
import { MfaFlowError } from '../../../../util/identity/mfa/engine/errors';
import { MfaFlowSelectorsIDs } from '../../../Views/Mfa/Mfa.testIds';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { trackKycEvent } from '../utils/trackKycEvent';
import KalshiOnboarding, { KalshiOnboardingTestIds } from './KalshiOnboarding';
import { KalshiEmailEntrySelectorsIDs } from './KalshiEmailEntry';
import { KalshiStepLayoutSelectorsIDs } from './KalshiStepLayout';
import {
  clearKalshiEmailCodeSent,
  getKalshiEmailCodeSentAt,
  markKalshiEmailCodeSent,
} from './kalshiEmailCodeSent';
import {
  KycPartnerTermsSelectorsIDs,
  KycVerifyIdentitySelectorsIDs,
} from '../Views/SumSub/VerifyIdentity.testIds';

const mockGoBack = jest.fn();
const mockVerifyOrEnroll = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
}));

jest.mock('../../../../util/identity/mfa', () => ({
  useMfa: () => ({ verifyOrEnroll: mockVerifyOrEnroll }),
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

/**
 * How long "Resend code" is held back after a send. A past time by default, so
 * tests that resend right after a send are not blocked; the cooldown tests set
 * the real length.
 */
const NO_COOLDOWN_MS = -60_000;
let mockResendCooldownMs = NO_COOLDOWN_MS;

jest.mock('./KalshiEmailCode', () => ({
  __esModule: true,
  ...jest.requireActual('./KalshiEmailCode'),
  // The name has to match the real export.
  // eslint-disable-next-line @typescript-eslint/naming-convention
  get KALSHI_RESEND_COOLDOWN_MS() {
    return mockResendCooldownMs;
  },
}));

jest.mock('../utils/toSumSubLocale', () => ({
  toSumSubLocale: () => 'en',
}));

jest.mock('../utils/trackKycEvent', () => ({
  trackKycEvent: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => {
  const engine = {
    controllerMessenger: { call: jest.fn() },
    context: {
      VendorOnboardingController: {
        refreshStep: jest.fn(),
        recordMfaCompleted: jest.fn(),
        submitTerms: jest.fn(),
        startSession: jest.fn(),
        getPartnerEmail: jest.fn(),
        fetchSessionDisclaimers: jest.fn(),
        launchProviderFlow: jest.fn(),
        sendPhoneOtp: jest.fn(),
        verifyPhoneOtp: jest.fn(),
        verifyEmailOtp: jest.fn(),
        sendEmailOtp: jest.fn(),
      },
      KycService: {
        getGeoCountry: jest.fn(),
        fetchVendorDisclaimers: jest.fn(),
      },
      KycController: {
        state: { geoCountry: 'USA' },
        fetchSessionDisclaimers: jest.fn(),
      },
    },
  };
  return { __esModule: true, default: engine };
});

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;
const service = Engine.context.KycService as unknown as Record<
  string,
  jest.Mock
>;
const kycController = Engine.context.KycController as unknown as {
  state: { geoCountry?: string };
  fetchSessionDisclaimers: jest.Mock;
};

const KALSHI_TERMS = [
  { id: 'tos-v1', url: 'https://kalshi.example/tos', display_name: 'Terms' },
  {
    id: 'privacy-v1',
    url: 'https://kalshi.example/p',
    display_name: 'Privacy',
  },
];

const render = (
  step?: KycStep,
  status: KycStepStatus = 'none',
  mfaCompleted = false,
) =>
  renderWithProvider(<KalshiOnboarding />, {
    state: {
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors: step
              ? {
                  kalshi: {
                    step,
                    status,
                    mfaCompleted,
                  },
                }
              : {},
          },
        },
      },
    },
  });

const primary = (screen: ReturnType<typeof render>) =>
  screen.getByTestId(KalshiOnboardingTestIds.PRIMARY);

/**
 * Accepts the shared MetaMask consent page. The document pages come after it.
 *
 * @param screen - The rendered Kalshi flow, on the terms step.
 */
async function agreeToMetaMaskTerms(screen: ReturnType<typeof render>) {
  expect(await screen.findByText('Verify your identity')).toBeOnTheScreen();
  const button = await screen.findByTestId(
    KycVerifyIdentitySelectorsIDs.CONTINUE_BUTTON,
  );
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.press(button);
}

/**
 * Accepts the shared partner-terms page. The Kalshi page comes after it.
 *
 * @param screen - The rendered Kalshi flow, on the partner-terms page.
 */
async function agreeToPartnerTerms(screen: ReturnType<typeof render>) {
  expect(
    await screen.findByText('Our verification partners'),
  ).toBeOnTheScreen();
  fireEvent(
    screen.getByTestId(KycPartnerTermsSelectorsIDs.BIOMETRIC_CONSENT_CHECKBOX),
    'change',
    true,
  );
  fireEvent.press(screen.getByTestId(KycPartnerTermsSelectorsIDs.AGREE_BUTTON));
}

const typeInto = (screen: ReturnType<typeof render>, value: string) =>
  fireEvent.changeText(
    screen.getByTestId(KalshiOnboardingTestIds.INPUT),
    value,
  );

/**
 * Confirms with MetaMask on `mfa`.
 *
 * @returns The rendered screen, still on the confirm step.
 */
async function confirmWithMetaMask() {
  const screen = render('mfa');
  fireEvent.press(primary(screen));
  await waitFor(() => expect(flow.recordMfaCompleted).toHaveBeenCalled());
  return screen;
}

const PARTNER_EMAIL = 'ann@example.com';
const CODE_SCREEN_TITLE = "Enter Kalshi's verification code";
const ENTRY_SCREEN_TITLE = 'Already have a Kalshi account?';
const CODE_NOT_SENT_TITLE = "Couldn't send your code";

const typeCode = (screen: ReturnType<typeof render>, code: string) =>
  fireEvent.changeText(
    screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    code,
  );

/** Stores the step, as the controller does after an action. */
function moveToStep(screen: ReturnType<typeof render>, step: KycStep) {
  const engine = Engine as unknown as { state?: unknown };
  engine.state = {
    VendorOnboardingController: {
      vendors: { kalshi: { step, status: 'none', mfaCompleted: true } },
    },
  };
  act(() => {
    screen.store.dispatch(updateBgState({ key: 'VendorOnboardingController' }));
  });
}

/** Confirms with MetaMask, then opens the email step, which sends the first code. */
async function reachEmailCodeAfterConfirm() {
  // The MFA result carries no email: it comes from MetaMask Auth.
  mockVerifyOrEnroll.mockResolvedValue({ token: { accessToken: 'aal2' } });
  flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
  const screen = await confirmWithMetaMask();
  moveToStep(screen, 'kalshi_email_link');
  await screen.findByText(/We sent it to a•••@example\.com/u);
  return screen;
}

/** What `startSession` throws when no session exists and no MFA token is given. */
const aal2TokenRequired = () =>
  new Error(
    'VendorOnboardingController.startSession: aal2Token is required to create a KYC session.',
  );

/** Opens the email step without MetaMask's token, on the session kyc-api has. */
async function reachEmailCodeWithoutToken() {
  flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
  const screen = render('kalshi_email_link');
  await screen.findByText(/We sent it to a•••@example\.com/u);
  return screen;
}

/**
 * Opens the email step with no session and no token, so nothing is sent
 * until the user asks, and MetaMask's prompt is cancelled when they do.
 */
async function reachEmailCodeWithoutSending() {
  flow.startSession.mockRejectedValue(aal2TokenRequired());
  mockVerifyOrEnroll.mockRejectedValue(new MfaFlowError('flow_cancelled'));
  flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
  const screen = render('kalshi_email_link');
  await waitFor(() => expect(flow.startSession).toHaveBeenCalled());
  await screen.findByText(CODE_SCREEN_TITLE);
  return screen;
}

async function openEmailEntry(screen: ReturnType<typeof render>) {
  fireEvent.press(
    screen.getByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
  );
  await screen.findByText(ENTRY_SCREEN_TITLE);
}

function sendToEmail(screen: ReturnType<typeof render>, email: string) {
  fireEvent.changeText(
    screen.getByTestId(KalshiEmailEntrySelectorsIDs.INPUT),
    email,
  );
  fireEvent.press(screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON));
}

describe('KalshiOnboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResendCooldownMs = NO_COOLDOWN_MS;
    // The "code sent" flag lives in memory, so each test starts without it.
    clearKalshiEmailCodeSent();
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.mocked(Engine.controllerMessenger.call).mockResolvedValue(undefined);
    flow.refreshStep.mockResolvedValue('terms');
    flow.getPartnerEmail.mockResolvedValue(undefined);
    for (const name of [
      'recordMfaCompleted',
      'submitTerms',
      'startSession',
      'sendPhoneOtp',
      'verifyPhoneOtp',
      'verifyEmailOtp',
      'sendEmailOtp',
    ]) {
      flow[name].mockResolvedValue('sumsub');
    }
    flow.launchProviderFlow.mockResolvedValue('submitted');
    kycController.state = { geoCountry: 'USA' };
    service.getGeoCountry.mockResolvedValue('USA');
    service.fetchVendorDisclaimers.mockResolvedValue(KALSHI_TERMS);
    kycController.fetchSessionDisclaimers.mockResolvedValue({
      idOS: [
        {
          key: 'idos',
          version: '1',
          title: 'idOS Terms of Use',
          url: 'https://idos.example/t',
        },
      ],
      kycProvider: [
        {
          key: 'sumsub',
          version: '2',
          title: 'SumSub Terms of Use',
          url: 'https://sumsub.example/t',
        },
      ],
    });
    mockVerifyOrEnroll.mockResolvedValue({
      token: { accessToken: 'aal2' },
      credentials: [],
    });
  });

  it('asks kyc-api for the step when it opens, and shows nothing to do yet', async () => {
    flow.refreshStep.mockResolvedValue('terms');
    const screen = render();

    await waitFor(() =>
      expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
  });

  it('keeps going when kyc-api cannot be reached', async () => {
    flow.refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render('mfa');

    await waitFor(() => expect(flow.refreshStep).toHaveBeenCalled());
    expect(
      screen.getByText(
        'MetaMask confirms it’s you. Then you choose the email for Kalshi.',
      ),
    ).toBeOnTheScreen();
  });

  describe('terms', () => {
    const acceptAllPages = async (screen: ReturnType<typeof render>) => {
      await agreeToMetaMaskTerms(screen);
      await agreeToPartnerTerms(screen);
      await screen.findByText('Kalshi terms');
      fireEvent.press(primary(screen));
    };

    it('does not show the confirm page again while terms are still loading', async () => {
      let resolveMfa: (step: string) => void = () => undefined;
      flow.recordMfaCompleted.mockReturnValue(
        new Promise((resolve) => {
          resolveMfa = resolve;
        }),
      );
      const screen = render('mfa');

      fireEvent.press(primary(screen));
      expect(
        await screen.findByTestId(KalshiOnboardingTestIds.LOADER),
      ).toBeOnTheScreen();

      await act(async () => {
        resolveMfa('terms');
      });

      expect(
        screen.getByTestId(KalshiOnboardingTestIds.LOADER),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Confirm with MetaMask')).toBeNull();
    });

    it('shows the MetaMask consent page while the later terms are still loading', async () => {
      let resolveTerms: (value: unknown) => void = () => undefined;
      service.fetchVendorDisclaimers.mockReturnValue(
        new Promise((resolve) => {
          resolveTerms = resolve;
        }),
      );
      const screen = render('terms');

      expect(await screen.findByText('Verify your identity')).toBeOnTheScreen();
      expect(
        screen.getByText(/transferring my information to idOS and Kalshi/u),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(KalshiOnboardingTestIds.LOADER)).toBeNull();
      expect(screen.queryByText('Kalshi terms')).toBeNull();

      await agreeToMetaMaskTerms(screen);
      expect(
        await screen.findByText('Our verification partners'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Step 2 of 3')).toBeOnTheScreen();

      await agreeToPartnerTerms(screen);

      expect(
        await screen.findByTestId(KalshiOnboardingTestIds.LOADER),
      ).toBeOnTheScreen();

      await act(async () => {
        resolveTerms(KALSHI_TERMS);
      });

      expect(await screen.findByText('Kalshi terms')).toBeOnTheScreen();
      expect(screen.getByText('Step 3 of 3')).toBeOnTheScreen();
      expect(screen.queryByTestId(KalshiOnboardingTestIds.LOADER)).toBeNull();
    });

    it('shows MetaMask, partner, and Kalshi terms as three pages', async () => {
      const screen = render('terms');

      expect(await screen.findByText('Step 1 of 3')).toBeOnTheScreen();
      await agreeToMetaMaskTerms(screen);
      expect(await screen.findByText('Step 2 of 3')).toBeOnTheScreen();
      await agreeToPartnerTerms(screen);
      expect(await screen.findByText('Kalshi terms')).toBeOnTheScreen();
      expect(screen.getByText('Step 3 of 3')).toBeOnTheScreen();
      expect(service.fetchVendorDisclaimers).toHaveBeenCalledWith({
        vendor: 'kalshi',
        country: 'USA',
      });
    });

    it('loads the Kalshi terms for the country stored on the KYC controller', async () => {
      kycController.state = { geoCountry: 'CAN' };
      service.getGeoCountry.mockResolvedValue('USA');

      const screen = render('terms');
      await agreeToMetaMaskTerms(screen);
      await agreeToPartnerTerms(screen);

      expect(await screen.findByText('Kalshi terms')).toBeOnTheScreen();
      expect(service.fetchVendorDisclaimers).toHaveBeenCalledWith({
        vendor: 'kalshi',
        country: 'CAN',
      });
      expect(kycController.fetchSessionDisclaimers).toHaveBeenCalledWith({
        country: 'CAN',
      });
    });

    it('falls back to the detected country when none is stored', async () => {
      kycController.state = {};
      service.getGeoCountry.mockResolvedValue('FRA');

      const screen = render('terms');
      await agreeToMetaMaskTerms(screen);
      await agreeToPartnerTerms(screen);

      expect(await screen.findByText('Kalshi terms')).toBeOnTheScreen();
      expect(service.fetchVendorDisclaimers).toHaveBeenCalledWith({
        vendor: 'kalshi',
        country: 'FRA',
      });
    });

    it('links to the Kalshi documents on the last page', async () => {
      const screen = render('terms');
      await agreeToMetaMaskTerms(screen);
      await agreeToPartnerTerms(screen);
      await screen.findByText('Kalshi terms');

      fireEvent.press(screen.getByText('Terms'));
      expect(Linking.openURL).toHaveBeenCalledWith(
        'https://kalshi.example/tos',
      );
    });

    it('keeps the VBA identity-terms event off the Kalshi consent pages', async () => {
      const screen = render('terms');
      await acceptAllPages(screen);

      await waitFor(() => expect(flow.submitTerms).toHaveBeenCalledTimes(1));
      expect(trackKycEvent).not.toHaveBeenCalled();
    });

    it('goes back a page without sending anything', async () => {
      const screen = render('terms');
      await agreeToMetaMaskTerms(screen);
      await screen.findByText('Our verification partners');

      fireEvent.press(
        screen.getByTestId(KycPartnerTermsSelectorsIDs.BACK_BUTTON),
      );

      expect(await screen.findByText('Verify your identity')).toBeOnTheScreen();
      await agreeToMetaMaskTerms(screen);
      await agreeToPartnerTerms(screen);
      await screen.findByText('Kalshi terms');

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.SECONDARY));

      expect(
        await screen.findByText('Our verification partners'),
      ).toBeOnTheScreen();
      expect(flow.submitTerms).not.toHaveBeenCalled();
    });

    it('leaves the flow from the MetaMask page with the header back button', async () => {
      const screen = render('terms');
      await screen.findByText('Verify your identity');

      fireEvent.press(
        screen.getByTestId(KycVerifyIdentitySelectorsIDs.BACK_BUTTON),
      );

      expect(mockGoBack).toHaveBeenCalled();
      expect(flow.submitTerms).not.toHaveBeenCalled();
    });

    it('sends every acceptance in one call after the last page', async () => {
      const screen = render('terms');

      await acceptAllPages(screen);

      await waitFor(() => expect(flow.submitTerms).toHaveBeenCalledTimes(1));
      expect(flow.submitTerms.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "credentialReusabilityConsentGiven": false,
          "disclaimerIds": [
            "tos-v1",
            "privacy-v1",
          ],
          "idOS": [
            {
              "key": "idos",
              "version": "1",
            },
          ],
          "kycProvider": [
            {
              "key": "sumsub",
              "version": "2",
            },
          ],
          "vendor": "kalshi",
        }
      `);
    });
  });

  describe('confirm with MetaMask', () => {
    it('says MFA is done and retries the step without asking again', async () => {
      flow.recordMfaCompleted.mockResolvedValue('mfa');
      flow.startSession.mockResolvedValue('mfa');
      const screen = render('mfa', 'none', true);

      expect(
        screen.getByText('MetaMask confirmed you. Continue to the terms.'),
      ).toBeOnTheScreen();
      fireEvent.press(primary(screen));

      expect(
        await screen.findByText(/setup didn’t move on/u),
      ).toBeOnTheScreen();
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(flow.recordMfaCompleted).toHaveBeenCalledTimes(1);
      expect(flow.startSession).toHaveBeenCalledTimes(1);
    });

    it('does not ask MetaMask again after a confirm that stayed on MFA', async () => {
      flow.recordMfaCompleted.mockResolvedValue('mfa');
      flow.startSession.mockResolvedValue('mfa');
      const screen = render('mfa');

      fireEvent.press(primary(screen));
      expect(
        await screen.findByText(/setup didn’t move on/u),
      ).toBeOnTheScreen();

      fireEvent.press(primary(screen));

      await waitFor(() =>
        expect(flow.recordMfaCompleted).toHaveBeenCalledTimes(2),
      );
      expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
    });

    it('records that MFA is done without opening a session', async () => {
      const screen = await confirmWithMetaMask();

      expect(flow.recordMfaCompleted).toHaveBeenCalledWith({
        vendor: 'kalshi',
      });
      expect(flow.startSession).not.toHaveBeenCalled();
      expect(screen.queryByText(CODE_SCREEN_TITLE)).toBeNull();
    });

    it('resumes the open session when kyc-api still asks for MFA', async () => {
      flow.recordMfaCompleted.mockResolvedValue('mfa');
      flow.startSession.mockResolvedValue('kalshi_phone_link');
      const screen = render('mfa', 'none', true);

      fireEvent.press(primary(screen));

      await waitFor(() =>
        expect(flow.startSession).toHaveBeenCalledWith({ vendor: 'kalshi' }),
      );
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
    });

    it('stops holding the confirm screen once the controller step reaches terms', async () => {
      const screen = render('mfa');
      flow.recordMfaCompleted.mockImplementationOnce(async () => {
        const engine = Engine as unknown as { state?: unknown };
        engine.state = {
          VendorOnboardingController: {
            vendors: {
              kalshi: { step: 'terms', status: 'none', mfaCompleted: true },
            },
          },
        };
        act(() => {
          screen.store.dispatch(
            updateBgState({ key: 'VendorOnboardingController' }),
          );
        });
        return 'terms';
      });

      fireEvent.press(primary(screen));

      expect(await screen.findByText('Verify your identity')).toBeOnTheScreen();
      expect(screen.queryByTestId(KalshiOnboardingTestIds.LOADER)).toBeNull();
    });

    it('shows the error and the confirm button again when recording MFA fails', async () => {
      flow.recordMfaCompleted.mockRejectedValueOnce(
        new Error('kyc-api is unavailable'),
      );
      const screen = render('mfa');

      fireEvent.press(primary(screen));

      expect(
        await screen.findByText('kyc-api is unavailable'),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(KalshiOnboardingTestIds.LOADER)).toBeNull();
      expect(primary(screen)).toBeOnTheScreen();
    });

    it('says so when MetaMask returns no token', async () => {
      mockVerifyOrEnroll.mockResolvedValue({});
      const screen = render('mfa');

      fireEvent.press(primary(screen));

      expect(
        await screen.findByText(/MetaMask couldn’t confirm your email/u),
      ).toBeOnTheScreen();
      expect(flow.startSession).not.toHaveBeenCalled();
    });

    it('stays quiet when the user cancels MFA', async () => {
      mockVerifyOrEnroll.mockRejectedValue(new MfaFlowError('flow_cancelled'));
      const screen = render('mfa');

      fireEvent.press(primary(screen));

      await waitFor(() => expect(mockVerifyOrEnroll).toHaveBeenCalled());
      expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
      expect(flow.startSession).not.toHaveBeenCalled();
    });
  });

  describe('email code', () => {
    it('sends the first code to the MetaMask email on its own, once', async () => {
      const screen = await reachEmailCodeAfterConfirm();

      expect(flow.startSession).toHaveBeenCalledTimes(1);
      expect(flow.startSession).toHaveBeenCalledWith({
        vendor: 'kalshi',
        aal2Token: 'aal2',
        email: PARTNER_EMAIL,
      });
      expect(flow.sendEmailOtp).not.toHaveBeenCalled();
      expect(screen.getByText(CODE_SCREEN_TITLE)).toBeOnTheScreen();
      expect(
        screen.getByTestId(KalshiStepLayoutSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('sends the code on the existing session without asking MetaMask again', async () => {
      const screen = await reachEmailCodeWithoutToken();

      expect(flow.getPartnerEmail).toHaveBeenCalledWith({ vendor: 'kalshi' });
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(flow.startSession).toHaveBeenCalledTimes(1);
      expect(flow.startSession).toHaveBeenCalledWith({
        vendor: 'kalshi',
        email: PARTNER_EMAIL,
      });
      expect(screen.getByText('Resend code')).toBeOnTheScreen();
      expect(screen.queryByText('Send code')).toBeNull();
    });

    it('never opens the MetaMask prompt on landing, and asks from Resend code when no session exists', async () => {
      flow.startSession
        .mockRejectedValueOnce(aal2TokenRequired())
        .mockRejectedValueOnce(aal2TokenRequired());
      flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
      const screen = render('kalshi_email_link');
      await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));
      await screen.findByText(CODE_SCREEN_TITLE);

      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(Alert.alert).not.toHaveBeenCalled();

      fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

      await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(3));
      expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
      expect(flow.startSession).toHaveBeenLastCalledWith({
        vendor: 'kalshi',
        aal2Token: 'aal2',
        email: PARTNER_EMAIL,
      });
      expect(screen.queryByText('We sent you a new code.')).toBeNull();
    });

    it('shows the code screen only once MetaMask has given the email it goes to', async () => {
      let resolveEmail: (email: string) => void = () => undefined;
      flow.getPartnerEmail.mockReturnValue(
        new Promise<string>((resolve) => {
          resolveEmail = resolve;
        }),
      );
      const screen = render('kalshi_email_link');
      await waitFor(() => expect(flow.getPartnerEmail).toHaveBeenCalled());

      expect(
        screen.getByTestId(KalshiOnboardingTestIds.LOADER),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/your email/u)).toBeNull();
      expect(screen.queryByTestId(MfaFlowSelectorsIDs.CODE_INPUT)).toBeNull();

      await act(async () => resolveEmail(PARTNER_EMAIL));

      expect(
        await screen.findByText(/We sent it to a•••@example\.com/u),
      ).toBeOnTheScreen();
      await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('never names "your email" in place of the address', async () => {
      flow.getPartnerEmail.mockResolvedValue(undefined);
      const screen = render('kalshi_email_link');

      await screen.findByText(
        "MetaMask couldn't read the email this code goes to. Try again.",
      );
      expect(screen.queryByText(/to your email/u)).toBeNull();
      expect(screen.queryByTestId(MfaFlowSelectorsIDs.CODE_INPUT)).toBeNull();
      expect(flow.startSession).not.toHaveBeenCalled();
    });

    it('grants identity-sharing consent for Kalshi before reading the MetaMask email', async () => {
      const screen = await reachEmailCodeWithoutToken();

      expect(screen.getByText(CODE_SCREEN_TITLE)).toBeOnTheScreen();
      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AuthenticatedUserStorageService:putIdentitySharingConsent',
        { audience: 'kalshi', granted: true },
      );
      expect(flow.getPartnerEmail).toHaveBeenCalledWith({ vendor: 'kalshi' });
      expect(
        jest.mocked(Engine.controllerMessenger.call).mock
          .invocationCallOrder[0],
      ).toBeLessThan(flow.getPartnerEmail.mock.invocationCallOrder[0]);
    });

    describe('the first code', () => {
      it('is remembered as sent, with the time, once it goes out', async () => {
        expect(getKalshiEmailCodeSentAt()).toBeUndefined();
        const before = Date.now();

        await reachEmailCodeWithoutToken();

        expect(getKalshiEmailCodeSentAt()).toBeGreaterThanOrEqual(before);
      });

      it('is not remembered when it failed to send, so the next visit sends it', async () => {
        flow.startSession.mockRejectedValue(new Error('Kalshi is down'));
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
        render('kalshi_email_link');
        await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));

        expect(getKalshiEmailCodeSentAt()).toBeUndefined();
      });

      it('is not sent again when the screen is opened again, and Resend code still works', async () => {
        const first = await reachEmailCodeWithoutToken();
        await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));
        first.unmount();

        const screen = render('kalshi_email_link');

        expect(
          await screen.findByText(/We sent it to a•••@example\.com/u),
        ).toBeOnTheScreen();
        expect(flow.startSession).toHaveBeenCalledTimes(1);
        expect(flow.sendEmailOtp).not.toHaveBeenCalled();

        fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

        await waitFor(() =>
          expect(flow.sendEmailOtp).toHaveBeenCalledWith({
            vendor: 'kalshi',
            email: PARTNER_EMAIL,
          }),
        );
        expect(flow.startSession).toHaveBeenCalledTimes(1);
      });

      it('is not sent when a code was already sent from this app run', async () => {
        markKalshiEmailCodeSent();
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);

        const screen = render('kalshi_email_link');

        expect(
          await screen.findByText(/We sent it to a•••@example\.com/u),
        ).toBeOnTheScreen();
        expect(flow.startSession).not.toHaveBeenCalled();
        expect(flow.sendEmailOtp).not.toHaveBeenCalled();
      });

      it('is sent again once the app was killed, which forgets the flag', async () => {
        markKalshiEmailCodeSent();
        // A killed app starts with nothing in memory.
        clearKalshiEmailCodeSent();

        await reachEmailCodeWithoutToken();

        await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));
      });

      it('keeps the flag while the user is on the email steps', async () => {
        markKalshiEmailCodeSent();
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
        const screen = render('kalshi_email_link');
        await screen.findByText(/We sent it to a•••@example\.com/u);
        await openEmailEntry(screen);

        expect(getKalshiEmailCodeSentAt()).toBeDefined();
      });

      it('forgets the flag once the flow is past the email step', async () => {
        markKalshiEmailCodeSent();

        render('kalshi_phone_link');

        await waitFor(() => expect(getKalshiEmailCodeSentAt()).toBeUndefined());
      });

      it('forgets the flag when the flow starts again', async () => {
        markKalshiEmailCodeSent();

        render('mfa');

        await waitFor(() => expect(getKalshiEmailCodeSentAt()).toBeUndefined());
      });
    });

    describe('resend cooldown', () => {
      const RESEND_IN = /Resend code in \d+s/u;

      it('starts after the first code the screen sends on its own', async () => {
        mockResendCooldownMs = 30_000;

        const screen = await reachEmailCodeWithoutToken();

        expect(await screen.findByText(RESEND_IN)).toBeOnTheScreen();
        expect(
          screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
        ).toBeDisabled();
        fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));
        expect(flow.sendEmailOtp).not.toHaveBeenCalled();
      });

      it('starts again after a resend, so it cannot be tapped over and over', async () => {
        const screen = await reachEmailCodeWithoutToken();
        expect(screen.getByText('Resend code')).toBeOnTheScreen();
        mockResendCooldownMs = 30_000;

        fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));
        await waitFor(() => expect(flow.sendEmailOtp).toHaveBeenCalledTimes(1));
        expect(await screen.findByText(RESEND_IN)).toBeOnTheScreen();
        expect(
          screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
        ).toBeDisabled();

        fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

        expect(flow.sendEmailOtp).toHaveBeenCalledTimes(1);
      });

      it('starts after a code sent to another email, and keeps going when the screen changes address', async () => {
        const screen = await reachEmailCodeAfterConfirm();
        mockResendCooldownMs = 30_000;
        await openEmailEntry(screen);

        sendToEmail(screen, 'other@b.co');

        expect(
          await screen.findByText(/We sent it to o•••@b\.co/u),
        ).toBeOnTheScreen();
        expect(screen.getByText(RESEND_IN)).toBeOnTheScreen();
      });

      it('keeps running when the screen is opened again', async () => {
        mockResendCooldownMs = 30_000;
        markKalshiEmailCodeSent(Date.now() - 10_000);
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);

        const screen = render('kalshi_email_link');
        await screen.findByText(/We sent it to a•••@example\.com/u);

        expect(
          screen.getByText(/Resend code in (19|20|21)s/u),
        ).toBeOnTheScreen();
        expect(
          screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
        ).toBeDisabled();
        expect(flow.startSession).not.toHaveBeenCalled();
      });

      it('is over when the screen is opened again after the delay', async () => {
        mockResendCooldownMs = 30_000;
        markKalshiEmailCodeSent(Date.now() - 31_000);
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);

        const screen = render('kalshi_email_link');
        await screen.findByText(/We sent it to a•••@example\.com/u);

        expect(screen.getByText('Resend code')).toBeOnTheScreen();
        expect(
          screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
        ).toBeEnabled();
        expect(flow.startSession).not.toHaveBeenCalled();
      });

      it('is not running after the app was killed', async () => {
        mockResendCooldownMs = 30_000;
        markKalshiEmailCodeSent();
        // A killed app starts with nothing in memory.
        clearKalshiEmailCodeSent();

        const screen = await reachEmailCodeWithoutToken();

        expect(
          await screen.findByText(/Resend code in \d+s/u),
        ).toBeOnTheScreen();
        await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));
      });

      it('does not start when the code failed to send, so the user can try again', async () => {
        mockResendCooldownMs = 30_000;
        flow.startSession.mockRejectedValue(new Error('Kalshi is down'));
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);

        const screen = render('kalshi_email_link');
        await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));

        expect(screen.getByText('Resend code')).toBeOnTheScreen();
        expect(
          screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
        ).toBeEnabled();
      });
    });

    it('does not read the email when the consent cannot be granted', async () => {
      jest
        .mocked(Engine.controllerMessenger.call)
        .mockRejectedValue(new Error('offline'));
      const screen = render('kalshi_email_link');

      expect(
        await screen.findByText(/couldn't read the email/u),
      ).toBeOnTheScreen();
      expect(flow.getPartnerEmail).not.toHaveBeenCalled();
      expect(flow.startSession).not.toHaveBeenCalled();
    });

    it('reads the MetaMask email again from Check again', async () => {
      flow.getPartnerEmail
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(PARTNER_EMAIL);
      const screen = render('kalshi_email_link');
      await screen.findByText(/couldn't read the email/u);

      fireEvent.press(primary(screen));

      expect(
        await screen.findByText(/We sent it to a•••@example\.com/u),
      ).toBeOnTheScreen();
      expect(flow.getPartnerEmail).toHaveBeenCalledTimes(2);
    });

    it('treats a failed read of the MetaMask email like a missing one', async () => {
      flow.getPartnerEmail.mockRejectedValue(new Error('offline'));
      const screen = render('kalshi_email_link');

      expect(
        await screen.findByText(/couldn't read the email/u),
      ).toBeOnTheScreen();
      expect(flow.startSession).not.toHaveBeenCalled();
    });

    it('stays quiet when the user cancels the MetaMask prompt for the first send', async () => {
      const withToken = expect.objectContaining({
        aal2Token: expect.anything(),
      });
      const screen = await reachEmailCodeWithoutSending();

      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(Alert.alert).not.toHaveBeenCalled();

      fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

      await waitFor(() => expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1));
      expect(flow.startSession).not.toHaveBeenCalledWith(withToken);
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('verifies the code the user enters', async () => {
      const screen = await reachEmailCodeAfterConfirm();

      typeCode(screen, '123456');

      await waitFor(() =>
        expect(flow.verifyEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          code: '123456',
        }),
      );
    });

    it('sends a new code on the same session', async () => {
      const screen = await reachEmailCodeAfterConfirm();

      fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

      await waitFor(() =>
        expect(flow.sendEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          email: PARTNER_EMAIL,
        }),
      );
      expect(flow.startSession).toHaveBeenCalledTimes(1);
      expect(
        await screen.findByText('We sent you a new code.'),
      ).toBeOnTheScreen();
    });

    it('signs again once after Kalshi rejects the A2T', async () => {
      flow.startSession.mockRejectedValueOnce(
        new KycApiError(
          400,
          'Kalshi refused the token',
          'kalshi_signed_request_rejected',
        ),
      );

      await reachEmailCodeAfterConfirm();

      expect(flow.startSession).toHaveBeenCalledTimes(2);
      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'PredictDeviceAuthService:clear',
      );
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('leaves the flow with the back button', async () => {
      const screen = await reachEmailCodeAfterConfirm();

      fireEvent.press(
        screen.getByTestId(KalshiStepLayoutSelectorsIDs.BACK_BUTTON),
      );

      expect(mockGoBack).toHaveBeenCalled();
    });

    describe('when Kalshi cannot send the code', () => {
      const pressTryAgain = () => {
        const buttons = jest.mocked(Alert.alert).mock.calls[0][2];
        act(() =>
          buttons?.find(({ text }) => text === 'Try again')?.onPress?.(),
        );
      };

      it('says so with a native dialog and does not send again by itself', async () => {
        flow.startSession.mockRejectedValue(new Error('Kalshi is down'));
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
        mockVerifyOrEnroll.mockResolvedValue({
          token: { accessToken: 'aal2' },
        });
        const screen = await confirmWithMetaMask();
        moveToStep(screen, 'kalshi_email_link');

        await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
        expect(Alert.alert).toHaveBeenCalledWith(
          CODE_NOT_SENT_TITLE,
          "Kalshi couldn't send a code to your email right now. Try again in a few minutes.",
          expect.any(Array),
        );
        expect(flow.startSession).toHaveBeenCalledTimes(1);
        expect(screen.getByText(CODE_SCREEN_TITLE)).toBeOnTheScreen();
      });

      it('sends again from Try again', async () => {
        flow.startSession.mockRejectedValueOnce(new Error('Kalshi is down'));
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
        mockVerifyOrEnroll.mockResolvedValue({
          token: { accessToken: 'aal2' },
        });
        const screen = await confirmWithMetaMask();
        moveToStep(screen, 'kalshi_email_link');
        await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));

        pressTryAgain();

        expect(
          await screen.findByText(/We sent it to a•••@example\.com/u),
        ).toBeOnTheScreen();
        expect(flow.startSession).toHaveBeenCalledTimes(2);
      });

      it('words a relay refusal in the dialog', async () => {
        flow.startSession.mockRejectedValue(
          new KycApiError(503, 'down', 'idos_relay_unavailable'),
        );
        flow.getPartnerEmail.mockResolvedValue(PARTNER_EMAIL);
        render('kalshi_email_link');

        await waitFor(() =>
          expect(Alert.alert).toHaveBeenCalledWith(
            CODE_NOT_SENT_TITLE,
            'The verification service is unavailable. Try again in a moment.',
            expect.any(Array),
          ),
        );
      });
    });

    describe('another email', () => {
      it('opens the email screen and goes back to the code screen without sending', async () => {
        const screen = await reachEmailCodeAfterConfirm();

        await openEmailEntry(screen);
        fireEvent.press(
          screen.getByTestId(KalshiStepLayoutSelectorsIDs.BACK_BUTTON),
        );

        expect(await screen.findByText(CODE_SCREEN_TITLE)).toBeOnTheScreen();
        expect(flow.sendEmailOtp).not.toHaveBeenCalled();
        expect(flow.startSession).toHaveBeenCalledTimes(1);
      });

      it('sends a code to the other email on the same session', async () => {
        const screen = await reachEmailCodeAfterConfirm();
        await openEmailEntry(screen);

        sendToEmail(screen, '  other@b.co ');

        expect(
          await screen.findByText(/We sent it to o•••@b\.co/u),
        ).toBeOnTheScreen();
        expect(flow.sendEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          email: 'other@b.co',
        });
        expect(flow.startSession).toHaveBeenCalledTimes(1);
      });

      it('shows what Kalshi said under the field when it refuses the email', async () => {
        flow.sendEmailOtp.mockRejectedValue(
          new KycApiError(
            400,
            'Mismatch',
            'kalshi_signed_request_email_mismatch',
          ),
        );
        const screen = await reachEmailCodeAfterConfirm();
        await openEmailEntry(screen);

        sendToEmail(screen, 'other@b.co');

        expect(
          await screen.findByText(
            'Kalshi has to be linked to the email you confirmed with MetaMask. Enter that address and try again.',
          ),
        ).toBeOnTheScreen();
        expect(screen.getByText(ENTRY_SCREEN_TITLE)).toBeOnTheScreen();
        expect(Alert.alert).not.toHaveBeenCalled();
      });

      it('stays on the email screen when the user cancels the MetaMask prompt', async () => {
        mockVerifyOrEnroll.mockRejectedValue(
          new MfaFlowError('flow_cancelled'),
        );
        const screen = await reachEmailCodeWithoutSending();
        await openEmailEntry(screen);

        sendToEmail(screen, 'other@b.co');

        await waitFor(() =>
          expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1),
        );
        expect(screen.getByText(ENTRY_SCREEN_TITLE)).toBeOnTheScreen();
        expect(
          screen.queryByTestId(KalshiEmailEntrySelectorsIDs.ERROR),
        ).toBeNull();
      });
    });
  });

  describe('identity verification', () => {
    it('asks for the phone, then its code', async () => {
      const screen = render('kalshi_phone_link');
      expect(await screen.findByText('Your phone')).toBeOnTheScreen();
      typeInto(screen, '+18888888888');

      fireEvent.press(primary(screen));

      expect(await screen.findByText('Check your phone')).toBeOnTheScreen();
      expect(flow.sendPhoneOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        phoneNumber: '+18888888888',
      });
      typeInto(screen, '888888');
      fireEvent.press(primary(screen));
      await waitFor(() =>
        expect(flow.verifyPhoneOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          code: '888888',
        }),
      );
    });

    it('goes back to the phone field to use another number', async () => {
      const screen = render('kalshi_phone_link');
      await screen.findByText('Your phone');
      typeInto(screen, '+18888888888');
      fireEvent.press(primary(screen));
      await screen.findByText('Check your phone');

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.SECONDARY));

      expect(await screen.findByText('Your phone')).toBeOnTheScreen();
    });

    it('launches SumSub', async () => {
      const screen = render('sumsub');
      await screen.findByText('Verify your identity');

      fireEvent.press(primary(screen));

      await waitFor(() =>
        expect(flow.launchProviderFlow).toHaveBeenCalledWith({
          vendor: 'kalshi',
          locale: 'en',
        }),
      );
    });

    it('says so when SumSub could not finish', async () => {
      flow.launchProviderFlow.mockResolvedValue('failed');
      const screen = render('sumsub');
      await screen.findByText('Verify your identity');

      fireEvent.press(primary(screen));

      expect(
        await screen.findByText('SumSub could not finish.'),
      ).toBeOnTheScreen();
    });

    it('stays quiet when the user closes SumSub early', async () => {
      flow.launchProviderFlow.mockResolvedValue('abandoned');
      const screen = render('sumsub');
      await screen.findByText('Verify your identity');

      fireEvent.press(primary(screen));

      await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
      expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
    });

    it('opens SumSub again after a retry', () => {
      const screen = render('sumsub', 'retry');

      expect(screen.getByText('Verify your identity')).toBeOnTheScreen();
    });
  });

  describe('after an action', () => {
    it('does not ask kyc-api for the step again', async () => {
      const screen = render('sumsub');
      await screen.findByText('Verify your identity');
      flow.refreshStep.mockClear();

      fireEvent.press(primary(screen));

      await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
      expect(flow.refreshStep).not.toHaveBeenCalled();
    });
  });

  describe('waiting', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('keeps asking kyc-api while the decision is pending', async () => {
      jest.useFakeTimers();
      flow.refreshStep.mockResolvedValue('decision');
      render('decision', 'pending');
      await act(async () => undefined);
      flow.refreshStep.mockClear();

      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });

      expect(flow.refreshStep).toHaveBeenCalledTimes(2);
    });

    it('slows the polling down as the wait goes on', async () => {
      jest.useFakeTimers();
      flow.refreshStep.mockResolvedValue('decision');
      render('decision', 'pending');
      await act(async () => undefined);
      flow.refreshStep.mockClear();

      // The first minute: every 5 seconds.
      for (let i = 0; i < 12; i += 1) {
        await act(async () => {
          jest.advanceTimersByTime(5000);
        });
      }
      expect(flow.refreshStep).toHaveBeenCalledTimes(12);

      // Then every 15 seconds, not every 5.
      await act(async () => {
        jest.advanceTimersByTime(10000);
      });
      expect(flow.refreshStep).toHaveBeenCalledTimes(12);
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(flow.refreshStep).toHaveBeenCalledTimes(13);
    });

    it('stops asking once the screen closes', async () => {
      jest.useFakeTimers();
      flow.refreshStep.mockResolvedValue('decision');
      const screen = render('decision', 'pending');
      await act(async () => undefined);
      screen.unmount();
      flow.refreshStep.mockClear();

      await act(async () => {
        jest.advanceTimersByTime(20000);
      });

      expect(flow.refreshStep).not.toHaveBeenCalled();
    });

    it('checks again on request', async () => {
      flow.refreshStep.mockResolvedValue('decision');
      const screen = render('decision', 'pending');
      await waitFor(() => expect(flow.refreshStep).toHaveBeenCalledTimes(1));

      fireEvent.press(primary(screen));

      await waitFor(() => expect(flow.refreshStep).toHaveBeenCalledTimes(2));
    });
  });

  describe('end states', () => {
    it.each([
      ['rejected', 'Verification failed'],
      ['approved', 'Identity verified'],
    ] as const)(
      'a %s decision ends on a screen the user can close',
      async (status, title) => {
        flow.refreshStep.mockResolvedValue('decision');
        const screen = render('decision', status);
        expect(screen.getByText(title)).toBeOnTheScreen();

        fireEvent.press(primary(screen));

        expect(mockGoBack).toHaveBeenCalled();
      },
    );

    it('lets the user try again from an unknown step', async () => {
      flow.refreshStep.mockResolvedValue('error');
      const screen = render('error');
      expect(screen.getByText('Can’t finish setup')).toBeOnTheScreen();
      await waitFor(() => expect(flow.refreshStep).toHaveBeenCalledTimes(1));

      fireEvent.press(primary(screen));

      await waitFor(() => expect(flow.refreshStep).toHaveBeenCalledTimes(2));
    });
  });

  describe('relay error codes', () => {
    it('keeps a wrong email code on the code screen and says so', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'Bad code', 'invalid_or_expired_code'),
      );
      const screen = await reachEmailCodeAfterConfirm();

      typeCode(screen, '000000');

      expect(
        await screen.findByText(
          'That code is wrong or has expired. Check it and try again, or send a new code.',
        ),
      ).toBeOnTheScreen();
      expect(screen.getByText(CODE_SCREEN_TITLE)).toBeOnTheScreen();
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(Engine.controllerMessenger.call).not.toHaveBeenCalledWith(
        'PredictDeviceAuthService:clear',
      );
    });

    it('asks to try again when Kalshi keeps rejecting the request', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'Rejected', 'kalshi_signed_request_rejected'),
      );
      const screen = await reachEmailCodeAfterConfirm();

      typeCode(screen, '123456');

      expect(
        await screen.findByText(
          'Kalshi couldn’t confirm this request. Try again.',
        ),
      ).toBeOnTheScreen();
      expect(flow.verifyEmailOtp).toHaveBeenCalledTimes(2);
    });

    it('asks kyc-api where the user is when the session is past the email code', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(
          412,
          'Not waiting',
          'session_not_in_email_verification',
        ),
      );
      const screen = await reachEmailCodeAfterConfirm();
      const reads = flow.refreshStep.mock.calls.length;

      typeCode(screen, '123456');

      await waitFor(() =>
        expect(flow.refreshStep).toHaveBeenCalledTimes(reads + 1),
      );
      expect(screen.queryByTestId(MfaFlowSelectorsIDs.ERROR)).toBeNull();
    });

    it('words a request kyc-api refused as a failed send', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'x', 'kalshi_signed_request_body_invalid'),
      );
      const screen = await reachEmailCodeAfterConfirm();

      typeCode(screen, '123456');

      expect(
        await screen.findByText(
          'MetaMask couldn’t send this request to Kalshi. Try again. (kalshi_signed_request_body_invalid)',
        ),
      ).toBeOnTheScreen();
    });

    it('shows a plain message for a failure that is not an error', async () => {
      flow.verifyEmailOtp.mockRejectedValue('nope');
      const screen = await reachEmailCodeAfterConfirm();

      typeCode(screen, '123456');

      expect(
        await screen.findByText('Something went wrong.'),
      ).toBeOnTheScreen();
    });

    it('shows the phone screen error when the user already has a Kalshi account', async () => {
      flow.sendPhoneOtp.mockRejectedValue(
        new KycApiError(400, 'exists', 'kalshi_account_exists'),
      );
      const screen = render('kalshi_phone_link');
      await screen.findByText('Your phone');
      typeInto(screen, '+18888888888');

      fireEvent.press(primary(screen));

      const error = await screen.findByTestId(KalshiOnboardingTestIds.ERROR);
      expect(error.props.children).toMatchInlineSnapshot(
        `"This phone number already has a Kalshi account. Linking an existing account isn’t supported yet."`,
      );
      expect(screen.getByText('Your phone')).toBeOnTheScreen();
    });
  });

  it('goes back', () => {
    const screen = render('mfa');

    fireEvent.press(screen.getByText('Back'));

    expect(mockGoBack).toHaveBeenCalled();
  });
});
