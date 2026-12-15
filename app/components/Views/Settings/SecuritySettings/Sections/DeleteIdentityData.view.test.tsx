/**
 * Component-view coverage for deleting encrypted identity data from Security
 * settings (the VBA / neobank account and Kalshi). The section, confirmation, email
 * check, and controller call run for real. Engine is the only mock.
 *
 * yarn jest -c jest.config.view.js app/components/Views/Settings/SecuritySettings/Sections/DeleteIdentityData.view.test.tsx --maxWorkers=2 --coverage=false
 */

import '../../../../../../tests/component-view/mocks';
import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import type {
  EnrolledCredential,
  VerificationToken,
} from '@metamask/profile-sync-controller/sdk';
import Engine from '../../../../../core/Engine';
import { updateBgState } from '../../../../../core/redux/slices/engine';
import NavigationService from '../../../../../core/NavigationService';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import { getActiveMfaFlow } from '../../../../../util/identity/mfa/engine/activeFlow';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import {
  renderVbaDeleteIdentityData,
  restoreVbaReduxServiceStore,
  VbaDeleteIdentityTestIds,
} from '../../../../../../tests/component-view/renderers/vba';
import { SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON } from '../SecuritySettings.constants';

const AAL2_TOKEN = 'aal2-test-token';
const EMAIL_CODE = '424242';
const MFA_FLOW_ID = 'mfa-flow-test-1';
const OTP_SCREEN = VbaDeleteIdentityTestIds.OTP_SCREEN;
// The email check opens through NavigationService on the next frame, and the
// first open in a worker also loads the MFA flow screens. On a busy machine
// that has taken over a second.

const enrolledEmail: EnrolledCredential = {
  id: 'email_otp',
  type: 'email_otp',
  status: 'active',
  email: 'vba.tester@example.com',
  verified: true,
};

const createVerificationToken = (): VerificationToken => ({
  accessToken: AAL2_TOKEN,
  expiresIn: 900,
  obtainedAt: Date.now(),
  claims: {
    sub: 'profile-test-1',
    amr: ['email_otp'],
    exp: 0,
  },
});

const authenticationController = Engine.context.AuthenticationController;
const mockRefreshEnrolledCredentials = jest.mocked(
  authenticationController.refreshEnrolledCredentials,
);
const mockBeginCredentialVerification = jest.mocked(
  authenticationController.beginCredentialVerification,
);
const mockCompleteCredentialVerification = jest.mocked(
  authenticationController.completeCredentialVerification,
);
const mockGetVerificationToken = jest.mocked(
  authenticationController.getVerificationToken,
);
const mockDeleteEncryptedStorage = jest.mocked(
  Engine.context.KycController.deleteEncryptedStorage,
);
const mockResetVendor = jest.mocked(
  Engine.context.VendorOnboardingController.reset,
);

const OFF = Boolean(0);

const kalshiApprovedOverrides = {
  engine: {
    backgroundState: {
      VendorOnboardingController: {
        vendors: { kalshi: { step: { id: 'decision' }, status: 'approved' } },
      },
    },
  },
} as const;

let verificationToken: VerificationToken | null = null;
let alertSpy: jest.SpiedFunction<typeof Alert.alert>;

const resetControllerMocks = (): void => {
  verificationToken = null;
  mockRefreshEnrolledCredentials.mockReset();
  mockRefreshEnrolledCredentials.mockResolvedValue([enrolledEmail]);
  mockBeginCredentialVerification.mockReset();
  mockBeginCredentialVerification.mockResolvedValue({
    type: 'email_otp',
    flowId: MFA_FLOW_ID,
    expiresAt: Date.now() + 60_000,
  });
  mockCompleteCredentialVerification.mockReset();
  mockCompleteCredentialVerification.mockImplementation(async () => {
    verificationToken = createVerificationToken();
    return verificationToken;
  });
  mockGetVerificationToken.mockReset();
  mockGetVerificationToken.mockImplementation(() => verificationToken);
  mockDeleteEncryptedStorage.mockReset();
  mockDeleteEncryptedStorage.mockResolvedValue(undefined);
  mockResetVendor.mockReset();
};

