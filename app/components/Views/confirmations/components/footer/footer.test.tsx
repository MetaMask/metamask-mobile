import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { ConfirmationFooterSelectorIDs } from '../../ConfirmationView.testIds';
import AppConstants from '../../../../../core/AppConstants';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import {
  getAppStateForConfirmation,
  personalSignatureConfirmationState,
  stakingDepositConfirmationState,
} from '../../../../../util/test/confirm-data-helpers';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
// eslint-disable-next-line import-x/no-namespace
import * as QRHardwareHook from '../../context/qr-hardware-context/qr-hardware-context';
import { Footer } from './footer';
import { useAlerts } from '../../context/alert-system-context';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useAlertsConfirmed } from '../../../../hooks/useAlertsConfirmed';
import { Severity } from '../../types/alerts';
import { useConfirmationAlertMetrics } from '../../hooks/metrics/useConfirmationAlertMetrics';
import { useSecurityAlertResponse } from '../../hooks/alerts/useSecurityAlertResponse';
import { ResultType } from '../../constants/signatures';
import { AlertKeys } from '../../constants/alerts';
import { merge } from 'lodash';
import { simpleSendTransactionControllerMock } from '../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import { emptySignatureControllerMock } from '../../__mocks__/controllers/signature-controller-mock';
import {
  useIsTransactionPayLoading,
  useIsTransactionPaySubmitReady,
} from '../../hooks/pay/useTransactionPayData';
import { useIsTransactionPayAmountStale } from '../../hooks/pay/useIsTransactionPayAmountStale';
import { useIsGaslessLoading } from '../../hooks/gas/useIsGaslessLoading';
import { SCAM_QUESTIONNAIRE_FLAG_KEY } from '../../../../product-safety/scam-questionnaire/scam-questionnaire.constants';
import { useParams } from '../../../../../util/navigation/navUtils';
import { ConfirmationLaunchSource } from '../confirm/confirm-component';

const mockConfirmSpy = jest.fn();
const mockRejectSpy = jest.fn();
jest.mock('../../hooks/useConfirmActions', () => ({
  useConfirmActions: () => ({
    onConfirm: mockConfirmSpy,
    onReject: mockRejectSpy,
  }),
}));

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: jest.fn(),
    }),
  };
});

jest.mock('../../context/alert-system-context', () => ({
  useAlerts: jest.fn(),
}));

jest.mock('../../context/confirmation-context', () => ({
  useConfirmationContext: jest.fn(),
}));

jest.mock('../../../../hooks/useAlertsConfirmed', () => ({
  useAlertsConfirmed: jest.fn(),
}));

jest.mock('../../hooks/metrics/useConfirmationAlertMetrics', () => ({
  useConfirmationAlertMetrics: jest.fn(),
}));

jest.mock('../../hooks/alerts/useSecurityAlertResponse', () => ({
  useSecurityAlertResponse: jest.fn(() => ({
    securityAlertResponse: undefined,
  })),
}));

jest.mock('../../hooks/pay/useTransactionPayData');

jest.mock('../../hooks/pay/useIsTransactionPayAmountStale');

jest.mock('../../hooks/ui/useFullScreenConfirmation', () => ({
  useFullScreenConfirmation: jest.fn(() => ({
    isFullScreenConfirmation: true,
  })),
}));

jest.mock('../../hooks/gas/useIsGaslessLoading', () => ({
  useIsGaslessLoading: jest.fn(() => ({
    isGaslessLoading: false,
  })),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../../util/navigation/navUtils'),
  useParams: jest.fn(() => ({})),
}));

const mockTrackAlertMetrics = jest.fn();

(useConfirmationAlertMetrics as jest.Mock).mockReturnValue({
  trackAlertMetrics: mockTrackAlertMetrics,
});

const ALERT_MESSAGE_MOCK = 'This is a test alert message.';
const ALERT_DETAILS_MOCK = ['Detail 1', 'Detail 2'];
const mockAlerts = [
  {
    key: 'alert1',
    title: 'Test Alert',
    message: ALERT_MESSAGE_MOCK,
    severity: Severity.Warning,
    alertDetails: ALERT_DETAILS_MOCK,
  },
];

