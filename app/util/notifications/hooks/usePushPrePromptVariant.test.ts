import { act, waitFor } from '@testing-library/react-native';
// eslint-disable-next-line import-x/no-namespace
import * as AnalyticsControllerSelectors from '../../../selectors/analyticsController';
// eslint-disable-next-line import-x/no-namespace
import * as NotificationSelectors from '../../../selectors/notifications';
// eslint-disable-next-line import-x/no-namespace
import * as OnboardingSelectors from '../../../selectors/onboarding';
// eslint-disable-next-line import-x/no-namespace
import * as SettingsSelectors from '../../../selectors/settings';
import {
  setCompletedOnboarding,
  setPendingSocialLoginMarketingConsentBackfill,
} from '../../../actions/onboarding';
import { setDataCollectionForMarketing } from '../../../actions/security';
import {
  clearPendingReferralCode,
  initialState as initialRewardsMoneyState,
  setReferralLinkPending,
} from '../../../reducers/rewardsMoney';
import { PUSH_PRE_PROMPT_SHOWN, TRUE } from '../../../constants/storage';
import storageWrapper from '../../../store/storage-wrapper';
import { renderHookWithProvider } from '../../test/renderWithProvider';
import { isNotificationsFeatureEnabled } from '../constants';
import { resolveNativePushPermissionStatus } from '../utils/push-notification-status';
import { usePushPrePromptVariant } from './usePushPrePromptVariant';
import { useIsHomeUnobstructed } from './useIsHomeUnobstructed';

jest.mock('../utils/push-notification-status', () => ({
  resolveNativePushPermissionStatus: jest.fn(),
}));

jest.mock('../constants', () => ({
  isNotificationsFeatureEnabled: jest.fn(),
}));

jest.mock('./useIsHomeUnobstructed', () => ({
  useIsHomeUnobstructed: jest.fn(),
}));

const mockResolveNativePushPermissionStatus = jest.mocked(
  resolveNativePushPermissionStatus,
);
const mockIsNotificationsFeatureEnabled = jest.mocked(
  isNotificationsFeatureEnabled,
);
const mockUseIsHomeUnobstructed = jest.mocked(useIsHomeUnobstructed);

const mockNativePushPermissionStatus = ({
  nativeOsPermissionEnabled = true,
  nativeOsPermissionPromptable = false,
}: {
  nativeOsPermissionEnabled?: boolean;
  nativeOsPermissionPromptable?: boolean;
} = {}) => {
  mockResolveNativePushPermissionStatus.mockResolvedValue({
    nativeOsPermissionEnabled,
    nativeOsPermissionPromptable,
  });
};

const arrangeStorage = (
  values: Partial<Record<string, string | null>> = {},
) => {
  jest.spyOn(storageWrapper, 'getItemSync').mockImplementation((key) => {
    if (key in values) {
      return values[key] ?? null;
    }
    return null;
  });
  jest.spyOn(storageWrapper, 'setItem').mockResolvedValue(undefined);
  jest.spyOn(storageWrapper, 'removeItem').mockResolvedValue(undefined);
};

const arrangeSelectors = ({
  completedOnboarding = true,
  isFeatureFlagOn = true,
  isBasicFunctionalityEnabled = true,
  isMetaMetricsEnabled = true,
}: {
  completedOnboarding?: boolean;
  isFeatureFlagOn?: boolean;
  isBasicFunctionalityEnabled?: boolean;
  isMetaMetricsEnabled?: boolean;
} = {}) => {
  jest
    .spyOn(OnboardingSelectors, 'selectCompletedOnboarding')
    .mockReturnValue(completedOnboarding);
  jest
    .spyOn(
      NotificationSelectors,
      'getIsNotificationEnabledByDefaultFeatureFlag',
    )
    .mockReturnValue(isFeatureFlagOn);
  jest
    .spyOn(SettingsSelectors, 'selectBasicFunctionalityEnabled')
    .mockReturnValue(isBasicFunctionalityEnabled);
  jest
    .spyOn(AnalyticsControllerSelectors, 'selectAnalyticsEnabled')
    .mockReturnValue(isMetaMetricsEnabled);
};

