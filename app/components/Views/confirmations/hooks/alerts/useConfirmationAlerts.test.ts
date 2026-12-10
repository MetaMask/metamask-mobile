import useConfirmationAlerts from './useConfirmationAlerts';
import useBlockaidAlerts from './useBlockaidAlerts';
import useDomainMismatchAlerts from './useDomainMismatchAlerts';
import { Alert, Severity } from '../../types/alerts';
import { AlertKeys } from '../../constants/alerts';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import {
  getAppStateForConfirmation,
  siweSignatureConfirmationState,
  upgradeAccountConfirmation,
} from '../../../../../util/test/confirm-data-helpers';
import { useInsufficientBalanceAlert } from './useInsufficientBalanceAlert';
import { useAccountTypeUpgrade } from './useAccountTypeUpgrade';
import { useBatchedUnusedApprovalsAlert } from './useBatchedUnusedApprovalsAlert';
import { useSignedOrSubmittedAlert } from './useSignedOrSubmittedAlert';
import { usePendingTransactionAlert } from './usePendingTransactionAlert';
import { useInsufficientPayTokenBalanceAlert } from './useInsufficientPayTokenBalanceAlert';
import { useNoPayTokenQuotesAlert } from './useNoPayTokenQuotesAlert';
import { useFiatBuyLimitAlert } from './useFiatBuyLimitAlert';
import { useTransactionDepositLimitAlert } from './useTransactionDepositLimitAlert';
import { useLighterDepositMinimumAlert } from './useLighterDepositMinimumAlert';
import { useLighterWithdrawMinimumAlert } from './useLighterWithdrawMinimumAlert';
import { useLighterReceiveMinimumAlert } from './useLighterReceiveMinimumAlert';
import { useBurnAddressAlert } from './useBurnAddressAlert';
import { useTokenTrustSignalAlerts } from './useTokenTrustSignalAlerts';
import { useAddressTrustSignalAlerts } from './useAddressTrustSignalAlerts';
import { useOriginTrustSignalAlerts } from './useOriginTrustSignalAlerts';
import { useGasEstimateFailedAlert } from './useGasEstimateFailedAlert';
import { useGasLimitBelowMinimumAlert } from './useGasLimitBelowMinimumAlert';
import { useGasSponsorshipWarningAlert } from './useGasSponsorshipWarningAlert';
import { useFirstTimeInteractionAlert } from './useFirstTimeInteractionAlert';
import { useHeadlessBuyErrorAlert } from './useHeadlessBuyErrorAlert';
import { useTokenContractAlert } from './useTokenContractAlert';
import { useAddressPoisoningAlert } from './useAddressPoisoningAlert';
import { useAccountNoFundsAlert } from './useAccountNoFundsAlert';
import { useMMPayHardwareAccountAlert } from './useMMPayHardwareAccountAlert';
import { useSuggestedGasFeeHighAlert } from './useSuggestedGasFeeHighAlert';
import { useLighterAccountLookupAlert } from './useLighterAccountLookupAlert';
import { usePredictDepositConfirmation } from '../../../../UI/PredictNext';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useWatchOnlyAccountAlert } from './useWatchOnlyAccountAlert';

jest.mock('../../../../UI/PredictNext', () => ({
  usePredictDepositConfirmation: jest.fn(),
}));
jest.mock('../../context/confirmation-context');

jest.mock('./useBlockaidAlerts');
jest.mock('./useGasEstimateFailedAlert');
jest.mock('./useGasLimitBelowMinimumAlert');
jest.mock('./useGasSponsorshipWarningAlert');
jest.mock('./useDomainMismatchAlerts');
jest.mock('./useInsufficientBalanceAlert');
jest.mock('./useAccountTypeUpgrade');
jest.mock('./useSignedOrSubmittedAlert');
jest.mock('./usePendingTransactionAlert');
jest.mock('./useBatchedUnusedApprovalsAlert');
jest.mock('./useInsufficientPayTokenBalanceAlert');
jest.mock('./useNoPayTokenQuotesAlert');
jest.mock('./useFiatBuyLimitAlert');
jest.mock('./useTransactionDepositLimitAlert');
jest.mock('./useLighterDepositMinimumAlert');
jest.mock('./useLighterWithdrawMinimumAlert');
jest.mock('./useLighterReceiveMinimumAlert');
jest.mock('./useBurnAddressAlert');
jest.mock('./useTokenTrustSignalAlerts');
jest.mock('./useAddressTrustSignalAlerts');
jest.mock('./useOriginTrustSignalAlerts');
jest.mock('./useFirstTimeInteractionAlert');
jest.mock('./useHeadlessBuyErrorAlert');
jest.mock('./useTokenContractAlert');
jest.mock('./useAddressPoisoningAlert');
jest.mock('./useAccountNoFundsAlert');
jest.mock('./useMMPayHardwareAccountAlert');
jest.mock('./useSuggestedGasFeeHighAlert');
jest.mock('./useLighterAccountLookupAlert');
jest.mock('./useWatchOnlyAccountAlert');

