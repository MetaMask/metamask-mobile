import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import type { EnrolledCredential } from '@metamask/profile-sync-controller/sdk';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../util/test/initial-root-state';
import Routes from '../../../../constants/navigation/Routes';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { startMfaFlow } from '../../../../util/identity/mfa/engine/activeFlow';
import { syncRecoveryAfterEnroll } from '../../../../core/MfaRecovery/syncRecoveryIdentifiers';
import { mobileMfaControllerAdapter } from '../../../../util/identity/mfa/bindings';
import { RECOVERY_SETUP_PROGRESS_TEST_IDS } from '../../shared/RecoverySetupProgressBottomSheet';
import { MfaPasskeysSelectorsIDs } from '../Mfa.testIds';
import MfaPasskeys from './MfaPasskeys';

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: mockNavigate }),
}));

jest.mock('../../../../selectors/featureFlagController/mfaRecovery', () => ({
  selectMfaRecoveryEnabled: () => true,
}));

jest.mock('../../../../util/identity/mfa/engine/activeFlow', () => ({
  startMfaFlow: jest.fn(),
}));

jest.mock('../../../../util/identity/mfa/bindings', () => ({
  mobileMfaControllerAdapter: {
    getVerificationToken: jest.fn(),
  },
}));

jest.mock('../../../../core/MfaRecovery/syncRecoveryIdentifiers', () => ({
  syncRecoveryAfterEnroll: jest.fn(),
  removePasskeyFromRecovery: jest.fn(),
}));

jest.mock('../../../../core/MfaRecovery/engineBindings', () => ({
  getMfaRecoveryService: () => ({ getStatus: () => 'Enabled' }),
}));

const mockSyncRecovery = jest.mocked(syncRecoveryAfterEnroll);
const mockStartMfaFlow = jest.mocked(startMfaFlow);
const mockAdapter = jest.mocked(mobileMfaControllerAdapter);
const mockToast = jest.mocked(toast);

const renderPasskeys = (enrolledCredentials: EnrolledCredential[]) =>
  renderWithProvider(<MfaPasskeys />, {
    state: {
      engine: {
        backgroundState: {
          ...backgroundState,
          AuthenticationController: {
            ...backgroundState.AuthenticationController,
            enrolledCredentials,
          },
        },
      },
    },
  });

describe('MfaPasskeys', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStartMfaFlow.mockResolvedValue({ credentials: [] });
    mockSyncRecovery.mockResolvedValue(undefined);
  });

  it('lists the active passkeys and opens one', () => {
    const { getByText, getByTestId, queryByTestId } = renderPasskeys([
      {
        id: 'passkey',
        type: 'passkey',
        status: 'active',
        displayName: '1Password',
      },
      {
        id: 'email_otp',
        type: 'email_otp',
        status: 'active',
        email: 'a@b.co',
        verified: true,
      },
      {
        id: 'passkey',
        type: 'passkey',
        status: 'active',
        lastUsedAt: new Date(2026, 8, 17, 11, 23).getTime(),
      },
    ]);

    expect(getByText('Passkey #1 - 1Password')).toBeOnTheScreen();
    expect(getByText('Not used yet')).toBeOnTheScreen();
    expect(getByText('Passkey #2')).toBeOnTheScreen();
    expect(getByText('Last used Sep 17, 2026')).toBeOnTheScreen();
    expect(queryByTestId(`${MfaPasskeysSelectorsIDs.ROW}-2`)).toBeNull();

    fireEvent.press(getByTestId(`${MfaPasskeysSelectorsIDs.ROW}-1`));
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MFA.METHOD_DETAILS, {
      method: 'passkey',
      index: 1,
    });
  });

  it('adds a passkey', async () => {
    const { getByTestId } = renderPasskeys([]);

    await act(async () => {
      fireEvent.press(getByTestId(MfaPasskeysSelectorsIDs.ADD_BUTTON));
    });

    expect(mockStartMfaFlow).toHaveBeenCalledWith(
      expect.objectContaining({
        request: { kind: 'enroll', method: 'passkey' },
        reason: { operation: 'settings.addPasskey' },
      }),
    );
    expect(mockSyncRecovery).toHaveBeenCalledWith(
      'passkey',
      expect.objectContaining({ verifyMfa: expect.any(Function) }),
    );
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: ToastSeverity.Success,
        title: 'Passkey added',
      }),
    );
  });

  it('shows the recovery progress sheet while the recovery sync is pending', async () => {
    let finishSync: () => void = () => undefined;
    mockAdapter.getVerificationToken.mockResolvedValue({
      accessToken: 'token',
    } as never);
    mockSyncRecovery.mockImplementation(async (_method, { verifyMfa }) => {
      await verifyMfa();
      await new Promise<void>((resolve) => (finishSync = resolve));
    });
    const { findByTestId, getByTestId, queryByTestId } = renderPasskeys([]);

    await act(async () => {
      fireEvent.press(getByTestId(MfaPasskeysSelectorsIDs.ADD_BUTTON));
    });
    expect(
      await findByTestId(RECOVERY_SETUP_PROGRESS_TEST_IDS.SHEET),
    ).toBeOnTheScreen();
    await act(async () => {
      finishSync();
    });

    expect(queryByTestId(RECOVERY_SETUP_PROGRESS_TEST_IDS.SHEET)).toBeNull();
  });

  it('still confirms the passkey when the recovery sync fails', async () => {
    mockSyncRecovery.mockRejectedValue(new Error('sync failed'));
    const { getByTestId } = renderPasskeys([]);

    await act(async () => {
      fireEvent.press(getByTestId(MfaPasskeysSelectorsIDs.ADD_BUTTON));
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: ToastSeverity.Success,
        title: 'Passkey added',
      }),
    );
  });

  it('stays put when adding a passkey fails', async () => {
    mockStartMfaFlow.mockRejectedValue(new Error('cancelled'));
    const { getByTestId } = renderPasskeys([]);

    await act(async () => {
      fireEvent.press(getByTestId(MfaPasskeysSelectorsIDs.ADD_BUTTON));
    });

    expect(getByTestId(MfaPasskeysSelectorsIDs.CONTAINER)).toBeOnTheScreen();
    expect(mockSyncRecovery).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });
});