const renderUsePushPrePromptVariant = ({
  completedOnboarding = true,
  hasMarketingConsent = false,
  previouslyEnabled = false,
  pendingSocialLoginMarketingConsentBackfill = null,
  pendingReferralCode = null,
  isReferralLinkPending = false,
}: {
  completedOnboarding?: boolean;
  hasMarketingConsent?: boolean;
  previouslyEnabled?: boolean;
  pendingSocialLoginMarketingConsentBackfill?: string | null;
  pendingReferralCode?: string | null;
  isReferralLinkPending?: boolean;
} = {}) =>
  renderHookWithProvider(() => usePushPrePromptVariant(), {
    state: {
      engine: {
        backgroundState: {
          NotificationServicesController: {
            isMetamaskNotificationsFeatureSeen: previouslyEnabled,
            isNotificationServicesEnabled: false,
          },
        },
      },
      onboarding: {
        completedOnboarding,
        pendingSocialLoginMarketingConsentBackfill,
      },
      security: {
        dataCollectionForMarketing: hasMarketingConsent,
      },
      rewardsMoney: {
        ...initialRewardsMoneyState,
        pendingReferralCode,
        isReferralLinkPending,
      },
    },
  });

describe('usePushPrePromptVariant', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    arrangeSelectors();
    arrangeStorage();
    mockIsNotificationsFeatureEnabled.mockReturnValue(true);
    mockUseIsHomeUnobstructed.mockReturnValue(true);
    mockNativePushPermissionStatus();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the push permission prompt when onboarding is complete and native push is disabled', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
    expect(result.current.nativeOsPermissionEnabled).toBe(false);
    expect(mockResolveNativePushPermissionStatus).toHaveBeenCalledTimes(1);
  });

  it('still returns the push permission prompt when native push permission was previously denied', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: false,
    });

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBe('push_permission');
    expect(result.current.shouldAutoEnableNotifications).toBe(false);
    expect(result.current.nativeOsPermissionEnabled).toBe(false);
    expect(mockResolveNativePushPermissionStatus).toHaveBeenCalledTimes(1);
  });

  it('does not return a prompt before onboarding completes', async () => {
    arrangeSelectors({ completedOnboarding: false });

    const { result } = renderUsePushPrePromptVariant({
      completedOnboarding: false,
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
  });

  it('stays resolving when onboarding completion changes the eligibility inputs', async () => {
    arrangeSelectors({ completedOnboarding: false });
    let resolveNativePushPermission:
      | ((
          value: Awaited<ReturnType<typeof resolveNativePushPermissionStatus>>,
        ) => void)
      | undefined;
    mockResolveNativePushPermissionStatus.mockReturnValue(
      new Promise((resolve) => {
        resolveNativePushPermission = resolve;
      }),
    );
    jest
      .spyOn(OnboardingSelectors, 'selectCompletedOnboarding')
      .mockImplementation((state) => state.onboarding.completedOnboarding);

    const { result, store } = renderUsePushPrePromptVariant({
      completedOnboarding: false,
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();

    act(() => {
      store.dispatch(setCompletedOnboarding(true));
    });

    expect(result.current.variant).toBeNull();
    expect(result.current.isResolving).toBe(true);

    await act(async () => {
      resolveNativePushPermission?.({
        nativeOsPermissionEnabled: false,
        nativeOsPermissionPromptable: true,
      });
    });

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
  });

  it('does not return a prompt when basic functionality is disabled', async () => {
    // When basicFunctionality is off, the prompt gate fails, so native push is
    // never queried and no prompt is shown.
    arrangeSelectors({
      isBasicFunctionalityEnabled: false,
    });

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
  });

  it('does not return a prompt while a deeplink referral invite is pending', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });

    const { result } = renderUsePushPrePromptVariant({
      pendingReferralCode: 'KOL1',
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
  });

  it('returns the prompt once the deeplink referral invite is answered', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
    const { result, store } = renderUsePushPrePromptVariant({
      pendingReferralCode: 'KOL1',
    });
    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });

    await act(async () => {
      store.dispatch(clearPendingReferralCode());
    });

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
  });

  it('does not return a prompt while a referral link is still being handled', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });

    const { result } = renderUsePushPrePromptVariant({
      isReferralLinkPending: true,
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
  });

  it('returns the prompt once the referral link is handled without a code', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
    const { result, store } = renderUsePushPrePromptVariant({
      isReferralLinkPending: true,
    });
    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });

    await act(async () => {
      store.dispatch(setReferralLinkPending(false));
    });

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
  });

  it('does not return a prompt when the default-on feature flag is disabled', async () => {
    arrangeSelectors({ isFeatureFlagOn: false });

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
  });

  it('does not return a prompt when the notifications feature is disabled', async () => {
    mockIsNotificationsFeatureEnabled.mockReturnValue(false);

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
  });

  it('does not return a prompt when local storage says it was shown', async () => {
    arrangeStorage({ [PUSH_PRE_PROMPT_SHOWN]: TRUE });

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();

    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
    expect(storageWrapper.setItem).not.toHaveBeenCalled();
  });

  it('does not reopen in the same session when shown storage is reset', async () => {
    let storedPrePromptShown: string | null = TRUE;
    jest.spyOn(storageWrapper, 'getItemSync').mockImplementation((key) => {
      if (key === PUSH_PRE_PROMPT_SHOWN) {
        return storedPrePromptShown;
      }
      return null;
    });

    const { result, rerender } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();

    storedPrePromptShown = null;
    rerender(undefined);

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
  });

  it('returns the marketing consent prompt when OS push is enabled and Redux marketing consent is not enabled', async () => {
    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.variant).toBe('marketing_consent');
    });
    expect(result.current.nativeOsPermissionEnabled).toBe(true);
    expect(mockResolveNativePushPermissionStatus).toHaveBeenCalledTimes(1);
  });

  it('does not undo a previous master opt-out even when OS push and marketing consent are granted', async () => {
    const { result } = renderUsePushPrePromptVariant({
      hasMarketingConsent: true,
      previouslyEnabled: true,
    });

    await waitFor(() => expect(result.current.isResolving).toBe(false));

    expect(result.current.shouldAutoEnableNotifications).toBe(false);
    expect(result.current.variant).toBeNull();
  });

  it('auto-enables notifications without a prompt when OS push and Redux marketing consent are enabled', async () => {
    const { result } = renderUsePushPrePromptVariant({
      hasMarketingConsent: true,
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(result.current.shouldAutoEnableNotifications).toBe(true);
    expect(result.current.nativeOsPermissionEnabled).toBe(true);
  });

  it('does not show the marketing consent prompt when marketing consent is turned off after startup resolution', async () => {
    const { result, store } = renderUsePushPrePromptVariant({
      hasMarketingConsent: true,
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(result.current.nativeOsPermissionEnabled).toBe(true);

    await act(async () => {
      store.dispatch(setDataCollectionForMarketing(false));
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });

    expect(result.current.variant).toBeNull();
  });

  it('defers the marketing consent prompt while social login marketing consent backfill is pending', async () => {
    const { result } = renderUsePushPrePromptVariant({
      pendingSocialLoginMarketingConsentBackfill: 'google',
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(result.current.shouldAutoEnableNotifications).toBe(false);
    expect(result.current.nativeOsPermissionEnabled).toBe(true);
    expect(mockResolveNativePushPermissionStatus).toHaveBeenCalledTimes(1);
  });

  it('returns the marketing consent prompt after social login marketing consent backfill clears without consent', async () => {
    const { result, store } = renderUsePushPrePromptVariant({
      pendingSocialLoginMarketingConsentBackfill: 'google',
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();

    await act(async () => {
      store.dispatch(setPendingSocialLoginMarketingConsentBackfill(null));
    });

    await waitFor(() => {
      expect(result.current.variant).toBe('marketing_consent');
    });
    expect(result.current.nativeOsPermissionEnabled).toBe(true);
  });

  it('does not return the marketing consent prompt after social login marketing consent backfill clears with consent', async () => {
    const { result, store } = renderUsePushPrePromptVariant({
      pendingSocialLoginMarketingConsentBackfill: 'google',
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();

    await act(async () => {
      store.dispatch(setDataCollectionForMarketing(true));
      store.dispatch(setPendingSocialLoginMarketingConsentBackfill(null));
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(result.current.nativeOsPermissionEnabled).toBe(true);
  });

  it('does not defer the push permission prompt for social login marketing consent backfill', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
    const { result } = renderUsePushPrePromptVariant({
      pendingSocialLoginMarketingConsentBackfill: 'google',
    });

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
    expect(result.current.nativeOsPermissionEnabled).toBe(false);
  });

  it('waits for native push permission before showing marketing consent', async () => {
    let resolveNativePushPermission:
      | ((
          value: Awaited<ReturnType<typeof resolveNativePushPermissionStatus>>,
        ) => void)
      | undefined;
    mockResolveNativePushPermissionStatus.mockReturnValue(
      new Promise((resolve) => {
        resolveNativePushPermission = resolve;
      }),
    );

    const { result } = renderUsePushPrePromptVariant();

    expect(result.current.variant).toBeNull();
    expect(result.current.isResolving).toBe(true);

    await act(async () => {
      resolveNativePushPermission?.({
        nativeOsPermissionEnabled: true,
        nativeOsPermissionPromptable: false,
      });
    });

    await waitFor(() => {
      expect(result.current.variant).toBe('marketing_consent');
    });
  });

  it('returns null when the native push permission check fails', async () => {
    mockResolveNativePushPermissionStatus.mockRejectedValue(
      new Error('native permission failed'),
    );

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(result.current.nativeOsPermissionEnabled).toBeNull();
  });

  it('returns the marketing consent prompt when MetaMetrics is off', async () => {
    // Marketing consent is independent of MetaMetrics.
    arrangeSelectors({ isMetaMetricsEnabled: false });

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.variant).toBe('marketing_consent');
    });
    expect(result.current.nativeOsPermissionEnabled).toBe(true);
  });

  it('still returns the push permission prompt when MetaMetrics is off', async () => {
    // MetaMetrics being off must not block the push-permission sheet.
    arrangeSelectors({ isMetaMetricsEnabled: false });
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
    expect(result.current.nativeOsPermissionEnabled).toBe(false);
  });

  it('does not return a prompt when OS push is on, MetaMetrics is off, and marketing consent is already on', async () => {
    // dc=on gates before the mm check — variant must be null regardless of mm state.
    arrangeSelectors({ isMetaMetricsEnabled: false });
    const { result } = renderUsePushPrePromptVariant({
      hasMarketingConsent: true,
    });

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(result.current.nativeOsPermissionEnabled).toBe(true);
  });

  it('still returns the push permission prompt when MetaMetrics is off and marketing consent is on', async () => {
    // push=off gates before dc and mm — push_permission must still appear.
    arrangeSelectors({ isMetaMetricsEnabled: false });
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
    const { result } = renderUsePushPrePromptVariant({
      hasMarketingConsent: true,
    });

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
    expect(result.current.nativeOsPermissionEnabled).toBe(false);
  });

  it('persists an answer and suppresses further resolution', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });

    await act(async () => {
      await result.current.markAnswered();
    });

    expect(storageWrapper.setItem).toHaveBeenCalledWith(
      PUSH_PRE_PROMPT_SHOWN,
      TRUE,
    );
    expect(result.current.variant).toBeNull();

    act(() => {
      result.current.dismiss();
    });

    expect(result.current.variant).toBeNull();
  });

  it('does not persist an impression across remounts', async () => {
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
    const { result, unmount } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
    unmount();
    const remounted = renderUsePushPrePromptVariant();

    await waitFor(() =>
      expect(remounted.result.current.variant).toBe('push_permission'),
    );
    expect(storageWrapper.setItem).not.toHaveBeenCalled();
    expect(storageWrapper.removeItem).not.toHaveBeenCalled();
  });

  it('suppresses the next mount after an answer is persisted', async () => {
    // CV's HAS_TEST_OVERRIDES disables getItemSync. Exercise the real storage
    // helpers here with only the storage I/O replaced by an in-memory value.
    let storedAnswer: string | null = null;
    jest
      .spyOn(storageWrapper, 'getItemSync')
      .mockImplementation(() => storedAnswer);
    jest
      .spyOn(storageWrapper, 'setItem')
      .mockImplementation(async (_key, value) => {
        storedAnswer = value;
      });
    const first = renderUsePushPrePromptVariant();
    await waitFor(() => expect(first.result.current.variant).not.toBeNull());

    await act(async () => {
      await first.result.current.markAnswered();
    });
    first.unmount();
    const second = renderUsePushPrePromptVariant();

    await waitFor(() => expect(second.result.current.isResolving).toBe(false));
    expect(second.result.current.variant).toBeNull();
    expect(storedAnswer).toBe(TRUE);
  });

  it('does not return a prompt while home is obstructed', async () => {
    mockUseIsHomeUnobstructed.mockReturnValue(false);
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });

    const { result } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();
    expect(result.current.isHomeUnobstructed).toBe(false);
    expect(mockResolveNativePushPermissionStatus).not.toHaveBeenCalled();
  });

  it('returns the prompt once home is unobstructed again', async () => {
    mockUseIsHomeUnobstructed.mockReturnValue(false);
    mockNativePushPermissionStatus({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
    const { result, rerender } = renderUsePushPrePromptVariant();

    await waitFor(() => {
      expect(result.current.isResolving).toBe(false);
    });
    expect(result.current.variant).toBeNull();

    mockUseIsHomeUnobstructed.mockReturnValue(true);
    rerender(undefined);

    await waitFor(() => {
      expect(result.current.variant).toBe('push_permission');
    });
  });
});
