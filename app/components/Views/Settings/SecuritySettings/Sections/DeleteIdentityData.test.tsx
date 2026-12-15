import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import type { KycSessionStatus } from '@metamask/kyc-controller';
import DeleteIdentityData from './DeleteIdentityData';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import { MfaFlowError } from '../../../../../util/identity/mfa/engine/errors';
import { selectKycSessionStatus } from '../../../../../selectors/kycController';
import { selectNeobankMarkets } from '../../../../../selectors/featureFlagController/moneyAccount';
import { selectHasKalshiKycData } from '../../../../UI/KYC/Kalshi/selectHasKalshiKycData';
import { resetKalshiKycState } from '../../../../UI/KYC/Kalshi/resetKalshiKycState';
import { strings } from '../../../../../../locales/i18n';
import { SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON } from '../SecuritySettings.constants';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    KycController: { deleteEncryptedStorage: jest.fn() },
  },
}));

const mockVerifyOrEnroll = jest.fn();

jest.mock('../../../../../util/identity/mfa', () => ({
  useMfa: () => ({
    credentials: [],
    verifyOrEnroll: mockVerifyOrEnroll,
    enroll: jest.fn(),
  }),
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../../../../../selectors/kycController', () => ({
  selectKycSessionStatus: jest.fn(),
}));

jest.mock(
  '../../../../../selectors/featureFlagController/moneyAccount',
  () => ({
    selectNeobankMarkets: jest.fn(),
  }),
);

jest.mock('../../../../UI/KYC/Kalshi/selectHasKalshiKycData', () => ({
  selectHasKalshiKycData: jest.fn(),
}));

jest.mock('../../../../UI/KYC/Kalshi/resetKalshiKycState', () => ({
  resetKalshiKycState: jest.fn(),
}));

const mockDeleteEncryptedStorage = jest.mocked(
  Engine.context.KycController.deleteEncryptedStorage,
);
const mockSelectKycSessionStatus = jest.mocked(selectKycSessionStatus);
const mockSelectNeobankMarkets = jest.mocked(selectNeobankMarkets);
const mockSelectHasKalshiKycData = jest.mocked(selectHasKalshiKycData);
const mockResetKalshiKycState = jest.mocked(resetKalshiKycState);

const AAL2_TOKEN = 'aal2-token';

const SESSION_STATUS = {
  id: 'session-1',
  finalStatus: 'approved',
  externalUserId: 'external-user-1',
  kycStatus: 'approved',
  vendor: 'moonpay',
  vendorStatus: 'approved',
} as KycSessionStatus;

type Customer =
  | 'bank'
  | 'kalshi'
  | 'kalshiWithMarketsOpen'
  | 'both'
  | 'none'
  | 'flagOff';

const arrange = (customer: Customer = 'bank') => {
  const hasKalshi = ['kalshi', 'kalshiWithMarketsOpen', 'both'].includes(
    customer,
  );
  const hasSession = ['bank', 'both', 'flagOff'].includes(customer);
  const neobankMarketsOpen = !['kalshi', 'flagOff'].includes(customer);
  mockSelectHasKalshiKycData.mockReturnValue(hasKalshi);
  mockSelectKycSessionStatus.mockReturnValue(
    hasSession ? SESSION_STATUS : null,
  );
  mockSelectNeobankMarkets.mockReturnValue(
    neobankMarketsOpen ? [{ currency: 'BRL', regions: ['BR'] }] : [],
  );

  return renderWithProvider(<DeleteIdentityData />);
};