const openDeleteConfirmation = (
  getByTestId: ReturnType<typeof renderVbaDeleteIdentityData>['getByTestId'],
): { confirm: AlertButton; cancel: AlertButton | undefined } => {
  fireEvent.press(getByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON));
  const buttons = alertSpy.mock.calls[0]?.[2] ?? [];
  const confirm = buttons.find((button) => button.style === 'destructive');
  const cancel = buttons.find((button) => button.style === 'cancel');
  if (!confirm) {
    throw new Error('Delete confirmation is missing its confirm action');
  }
  return { confirm, cancel };
};

const confirmAndSubmitEmailCode = async (
  screen: ReturnType<typeof renderVbaDeleteIdentityData>,
): Promise<void> => {
  const { confirm } = openDeleteConfirmation(screen.getByTestId);

  await act(async () => {
    confirm.onPress?.();
  });

  // The email screen opens after the controller sends a code.
  await screen.findByTestId(OTP_SCREEN);
  fireEvent.changeText(
    screen.getByTestId(VbaDeleteIdentityTestIds.CODE_INPUT),
    EMAIL_CODE,
  );
};

describeForPlatforms('DeleteIdentityData view', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetControllerMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await act(async () => {
      getActiveMfaFlow()?.dispatch({ type: 'cancel' });
    });
    alertSpy.mockRestore();
    NavigationService.resetForTesting();
    restoreVbaReduxServiceStore();
  });

  it('shows the delete control for an active virtual bank account and asks before deleting', () => {
    const { getByTestId, getByText, navigation } =
      renderVbaDeleteIdentityData();

    expect(
      getByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('identity_verification.delete_section_title')),
    ).toBeOnTheScreen();

    openDeleteConfirmation(getByTestId);

    expect(alertSpy).toHaveBeenCalledWith(
      strings('identity_verification.delete_confirm_title'),
      strings('identity_verification.delete_confirm_message'),
      expect.any(Array),
    );
    expect(mockDeleteEncryptedStorage).not.toHaveBeenCalled();
    expect(mockRefreshEnrolledCredentials).not.toHaveBeenCalled();
    expect(navigation.getCurrentRoute()?.name).toBe(
      Routes.SETTINGS.SECURITY_SETTINGS,
    );
  });

  it('deletes encrypted storage with the email verification token and stays on Security settings', async () => {
    const screen = renderVbaDeleteIdentityData();

    await confirmAndSubmitEmailCode(screen);

    await waitFor(() => {
      expect(mockDeleteEncryptedStorage).toHaveBeenCalledTimes(1);
    });
    expect(mockDeleteEncryptedStorage).toHaveBeenCalledWith({
      aal2Token: AAL2_TOKEN,
    });
    expect(mockBeginCredentialVerification).toHaveBeenCalledWith({
      type: 'email_otp',
      reason: { operation: 'ukyc.deleteData' },
    });
    await waitFor(() => {
      expect(alertSpy).toHaveBeenLastCalledWith(
        strings('identity_verification.delete_success_title'),
        strings('identity_verification.delete_success_message'),
      );
    });
    await waitFor(() => {
      expect(screen.navigation.getCurrentRoute()?.name).toBe(
        Routes.SETTINGS.SECURITY_SETTINGS,
      );
    });
    expect(screen.queryByTestId(OTP_SCREEN)).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON),
    ).toBeOnTheScreen();
  });

  it('shows the error alert and stays on Security settings when deletion fails', async () => {
    mockDeleteEncryptedStorage.mockRejectedValue(new Error('deletion failed'));
    const screen = renderVbaDeleteIdentityData();

    await confirmAndSubmitEmailCode(screen);

    await waitFor(() => {
      expect(alertSpy).toHaveBeenLastCalledWith(
        strings('identity_verification.delete_error_title'),
        strings('identity_verification.delete_error_message'),
      );
    });
    expect(mockDeleteEncryptedStorage).toHaveBeenCalledWith({
      aal2Token: AAL2_TOKEN,
    });
    await waitFor(() => {
      expect(screen.navigation.getCurrentRoute()?.name).toBe(
        Routes.SETTINGS.SECURITY_SETTINGS,
      );
    });
    expect(screen.queryByTestId(OTP_SCREEN)).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON),
    ).toBeOnTheScreen();
  });

  it('makes no deletion call when the confirmation is cancelled', () => {
    const { getByTestId, navigation } = renderVbaDeleteIdentityData();
    const { cancel } = openDeleteConfirmation(getByTestId);

    act(() => {
      cancel?.onPress?.();
    });

    expect(mockDeleteEncryptedStorage).not.toHaveBeenCalled();
    expect(mockRefreshEnrolledCredentials).not.toHaveBeenCalled();
    expect(
      getByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON),
    ).toBeOnTheScreen();
    expect(navigation.getCurrentRoute()?.name).toBe(
      Routes.SETTINGS.SECURITY_SETTINGS,
    );
  });

  it('makes no deletion call and shows no error when the email check is cancelled', async () => {
    const screen = renderVbaDeleteIdentityData();
    const { confirm } = openDeleteConfirmation(screen.getByTestId);

    await act(async () => {
      confirm.onPress?.();
    });

    await screen.findByTestId(OTP_SCREEN);
    fireEvent.press(screen.getByTestId(VbaDeleteIdentityTestIds.BACK_BUTTON));

    await waitFor(() => {
      expect(screen.queryByTestId(OTP_SCREEN)).not.toBeOnTheScreen();
    });
    expect(mockDeleteEncryptedStorage).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(
      screen.getByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON),
    ).toBeOnTheScreen();
    expect(screen.navigation.getCurrentRoute()?.name).toBe(
      Routes.SETTINGS.SECURITY_SETTINGS,
    );
  });

  describe('Kalshi identity data', () => {
    const kalshiOnly = {
      hasKycSession: OFF,
      flagEnabled: OFF,
      overrides: kalshiApprovedOverrides,
    };

    const engineWithState = Engine as unknown as {
      state: Record<string, unknown>;
    };
    let originalEngineState: Record<string, unknown>;

    beforeEach(() => {
      originalEngineState = engineWithState.state;
    });

    afterEach(() => {
      engineWithState.state = originalEngineState;
    });

    const alertTexts = () =>
      alertSpy.mock.calls.map(([title, message]) => [title, message]);

    it('shows the delete control to a Kalshi-only customer and asks before deleting', () => {
      const { getByTestId } = renderVbaDeleteIdentityData(kalshiOnly);

      openDeleteConfirmation(getByTestId);

      expect(alertTexts()).toEqual([
        [
          'Delete identity data?',
          'This also resets your Kalshi verification in MetaMask. This cannot be undone.',
        ],
      ]);
    });

    it('shows the combined copy to a customer with a bank account and Kalshi', () => {
      const { getByTestId } = renderVbaDeleteIdentityData({
        overrides: kalshiApprovedOverrides,
      });

      openDeleteConfirmation(getByTestId);

      expect(alertTexts()).toEqual([
        [
          'Delete identity data?',
          'This deletes your identity data for your bank account and prediction markets, and resets your Kalshi verification in MetaMask. This cannot be undone.',
        ],
      ]);
    });

    it('deletes the data, resets Kalshi onboarding and reports it', async () => {
      const screen = renderVbaDeleteIdentityData(kalshiOnly);
      mockResetVendor.mockImplementation(() => {
        engineWithState.state = {
          ...engineWithState.state,
          VendorOnboardingController: { vendors: {} },
        };
        screen.store.dispatch(
          updateBgState({ key: 'VendorOnboardingController' }),
        );
      });

      await confirmAndSubmitEmailCode(screen);

      await waitFor(() => {
        expect(alertSpy).toHaveBeenCalledTimes(2);
      });
      expect(mockDeleteEncryptedStorage).toHaveBeenCalledWith({
        aal2Token: AAL2_TOKEN,
      });
      expect(mockResetVendor).toHaveBeenCalledTimes(1);
      expect(mockResetVendor).toHaveBeenCalledWith({ vendor: 'kalshi' });
      expect(alertTexts()[1]).toEqual([
        'Identity data deleted',
        'Your encrypted identity verification data has been deleted. You will need to verify again to use prediction markets.',
      ]);
      await waitFor(() => {
        expect(
          screen.queryByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON),
        ).not.toBeOnTheScreen();
      });
    });

    it('leaves Kalshi onboarding as it was when deletion fails', async () => {
      mockDeleteEncryptedStorage.mockRejectedValue(
        new Error('deletion failed'),
      );
      const screen = renderVbaDeleteIdentityData(kalshiOnly);

      await confirmAndSubmitEmailCode(screen);

      await waitFor(() => {
        expect(alertSpy).toHaveBeenCalledTimes(2);
      });
      expect(mockResetVendor).not.toHaveBeenCalled();
      expect(alertTexts()[1]).toEqual([
        "Couldn't delete identity data",
        expect.any(String),
      ]);
    });
  });
});