describe('Footer', () => {
  const MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE =
    TransactionType.membershipSubscription;
  const mockUseConfirmationContext = jest.mocked(useConfirmationContext);
  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayLoading,
  );
  const useIsTransactionPaySubmitReadyMock = jest.mocked(
    useIsTransactionPaySubmitReady,
  );
  const useIsTransactionPayAmountStaleMock = jest.mocked(
    useIsTransactionPayAmountStale,
  );
  const useIsGaslessLoadingMock = jest.mocked(useIsGaslessLoading);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useParams).mockReturnValue({});

    mockUseConfirmationContext.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError: undefined,
      isFooterVisible: true,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: false,
      isTransactionValueUpdating: false,
      setHeadlessBuyError: jest.fn(),
      setIsFooterVisible: jest.fn(),
      pendingFiatAmount: undefined,
      setPendingFiatAmount: jest.fn(),
      setIsConfirmationSubmitting: jest.fn(),
      setIsHeadlessBuyInProgress: jest.fn(),
      setIsTransactionDataUpdating: jest.fn(),
      setIsTransactionValueUpdating: jest.fn(),
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: jest.fn(),
    });

    (useAlerts as jest.Mock).mockReturnValue({
      fieldAlerts: [],
      hasDangerAlerts: false,
      setAlertConfirmed: jest.fn(),
    });

    (useAlertsConfirmed as jest.Mock).mockReturnValue({
      hasUnconfirmedDangerAlerts: false,
    });

    useIsTransactionPayLoadingMock.mockReturnValue(false);
    useIsTransactionPaySubmitReadyMock.mockReturnValue(true);
    useIsTransactionPayAmountStaleMock.mockReturnValue(false);
    useIsGaslessLoadingMock.mockReturnValue({ isGaslessLoading: false });
  });

  it('should render correctly', () => {
    const { getByText, getAllByRole } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });
    expect(getByText('Cancel')).toBeDefined();
    expect(getByText('Confirm')).toBeDefined();
    expect(getAllByRole('button')).toHaveLength(2);
  });

  it('should call onConfirm when confirm button is clicked', async () => {
    const { getByText } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });
    fireEvent.press(getByText('Confirm'));
    await waitFor(() => {
      expect(mockConfirmSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('should call onReject when cancel button is clicked', async () => {
    const { getByText } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });
    fireEvent.press(getByText('Cancel'));
    await waitFor(() => {
      expect(mockRejectSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('renders confirm button text "Confirm" even if QR signing is in progress', () => {
    jest.spyOn(QRHardwareHook, 'useQRHardwareContext').mockReturnValue({
      isSigningQRObject: true,
    } as QRHardwareHook.QRHardwareContextType);
    const { getByText } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });
    expect(getByText('Confirm')).toBeTruthy();
  });

  it('confirm button is disabled if `needsCameraPermission` is true', () => {
    jest.spyOn(QRHardwareHook, 'useQRHardwareContext').mockReturnValue({
      needsCameraPermission: true,
    } as unknown as QRHardwareHook.QRHardwareContextType);
    const { getByTestId } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });
    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('opens Terms of Use URL when terms link is pressed', () => {
    const { getByTestId } = renderWithProvider(<Footer />, {
      state: stakingDepositConfirmationState,
    });

    fireEvent.press(
      getByTestId(ConfirmationFooterSelectorIDs.STAKING_TERMS_OF_USE_BUTTON),
    );
    expect(Linking.openURL).toHaveBeenCalledWith(
      AppConstants.URLS.TERMS_OF_USE,
    );
  });

  it('opens Risk Disclosure URL when risk disclosure link is pressed', () => {
    const { getByTestId } = renderWithProvider(<Footer />, {
      state: stakingDepositConfirmationState,
    });

    fireEvent.press(
      getByTestId(ConfirmationFooterSelectorIDs.STAKING_RISK_DISCLOSURE_BUTTON),
    );
    expect(Linking.openURL).toHaveBeenCalledWith(
      AppConstants.URLS.STAKING_RISK_DISCLOSURE,
    );
  });

  it('disables confirm button if there is a blocker alert', () => {
    (useAlerts as jest.Mock).mockReturnValue({
      hasBlockingAlerts: true,
    });
    const { getByTestId } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });
    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('disables confirm button if isTransactionValueUpdating', () => {
    mockUseConfirmationContext.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError: undefined,
      isFooterVisible: true,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: true,
      isTransactionValueUpdating: true,
      setHeadlessBuyError: jest.fn(),
      setIsFooterVisible: jest.fn(),
      pendingFiatAmount: undefined,
      setPendingFiatAmount: jest.fn(),
      setIsConfirmationSubmitting: jest.fn(),
      setIsHeadlessBuyInProgress: jest.fn(),
      setIsTransactionDataUpdating: jest.fn(),
      setIsTransactionValueUpdating: jest.fn(),
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: jest.fn(),
    });
    const { getByTestId } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });
    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('disables confirm button if transaction pay is loading', () => {
    useIsTransactionPayLoadingMock.mockReturnValue(true);
    useIsGaslessLoadingMock.mockReturnValue({ isGaslessLoading: false });
    const state = merge(
      {},
      simpleSendTransactionControllerMock,
      transactionApprovalControllerMock,
      emptySignatureControllerMock,
      { securityAlerts: { alerts: {} } },
    );

    const { getByTestId } = renderWithProvider(<Footer />, {
      state,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('disables confirm button if gasless support is loading', () => {
    useIsTransactionPayLoadingMock.mockReturnValue(false);
    useIsGaslessLoadingMock.mockReturnValue({ isGaslessLoading: true });
    const state = merge(
      {},
      simpleSendTransactionControllerMock,
      transactionApprovalControllerMock,
      emptySignatureControllerMock,
      { securityAlerts: { alerts: {} } },
    );

    const { getByTestId } = renderWithProvider(<Footer />, {
      state,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('disables confirm button when pay amount is stale for an MM Pay transaction', () => {
    useIsTransactionPayAmountStaleMock.mockReturnValue(true);

    const musdClaimConfirmation = {
      chainId: '0x1',
      id: 'musd-claim-id',
      networkClientId: 'mainnet',
      origin: 'metamask',
      txParams: {
        from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
        to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
        value: '0x0',
      },
      type: TransactionType.musdClaim,
    } as unknown as TransactionMeta;

    const { getByTestId } = renderWithProvider(<Footer />, {
      state: getAppStateForConfirmation(musdClaimConfirmation),
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('keeps confirm button enabled when pay amount is stale for a non-MM Pay transaction', () => {
    useIsTransactionPayAmountStaleMock.mockReturnValue(true);

    const { getByTestId } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).not.toBeDisabled();
  });

  it('disables confirm button when a predict deposit is not submit-ready', () => {
    useIsTransactionPaySubmitReadyMock.mockReturnValue(false);

    const predictDepositConfirmation = {
      chainId: '0x89',
      id: 'predict-deposit-id',
      networkClientId: 'polygon',
      origin: 'metamask',
      txParams: {
        from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
        to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
        value: '0x0',
      },
      type: TransactionType.predictDeposit,
    } as unknown as TransactionMeta;

    const { getByTestId } = renderWithProvider(<Footer />, {
      state: getAppStateForConfirmation(predictDepositConfirmation),
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('keeps confirm button enabled when a predict deposit is submit-ready', () => {
    useIsTransactionPaySubmitReadyMock.mockReturnValue(true);

    const predictDepositConfirmation = {
      chainId: '0x89',
      id: 'predict-deposit-id',
      networkClientId: 'polygon',
      origin: 'metamask',
      txParams: {
        from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
        to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
        value: '0x0',
      },
      type: TransactionType.predictDeposit,
    } as unknown as TransactionMeta;

    const { getByTestId } = renderWithProvider(<Footer />, {
      state: getAppStateForConfirmation(predictDepositConfirmation),
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).not.toBeDisabled();
  });

  it('does not gate confirm on pay submit readiness for non-pay-token transactions', () => {
    useIsTransactionPaySubmitReadyMock.mockReturnValue(false);

    const { getByTestId } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).not.toBeDisabled();
  });

  it.each([
    TransactionType.moneyAccountDeposit,
    MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
  ])('hides footer by default for %s transaction type', (transactionType) => {
    mockUseConfirmationContext.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError: undefined,
      isFooterVisible: undefined,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: false,
      isTransactionValueUpdating: false,
      setHeadlessBuyError: jest.fn(),
      setIsFooterVisible: jest.fn(),
      pendingFiatAmount: undefined,
      setPendingFiatAmount: jest.fn(),
      setIsConfirmationSubmitting: jest.fn(),
      setIsHeadlessBuyInProgress: jest.fn(),
      setIsTransactionDataUpdating: jest.fn(),
      setIsTransactionValueUpdating: jest.fn(),
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: jest.fn(),
    });

    const moneyAccountDepositConfirmation = {
      chainId: '0x89',
      id: 'money-account-deposit-id',
      networkClientId: 'polygon',
      origin: 'metamask',
      txParams: {
        from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
        to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
        value: '0x0',
      },
      type: transactionType,
    } as unknown as TransactionMeta;

    const { queryByTestId } = renderWithProvider(<Footer />, {
      state: getAppStateForConfirmation(moneyAccountDepositConfirmation),
    });

    expect(
      queryByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeNull();
  });

  it('hides footer by default for moneyAccountWithdraw transaction type', () => {
    mockUseConfirmationContext.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError: undefined,
      isFooterVisible: undefined,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: false,
      isTransactionValueUpdating: false,
      setHeadlessBuyError: jest.fn(),
      setIsFooterVisible: jest.fn(),
      pendingFiatAmount: undefined,
      setPendingFiatAmount: jest.fn(),
      setIsConfirmationSubmitting: jest.fn(),
      setIsHeadlessBuyInProgress: jest.fn(),
      setIsTransactionDataUpdating: jest.fn(),
      setIsTransactionValueUpdating: jest.fn(),
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: jest.fn(),
    });

    const moneyAccountWithdrawConfirmation = {
      chainId: '0x89',
      id: 'money-account-withdraw-id',
      networkClientId: 'polygon',
      origin: 'metamask',
      txParams: {
        from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
        to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
        value: '0x0',
      },
      type: TransactionType.moneyAccountWithdraw,
    } as unknown as TransactionMeta;

    const { queryByTestId } = renderWithProvider(<Footer />, {
      state: getAppStateForConfirmation(moneyAccountWithdrawConfirmation),
    });

    expect(
      queryByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeNull();
  });

  it('hides footer by default for a token transfer launched from the PredictNext deposit', () => {
    jest.mocked(useParams).mockReturnValue({
      launchedFrom: ConfirmationLaunchSource.PredictNextDeposit,
    });
    mockUseConfirmationContext.mockReturnValue({
      ...mockUseConfirmationContext(),
      isFooterVisible: undefined,
    });
    const tokenTransferConfirmation = {
      chainId: '0x2105',
      id: 'predict-next-deposit-footer-id',
      networkClientId: 'base-mainnet',
      origin: 'metamask',
      txParams: {
        from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
        to: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        value: '0x0',
      },
      type: TransactionType.tokenMethodTransfer,
    } as unknown as TransactionMeta;

    const { queryByTestId } = renderWithProvider(<Footer />, {
      state: getAppStateForConfirmation(tokenTransferConfirmation),
    });

    expect(
      queryByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeNull();
  });

  it('shows footer for a token transfer opened from anywhere else', () => {
    mockUseConfirmationContext.mockReturnValue({
      ...mockUseConfirmationContext(),
      isFooterVisible: undefined,
    });
    const tokenTransferConfirmation = {
      chainId: '0x2105',
      id: 'token-transfer-footer-id',
      networkClientId: 'base-mainnet',
      origin: 'metamask',
      txParams: {
        from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
        to: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        value: '0x0',
      },
      type: TransactionType.tokenMethodTransfer,
    } as unknown as TransactionMeta;

    const { getByTestId } = renderWithProvider(<Footer />, {
      state: getAppStateForConfirmation(tokenTransferConfirmation),
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeOnTheScreen();
  });

  it('hides footer when isFooterVisible is false', () => {
    mockUseConfirmationContext.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError: undefined,
      isFooterVisible: false,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: false,
      isTransactionValueUpdating: false,
      setHeadlessBuyError: jest.fn(),
      setIsFooterVisible: jest.fn(),
      pendingFiatAmount: undefined,
      setPendingFiatAmount: jest.fn(),
      setIsConfirmationSubmitting: jest.fn(),
      setIsHeadlessBuyInProgress: jest.fn(),
      setIsTransactionDataUpdating: jest.fn(),
      setIsTransactionValueUpdating: jest.fn(),
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: jest.fn(),
    });

    const { queryByTestId } = renderWithProvider(<Footer />, {
      state: personalSignatureConfirmationState,
    });

    expect(
      queryByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeNull();
  });

  describe('Confirm Alert Modal', () => {
    const baseMockUseAlerts = {
      alertKey: '',
      alerts: mockAlerts,
      fieldAlerts: mockAlerts,
      hideAlertModal: jest.fn(),
      showAlertModal: jest.fn(),
      alertModalVisible: true,
      setAlertKey: jest.fn(),
      hasDangerAlerts: true,
      isAlertConfirmed: jest.fn().mockReturnValue(false),
      setAlertConfirmed: jest.fn(),
      unconfirmedDangerAlerts: [],
      unconfirmedFieldDangerAlerts: [],
      hasUnconfirmedDangerAlerts: false,
      hasUnconfirmedFieldDangerAlerts: false,
      generalAlerts: [],
    };

    beforeEach(() => {
      (useAlerts as jest.Mock).mockReturnValue(baseMockUseAlerts);
      jest.clearAllMocks();
    });

    it('renders ConfirmAlertModal when there is a danger alert', async () => {
      const { getByText, getByTestId } = renderWithProvider(<Footer />, {
        state: personalSignatureConfirmationState,
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      expect(getByTestId('confirm-alert-checkbox')).toBeDefined();
      expect(getByText('High-risk request')).toBeDefined();
      expect(
        getByText(
          'We suggest you reject this request. If you continue, you might put your assets at risk.',
        ),
      ).toBeDefined();
    });

    it('rejects approval request', async () => {
      const { getByTestId } = renderWithProvider(<Footer />, {
        state: personalSignatureConfirmationState,
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      expect(getByTestId('confirm-alert-checkbox')).toBeDefined();

      await act(async () => {
        fireEvent.press(getByTestId('confirm-alert-cancel-button'));
      });

      expect(mockRejectSpy).toHaveBeenCalledTimes(1);
    });

    it('calls onHandleConfirm when confirm approval', async () => {
      const { getByTestId } = renderWithProvider(<Footer />, {
        state: personalSignatureConfirmationState,
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      await act(async () => {
        fireEvent.press(getByTestId('confirm-alert-checkbox'));
      });

      await act(async () => {
        fireEvent.press(getByTestId('confirm-alert-confirm-button'));
      });

      expect(mockConfirmSpy).toHaveBeenCalledTimes(1);
    });

    it.each([
      { fieldAlertsCount: 2, expectedText: 'Review alerts' },
      { fieldAlertsCount: 1, expectedText: 'Review alert' },
    ])(
      'renders button label "$expectedText" when there are $fieldAlertsCount field alerts',
      async ({ fieldAlertsCount, expectedText }) => {
        const fieldAlerts = Array(fieldAlertsCount).fill(mockAlerts[0]);

        (useAlerts as jest.Mock).mockReturnValue({
          ...baseMockUseAlerts,
          fieldAlerts,
          hasUnconfirmedDangerAlerts: true,
        });

        const { getByText } = renderWithProvider(<Footer />, {
          state: personalSignatureConfirmationState,
        });

        expect(getByText(expectedText)).toBeDefined();
      },
    );

    // Alert metrics are owned by `ConfirmationAlertMetrics`, mounted inside
    // `ConfirmationAlerts`. The footer must not track them: it renders `null`
    // for every type in HIDE_FOOTER_BY_DEFAULT_TYPES, which silently dropped
    // alert metrics for those flows while this effect lived here.
    it('does not track alert metrics', () => {
      renderWithProvider(<Footer />, {
        state: personalSignatureConfirmationState,
      });
      expect(mockTrackAlertMetrics).not.toHaveBeenCalled();
    });

    it('renders standard button label even if alerts if quotes loading', async () => {
      (useAlerts as jest.Mock).mockReturnValue({
        ...baseMockUseAlerts,
        hasUnconfirmedDangerAlerts: true,
      });

      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const { getByText } = renderWithProvider(<Footer />, {
        state: merge(
          {},
          simpleSendTransactionControllerMock,
          transactionApprovalControllerMock,
          emptySignatureControllerMock,
          { securityAlerts: { alerts: {} } },
        ),
      });

      expect(getByText('Confirm')).toBeDefined();
    });
  });

  describe('Scam Questionnaire branch', () => {
    const useSecurityAlertResponseMock = jest.mocked(useSecurityAlertResponse);

    const sendTxState = () =>
      merge(
        {},
        simpleSendTransactionControllerMock,
        transactionApprovalControllerMock,
        emptySignatureControllerMock,
        { securityAlerts: { alerts: {} } },
        {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  [SCAM_QUESTIONNAIRE_FLAG_KEY]: { name: 'treatment' },
                },
                cacheTimestamp: 0,
              },
            },
          },
        },
      );

    beforeEach(() => {
      (useAlerts as jest.Mock).mockReturnValue({
        fieldAlerts: [],
        generalAlerts: [],
        hasDangerAlerts: false,
      });
    });

    it('renders the questionnaire instead of ConfirmAlertModal when isMMSendReq + Malicious are both true', async () => {
      useSecurityAlertResponseMock.mockReturnValue({
        securityAlertResponse: { result_type: ResultType.Malicious } as never,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(<Footer />, {
        state: sendTxState(),
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      expect(getByTestId('scam-questionnaire-modal')).toBeDefined();
      expect(queryByTestId('confirm-alert-modal')).toBeNull();
      expect(mockConfirmSpy).not.toHaveBeenCalled();
    });

    it('does not render the questionnaire when the PPOM verdict is not Malicious', async () => {
      useSecurityAlertResponseMock.mockReturnValue({
        securityAlertResponse: { result_type: ResultType.Warning } as never,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(<Footer />, {
        state: sendTxState(),
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      expect(queryByTestId('scam-questionnaire-modal')).toBeNull();
      expect(mockConfirmSpy).toHaveBeenCalledTimes(1);
    });

    it('does not render the questionnaire when the transaction is not a user-initiated send', async () => {
      useSecurityAlertResponseMock.mockReturnValue({
        securityAlertResponse: { result_type: ResultType.Malicious } as never,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(<Footer />, {
        // personalSignatureConfirmationState is not a simpleSend, so isMMSendReq is false
        state: personalSignatureConfirmationState,
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      expect(queryByTestId('scam-questionnaire-modal')).toBeNull();
    });

    it('returns the user to the confirm screen without submitting when the questionnaire is passed cleanly', async () => {
      const setAlertConfirmed = jest.fn();
      (useAlerts as jest.Mock).mockReturnValue({
        fieldAlerts: [],
        generalAlerts: [],
        hasDangerAlerts: true,
        hasUnconfirmedDangerAlerts: true,
        setAlertConfirmed,
      });
      useSecurityAlertResponseMock.mockReturnValue({
        securityAlertResponse: { result_type: ResultType.Malicious } as never,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(<Footer />, {
        state: sendTxState(),
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      // Answer all three questions with non-red-flag options → clean pass.
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-option-q1_no'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-continue'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-option-q2_goods'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-continue'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-option-q3_no'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-continue'));
      });

      // Questionnaire closes, the blockaid alert is acknowledged, and the tx is
      // NOT submitted — the user is back on the confirm screen.
      expect(queryByTestId('scam-questionnaire-modal')).toBeNull();
      expect(setAlertConfirmed).toHaveBeenCalledWith(AlertKeys.Blockaid, true);
      expect(mockConfirmSpy).not.toHaveBeenCalled();
    });

    it('skips the danger-alert checkbox modal and submits on the next confirm after the questionnaire is completed', async () => {
      (useAlerts as jest.Mock).mockReturnValue({
        fieldAlerts: [],
        generalAlerts: [],
        hasDangerAlerts: true,
        hasUnconfirmedDangerAlerts: true,
        setAlertConfirmed: jest.fn(),
      });
      useSecurityAlertResponseMock.mockReturnValue({
        securityAlertResponse: { result_type: ResultType.Malicious } as never,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(<Footer />, {
        state: sendTxState(),
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-option-q1_no'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-continue'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-option-q2_goods'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-continue'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-option-q3_no'));
      });
      await act(async () => {
        fireEvent.press(getByTestId('scam-questionnaire-continue'));
      });

      // Second confirm tap: questionnaire already done, so neither it nor the
      // checkbox modal should reappear — the tx submits directly.
      await act(async () => {
        fireEvent.press(
          getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
        );
      });

      expect(queryByTestId('scam-questionnaire-modal')).toBeNull();
      expect(queryByTestId('confirm-alert-modal')).toBeNull();
      expect(mockConfirmSpy).toHaveBeenCalledTimes(1);
    });
  });
});