describe('DeleteIdentityData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeleteEncryptedStorage.mockResolvedValue(undefined);
    mockResetKalshiKycState.mockReset();
    mockVerifyOrEnroll.mockResolvedValue({
      token: { accessToken: AAL2_TOKEN },
    });
  });

  it.each([
    [
      'a neobank customer',
      'bank',
      'identity_verification.delete_section_description',
    ],
    [
      'a Kalshi customer',
      'kalshi',
      'identity_verification.delete_section_description_kalshi',
    ],
    [
      'a Kalshi customer while neobank markets are open',
      'kalshiWithMarketsOpen',
      'identity_verification.delete_section_description_kalshi',
    ],
    [
      'a neobank and Kalshi customer',
      'both',
      'identity_verification.delete_section_description_both',
    ],
  ] as const)(
    'renders the section for %s',
    (_name, customer, descriptionKey) => {
      const { getByText, getByTestId } = arrange(customer);

      expect(
        getByText(strings('identity_verification.delete_section_title')),
      ).toBeOnTheScreen();
      expect(getByText(strings(descriptionKey))).toBeOnTheScreen();
      expect(
        getByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON),
      ).toBeOnTheScreen();
    },
  );

  it.each([
    ['a customer with neither', 'none'],
    ['a customer with a session while the feature flag is off', 'flagOff'],
  ] as const)('renders nothing for %s', (_name, customer) => {
    const { queryByText } = arrange(customer);

    expect(
      queryByText(strings('identity_verification.delete_section_title')),
    ).toBeNull();
  });

  describe('deleting identity data', () => {
    const pressDelete = (
      getByTestId: ReturnType<typeof arrange>['getByTestId'],
    ) => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation();
      fireEvent.press(
        getByTestId(SECURITY_SETTINGS_DELETE_IDENTITY_DATA_BUTTON),
      );
      const buttons = alertSpy.mock.calls[0][2] ?? [];
      const confirm = buttons.find((button) => button.style === 'destructive');
      const cancel = buttons.find((button) => button.style === 'cancel');
      return { alertSpy, confirm, cancel };
    };

    it('reports the MFA error when email verification fails', async () => {
      const error = new MfaFlowError('too_many_attempts');
      mockVerifyOrEnroll.mockRejectedValue(error);
      const { getByTestId } = arrange();
      const { alertSpy, confirm } = pressDelete(getByTestId);

      act(() => {
        confirm?.onPress?.();
      });

      await waitFor(() =>
        expect(alertSpy).toHaveBeenLastCalledWith(
          strings('identity_verification.delete_error_title'),
          strings('identity_verification.delete_error_message'),
        ),
      );
      expect(mockDeleteEncryptedStorage).not.toHaveBeenCalled();
      expect(Logger.error).toHaveBeenCalledWith(error, expect.any(String));
    });

    it('does not delete when MFA returns no token', async () => {
      mockVerifyOrEnroll.mockResolvedValue({});
      const { getByTestId } = arrange();
      const { alertSpy, confirm } = pressDelete(getByTestId);

      act(() => {
        confirm?.onPress?.();
      });

      await waitFor(() =>
        expect(alertSpy).toHaveBeenLastCalledWith(
          strings('identity_verification.delete_error_title'),
          strings('identity_verification.delete_error_message'),
        ),
      );
      expect(mockDeleteEncryptedStorage).not.toHaveBeenCalled();
    });

    const confirmDeletion = async (customer: Customer) => {
      const { getByTestId } = arrange(customer);
      const { alertSpy, confirm } = pressDelete(getByTestId);

      await act(async () => {
        confirm?.onPress?.();
      });

      await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(2));
      return alertSpy.mock.calls.map(([title, message]) => [title, message]);
    };

    it('confirms and reports success for a neobank customer', async () => {
      const alerts = await confirmDeletion('bank');

      expect(mockDeleteEncryptedStorage).toHaveBeenCalledWith({
        aal2Token: AAL2_TOKEN,
      });
      expect(mockResetKalshiKycState).toHaveBeenCalledTimes(1);
      expect(alerts).toEqual([
        ['Delete identity data?', 'This cannot be undone.'],
        [
          'Identity data deleted',
          'Your encrypted identity verification data has been deleted.',
        ],
      ]);
    });

    it('confirms and reports success for a Kalshi customer', async () => {
      const alerts = await confirmDeletion('kalshi');

      expect(mockDeleteEncryptedStorage).toHaveBeenCalledWith({
        aal2Token: AAL2_TOKEN,
      });
      expect(mockResetKalshiKycState).toHaveBeenCalledTimes(1);
      expect(alerts).toEqual([
        [
          'Delete identity data?',
          'This also resets your Kalshi verification in MetaMask. This cannot be undone.',
        ],
        [
          'Identity data deleted',
          'Your encrypted identity verification data has been deleted. You will need to verify again to use prediction markets.',
        ],
      ]);
    });

    it('confirms and reports success for a neobank and Kalshi customer', async () => {
      const alerts = await confirmDeletion('both');

      expect(mockDeleteEncryptedStorage).toHaveBeenCalledWith({
        aal2Token: AAL2_TOKEN,
      });
      expect(mockResetKalshiKycState).toHaveBeenCalledTimes(1);
      expect(alerts).toEqual([
        [
          'Delete identity data?',
          'This deletes your identity data for your bank account and prediction markets, and resets your Kalshi verification in MetaMask. This cannot be undone.',
        ],
        [
          'Identity data deleted',
          'Your encrypted identity verification data has been deleted. You may need to verify again to use your bank account or prediction markets.',
        ],
      ]);
    });

    it('does not reset Kalshi state when deletion fails', async () => {
      mockDeleteEncryptedStorage.mockRejectedValue(
        new Error('deletion failed'),
      );

      const alerts = await confirmDeletion('both');

      expect(mockResetKalshiKycState).not.toHaveBeenCalled();
      expect(alerts[1]).toEqual([
        "Couldn't delete identity data",
        expect.any(String),
      ]);
    });

    it('still reports success and logs when resetting Kalshi state fails', async () => {
      const resetError = new Error('reset failed');
      mockResetKalshiKycState.mockImplementation(() => {
        throw resetError;
      });

      const alerts = await confirmDeletion('both');

      expect(Logger.error).toHaveBeenCalledWith(resetError, expect.any(String));
      expect(alerts[1]).toEqual(['Identity data deleted', expect.any(String)]);
    });
  });
});