describe('useConfirmationAlerts', () => {
  const ALERT_MESSAGE_MOCK = 'This is a test alert message.';
  const ALERT_DETAILS_MOCK = ['Detail 1', 'Detail 2'];
  const mockBlockaidAlerts: Alert[] = [
    {
      key: 'alert1',
      title: 'Test Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Warning,
      alertDetails: ALERT_DETAILS_MOCK,
    },
  ];
  const mockGasLimitBelowMinimumAlert: Alert[] = [
    {
      key: 'gasLimitBelowMinimum',
      title: 'Low gas limit',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Warning,
      isBlocking: true,
    },
  ];
  const mockDomainMisMatchAlerts: Alert[] = [
    {
      key: 'domainMismatchAlert',
      title: 'Test Domain Mismatch Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
      alertDetails: ALERT_DETAILS_MOCK,
    },
  ];

  const mockUpgradeAccountAlert = [
    {
      field: 'accountTypeUpgrade',
      key: 'accountTypeUpgrade',
      severity: 'info',
      title: 'Updating your account',
    },
  ];

  const mockInsufficientBalanceAlert: Alert[] = [
    {
      key: 'insufficientBalanceAlert',
      title: 'Test Insufficient Balance Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
      alertDetails: ALERT_DETAILS_MOCK,
    },
  ];

  const mockSignedOrSubmittedAlert: Alert[] = [
    {
      key: 'signedOrSubmittedAlert',
      title: 'Test Signed or Submitted Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
    },
  ];

  const mockPendingTransactionAlert: Alert[] = [
    {
      key: 'pendingTransactionAlert',
      title: 'Test Pending Transaction Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Warning,
    },
  ];

  const mockBatchedUnusedApprovalsAlert: Alert[] = [
    {
      key: 'BatchedUnusedApprovalsAlert',
      title: 'Test Batched UnusedApprovals Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
    },
  ];

  const mockInsufficientPayTokenBalanceAlert: Alert[] = [
    {
      key: 'InsufficientPayTokenBalance',
      title: 'Test Insufficient Pay Token Balance Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
    },
  ];

  const mockNoPayTokenQuotesAlert: Alert[] = [
    {
      key: 'NoPayTokenQuotesAlert',
      title: 'Test No Pay Token Quotes Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Warning,
    },
  ];

  const mockBurnAddressAlert: Alert[] = [
    {
      key: 'BurnAddressAlert',
      title: 'Test Burn Address Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
    },
  ];

  const mockTokenTrustSignalAlerts: Alert[] = [
    {
      key: 'TokenTrustSignalAlert',
      title: 'Test Token Trust Signal Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
    },
  ];

  const mockAddressPoisoningAlert: Alert[] = [
    {
      key: 'AddressPoisoningAlert',
      title: 'Test Address Poisoning Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
    },
  ];

  const mockOriginTrustSignalAlerts: Alert[] = [
    {
      key: 'OriginTrustSignalAlert',
      title: 'Test Origin Trust Signal Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
    },
  ];
  const mockAddressTrustSignalAlerts: Alert[] = [
    {
      key: 'AddressTrustSignalAlert',
      title: 'Test Address Trust Signal Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Danger,
    },
  ];
  const mockTokenContractAlert: Alert[] = [
    {
      key: 'TokenContractAlert',
      title: 'Test Token Contract Alert',
      message: ALERT_MESSAGE_MOCK,
      severity: Severity.Warning,
    },
  ];
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(usePredictDepositConfirmation)
      .mockReturnValue({ isPredictDeposit: false });
    jest.mocked(useConfirmationContext).mockReturnValue({
      pendingFiatAmount: '0.50',
    } as ReturnType<typeof useConfirmationContext>);
    (useBlockaidAlerts as jest.Mock).mockReturnValue([]);
    (useDomainMismatchAlerts as jest.Mock).mockReturnValue([]);
    (useGasEstimateFailedAlert as jest.Mock).mockReturnValue([]);
    (useGasLimitBelowMinimumAlert as jest.Mock).mockReturnValue([]);
    (useGasSponsorshipWarningAlert as jest.Mock).mockReturnValue([]);
    (useInsufficientBalanceAlert as jest.Mock).mockReturnValue([]);
    (useAccountTypeUpgrade as jest.Mock).mockReturnValue([]);
    (useSignedOrSubmittedAlert as jest.Mock).mockReturnValue([]);
    (usePendingTransactionAlert as jest.Mock).mockReturnValue([]);
    (useBatchedUnusedApprovalsAlert as jest.Mock).mockReturnValue([]);
    (useInsufficientPayTokenBalanceAlert as jest.Mock).mockReturnValue([]);
    (useNoPayTokenQuotesAlert as jest.Mock).mockReturnValue([]);
    (useFiatBuyLimitAlert as jest.Mock).mockReturnValue([]);
    (useTransactionDepositLimitAlert as jest.Mock).mockReturnValue([]);
    (useLighterDepositMinimumAlert as jest.Mock).mockReturnValue([]);
    (useLighterWithdrawMinimumAlert as jest.Mock).mockReturnValue([]);
    (useLighterReceiveMinimumAlert as jest.Mock).mockReturnValue([]);
    (useBurnAddressAlert as jest.Mock).mockReturnValue([]);
    (useTokenTrustSignalAlerts as jest.Mock).mockReturnValue([]);
    (useAddressTrustSignalAlerts as jest.Mock).mockReturnValue([]);
    (useOriginTrustSignalAlerts as jest.Mock).mockReturnValue([]);
    (useFirstTimeInteractionAlert as jest.Mock).mockReturnValue([]);
    (useHeadlessBuyErrorAlert as jest.Mock).mockReturnValue([]);
    (useTokenContractAlert as jest.Mock).mockReturnValue([]);
    (useAddressPoisoningAlert as jest.Mock).mockReturnValue([]);
    (useAccountNoFundsAlert as jest.Mock).mockReturnValue([]);
    (useMMPayHardwareAccountAlert as jest.Mock).mockReturnValue([]);
    (useSuggestedGasFeeHighAlert as jest.Mock).mockReturnValue([]);
    (useLighterAccountLookupAlert as jest.Mock).mockReturnValue([]);
    (useWatchOnlyAccountAlert as jest.Mock).mockReturnValue([]);
  });

  it('returns empty array if no alerts', () => {
    const { result } = renderHookWithProvider(() => useConfirmationAlerts());
    expect(result.current).toEqual([]);
  });

  it('registers all three deposit blockers alongside the fiat amount limit', () => {
    jest.mocked(usePredictDepositConfirmation).mockReturnValue({
      isPredictDeposit: true,
      isAccountSupported: false,
      minimumAmountUsd: 1,
      submit: 'expiring',
      depositToken: {
        chainId: '0x2105',
        tokenAddress: '0x1',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      },
    });
    jest.mocked(useFiatBuyLimitAlert).mockReturnValue([
      {
        key: AlertKeys.FiatBuyAmountLimit,
        severity: Severity.Danger,
        isBlocking: true,
        message: 'Fiat limit',
      },
    ]);

    const { result } = renderHookWithProvider(() => useConfirmationAlerts());

    expect(
      result.current.filter((item) => item.isBlocking).map((item) => item.key),
    ).toEqual([
      AlertKeys.FiatBuyAmountLimit,
      AlertKeys.PredictDepositAccountUnsupported,
      AlertKeys.PredictDepositMinimum,
      AlertKeys.PredictDepositPlanExpiring,
    ]);
  });

  it('returns blockaid alerts', () => {
    (useBlockaidAlerts as jest.Mock).mockReturnValue(mockBlockaidAlerts);
    const { result } = renderHookWithProvider(() => useConfirmationAlerts(), {
      state: siweSignatureConfirmationState,
    });
    expect(result.current).toEqual(mockBlockaidAlerts);
  });

  it('returns gas limit below minimum alerts', () => {
    (useGasLimitBelowMinimumAlert as jest.Mock).mockReturnValue(
      mockGasLimitBelowMinimumAlert,
    );
    const { result } = renderHookWithProvider(() => useConfirmationAlerts());

    expect(result.current).toEqual(mockGasLimitBelowMinimumAlert);
  });

  it('returns suggested gas fee high alerts', () => {
    const mockSuggestedGasFeeHighAlert: Alert[] = [
      {
        key: 'suggestedGasFeeHigh',
        title: 'High site fee',
        message: ALERT_MESSAGE_MOCK,
        severity: Severity.Warning,
      },
    ];
    (useSuggestedGasFeeHighAlert as jest.Mock).mockReturnValue(
      mockSuggestedGasFeeHighAlert,
    );
    const { result } = renderHookWithProvider(() => useConfirmationAlerts());

    expect(result.current).toEqual(mockSuggestedGasFeeHighAlert);
  });

  it('returns domain mismatch alerts', () => {
    (useDomainMismatchAlerts as jest.Mock).mockReturnValue(
      mockDomainMisMatchAlerts,
    );
    const { result } = renderHookWithProvider(() => useConfirmationAlerts(), {
      state: siweSignatureConfirmationState,
    });
    expect(result.current).toEqual(mockDomainMisMatchAlerts);
  });

  it('returns upgrade account info', () => {
    (useAccountTypeUpgrade as jest.Mock).mockReturnValue(
      mockUpgradeAccountAlert,
    );
    const { result } = renderHookWithProvider(() => useConfirmationAlerts(), {
      state: getAppStateForConfirmation(upgradeAccountConfirmation),
    });
    expect(result.current).toEqual(mockUpgradeAccountAlert);
  });

  it('returns combined alerts when both blockaid and domain mismatch alerts are present', () => {
    (useBlockaidAlerts as jest.Mock).mockReturnValue(mockBlockaidAlerts);
    (useDomainMismatchAlerts as jest.Mock).mockReturnValue(
      mockDomainMisMatchAlerts,
    );
    (useInsufficientBalanceAlert as jest.Mock).mockReturnValue(
      mockInsufficientBalanceAlert,
    );
    (useAccountTypeUpgrade as jest.Mock).mockReturnValue(
      mockUpgradeAccountAlert,
    );
    (useSignedOrSubmittedAlert as jest.Mock).mockReturnValue(
      mockSignedOrSubmittedAlert,
    );
    (usePendingTransactionAlert as jest.Mock).mockReturnValue(
      mockPendingTransactionAlert,
    );
    (useBatchedUnusedApprovalsAlert as jest.Mock).mockReturnValue(
      mockBatchedUnusedApprovalsAlert,
    );
    (useInsufficientPayTokenBalanceAlert as jest.Mock).mockReturnValue(
      mockInsufficientPayTokenBalanceAlert,
    );
    (useNoPayTokenQuotesAlert as jest.Mock).mockReturnValue(
      mockNoPayTokenQuotesAlert,
    );
    (useBurnAddressAlert as jest.Mock).mockReturnValue(mockBurnAddressAlert);
    (useTokenTrustSignalAlerts as jest.Mock).mockReturnValue(
      mockTokenTrustSignalAlerts,
    );
    (useAddressPoisoningAlert as jest.Mock).mockReturnValue(
      mockAddressPoisoningAlert,
    );
    (useAddressTrustSignalAlerts as jest.Mock).mockReturnValue(
      mockAddressTrustSignalAlerts,
    );
    (useOriginTrustSignalAlerts as jest.Mock).mockReturnValue(
      mockOriginTrustSignalAlerts,
    );
    (useTokenContractAlert as jest.Mock).mockReturnValue(
      mockTokenContractAlert,
    );
    const { result } = renderHookWithProvider(() => useConfirmationAlerts(), {
      state: siweSignatureConfirmationState,
    });
    expect(result.current).toEqual([
      ...mockBlockaidAlerts,
      ...mockDomainMisMatchAlerts,
      ...mockInsufficientBalanceAlert,
      ...mockBatchedUnusedApprovalsAlert,
      ...mockPendingTransactionAlert,
      ...mockSignedOrSubmittedAlert,
      ...mockInsufficientPayTokenBalanceAlert,
      ...mockNoPayTokenQuotesAlert,
      ...mockBurnAddressAlert,
      ...mockTokenTrustSignalAlerts,
      ...mockAddressPoisoningAlert,
      ...mockTokenContractAlert,
      ...mockUpgradeAccountAlert,
      ...mockOriginTrustSignalAlerts,
      ...mockAddressTrustSignalAlerts,
    ]);
  });

  it('returns deposit limit alerts so the cap is captured in alert metrics', () => {
    const mockDepositLimitAlert: Alert[] = [
      {
        key: AlertKeys.DepositLimit,
        title: 'Max deposit: $100,000',
        message: 'Max deposit: $100,000',
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
    (useTransactionDepositLimitAlert as jest.Mock).mockReturnValue(
      mockDepositLimitAlert,
    );

    const { result } = renderHookWithProvider(() => useConfirmationAlerts());

    expect(result.current).toEqual(mockDepositLimitAlert);
  });

  it('returns the Lighter deposit minimum alert', () => {
    const mockLighterMinimumAlert: Alert[] = [
      {
        key: AlertKeys.FiatBuyAmountLimit,
        title: 'Amount out of range',
        message: 'Minimum purchase is $1',
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
    (useLighterDepositMinimumAlert as jest.Mock).mockReturnValue(
      mockLighterMinimumAlert,
    );

    const { result } = renderHookWithProvider(() => useConfirmationAlerts());

    expect(result.current).toEqual(mockLighterMinimumAlert);
  });

  it('returns the Lighter withdraw minimum alert', () => {
    const mockLighterWithdrawMinimumAlert: Alert[] = [
      {
        key: AlertKeys.FiatBuyAmountLimit,
        title: 'Amount out of range',
        message: 'Minimum withdrawal is $2.00',
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
    (useLighterWithdrawMinimumAlert as jest.Mock).mockReturnValue(
      mockLighterWithdrawMinimumAlert,
    );

    const { result } = renderHookWithProvider(() => useConfirmationAlerts());

    expect(result.current).toEqual(mockLighterWithdrawMinimumAlert);
  });

  it('returns the Lighter receive minimum alert', () => {
    const mockLighterReceiveMinimumAlert: Alert[] = [
      {
        key: AlertKeys.FiatBuyAmountLimit,
        title: 'Amount out of range',
        message:
          'This amount is below the minimum for this route. Enter a higher amount to continue.',
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
    (useLighterReceiveMinimumAlert as jest.Mock).mockReturnValue(
      mockLighterReceiveMinimumAlert,
    );

    const { result } = renderHookWithProvider(() => useConfirmationAlerts());

    expect(result.current).toEqual(mockLighterReceiveMinimumAlert);
  });

  it('places the Lighter account lookup alert before noPayTokenQuotesAlert', () => {
    const mockLookupAlert: Alert[] = [
      {
        key: AlertKeys.LighterAccountLookupFailed,
        message: 'Provider Lighter not available',
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
    (useLighterAccountLookupAlert as jest.Mock).mockReturnValue(
      mockLookupAlert,
    );
    (useNoPayTokenQuotesAlert as jest.Mock).mockReturnValue(
      mockNoPayTokenQuotesAlert,
    );

    const { result } = renderHookWithProvider(() => useConfirmationAlerts());

    expect(result.current).toEqual([
      ...mockLookupAlert,
      ...mockNoPayTokenQuotesAlert,
    ]);
  });

  it('includes the watch-only account alert for signatures', () => {
    const watchOnlyAlert = { key: AlertKeys.WatchOnlyAccount } as Alert;
    (useWatchOnlyAccountAlert as jest.Mock).mockReturnValue([watchOnlyAlert]);

    const { result } = renderHookWithProvider(() => useConfirmationAlerts(), {
      state: siweSignatureConfirmationState,
    });

    expect(result.current).toContain(watchOnlyAlert);
  });
});
