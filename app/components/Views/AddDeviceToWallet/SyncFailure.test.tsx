import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { strings } from '../../../../locales/i18n';
import { renderScreen } from '../../../util/test/renderWithProvider';
import { backgroundState } from '../../../util/test/initial-root-state';
import { QrSyncPhases } from '../../../core/QrSync/constants';
import type { QrSyncErrorCode } from '../../../core/QrSync/types';
import SyncFailure from './SyncFailure';
import { AddDeviceToWalletTestIds } from './AddDeviceToWallet.testIds';

const mockOnBack = jest.fn();
const mockOnTryAgain = jest.fn();

const renderSyncFailure = (errorCode: QrSyncErrorCode) =>
  renderScreen(
    () => <SyncFailure onBack={mockOnBack} onTryAgain={mockOnTryAgain} />,
    { name: 'SyncFailure' },
    {
      state: {
        engine: {
          backgroundState: {
            ...backgroundState,
            QrSyncController: {
              ...backgroundState.QrSyncController,
              phase: QrSyncPhases.FAILED,
              error: {
                code: errorCode,
                message: 'test',
              },
            },
          },
        },
      },
    },
  );

describe('SyncFailure', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders canceled copy for SYNC_REJECTED', () => {
    const { getByText, getByTestId } = renderSyncFailure('SYNC_REJECTED');

    expect(
      getByTestId(AddDeviceToWalletTestIds.SYNC_FAILURE_SCREEN),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('app_settings.add_device.extension_cancelled_title')),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('app_settings.add_device.extension_cancelled_description'),
      ),
    ).toBeOnTheScreen();
  });

  it('renders connection-lost copy for CHANNEL_DISCONNECTED', () => {
    const { getByText } = renderSyncFailure('CHANNEL_DISCONNECTED');

    expect(
      getByText(strings('app_settings.add_device.connection_lost_title')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('app_settings.add_device.connection_lost_description')),
    ).toBeOnTheScreen();
  });

  it('renders code-expired copy for OTP_EXPIRED', () => {
    const { getByText } = renderSyncFailure('OTP_EXPIRED');

    expect(
      getByText(
        strings('app_settings.add_device.verification_code_expired_title'),
      ),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('app_settings.add_device.verification_code_expired')),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('app_settings.add_device.verification_code_expired_button'),
      ),
    ).toBeOnTheScreen();
  });

  it('renders connection-lost copy for SESSION_EXPIRED sync-ready failures', () => {
    const { getByText } = renderSyncFailure('SESSION_EXPIRED');

    expect(
      getByText(strings('app_settings.add_device.connection_lost_title')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('app_settings.add_device.connection_lost_description')),
    ).toBeOnTheScreen();
  });

  it('calls onTryAgain when Try again is pressed', () => {
    const { getByTestId } = renderSyncFailure('CHANNEL_DISCONNECTED');

    fireEvent.press(
      getByTestId(AddDeviceToWalletTestIds.SYNC_FAILURE_TRY_AGAIN),
    );

    expect(mockOnTryAgain).toHaveBeenCalledTimes(1);
  });
});
