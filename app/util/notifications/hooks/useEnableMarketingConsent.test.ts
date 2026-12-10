import { act } from '@testing-library/react-native';

import OAuthService from '../../../core/OAuthService/OAuthService';
import Logger from '../../Logger';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { AccountType } from '../../../constants/onboarding';
import { UserProfileProperty } from '../../metrics/UserSettingsAnalyticsMetaData/UserProfileAnalyticsMetaData.types';
import { renderHookWithProvider } from '../../test/renderWithProvider';
import { analyticsControllerWithMarketingConsent } from '../../test/marketingConsentState';
import { analytics } from '../../analytics/analytics';
import { useEnableMarketingConsent } from './useEnableMarketingConsent';

const mockMessengerCall = jest.fn();
jest.mock('../../../core/Engine', () => ({
  controllerMessenger: {
    call: (...args: unknown[]) => mockMessengerCall(...args),
  },
}));

jest.mock('../../analytics/analytics', () => ({
  analytics: {
    identify: jest.fn(),
    isEnabled: jest.fn(),
    optIn: jest.fn(),
    trackEvent: jest.fn(),
  },
}));

jest.mock('../../../core/OAuthService/OAuthService', () => ({
  __esModule: true,
  default: {
    updateMarketingOptInStatus: jest.fn(),
  },
}));

const renderUseEnableMarketingConsent = ({
  accountType = AccountType.MetamaskGoogle,
  hasMarketingConsent = false,
  isSeedlessOnboardingLoginFlow = false,
}: {
  accountType?: AccountType;
  hasMarketingConsent?: boolean;
  isSeedlessOnboardingLoginFlow?: boolean;
} = {}) =>
  renderHookWithProvider(
    () =>
      useEnableMarketingConsent({
        metricsOptInLocation: 'push_pre_prompt',
      }),
    {
      state: {
        engine: {
          backgroundState: {
            AnalyticsController:
              analyticsControllerWithMarketingConsent(hasMarketingConsent),
            SeedlessOnboardingController: {
              vault: isSeedlessOnboardingLoginFlow ? 'vault' : undefined,
            },
          },
        },
        onboarding: {
          accountType,
        },
      },
    },
  );

describe('useEnableMarketingConsent', () => {
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockMessengerCall.mockResolvedValue(undefined);
    jest.mocked(analytics.isEnabled).mockReturnValue(false);
    jest.mocked(analytics.optIn).mockResolvedValue(undefined);
    jest
      .mocked(OAuthService.updateMarketingOptInStatus)
      .mockResolvedValue(undefined);
    loggerErrorSpy = jest.spyOn(Logger, 'error').mockImplementation(jest.fn());
  });

  afterEach(() => {
    loggerErrorSpy.mockRestore();
  });

  it('records marketing consent when MetaMetrics is off, without turning MetaMetrics on and without sending signals', async () => {
    // analytics.isEnabled returns false (set in beforeEach)
    const { result } = renderUseEnableMarketingConsent();

    await act(async () => {
      await result.current.enableMarketingConsent();
    });

    expect(analytics.optIn).not.toHaveBeenCalled();
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      true,
    );
    expect(analytics.identify).not.toHaveBeenCalled();
    expect(analytics.trackEvent).not.toHaveBeenCalled();
  });

  it('awaits MarketingConsentSyncService before identifying and tracking marketing consent when MetaMetrics is already enabled', async () => {
    let resolveConsent: () => void = () => undefined;
    mockMessengerCall.mockImplementation(
      async () =>
        new Promise<void>((resolve) => {
          resolveConsent = resolve;
        }),
    );
    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    const { result } = renderUseEnableMarketingConsent();

    let settled = false;
    let promise: Promise<void>;
    act(() => {
      promise = result.current.enableMarketingConsent().then(() => {
        settled = true;
      });
    });
    await Promise.resolve();

    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      true,
    );
    expect(settled).toBe(false);
    expect(analytics.identify).not.toHaveBeenCalled();
    expect(analytics.trackEvent).not.toHaveBeenCalled();

    await act(async () => {
      resolveConsent();
      await promise;
    });

    expect(settled).toBe(true);
    expect(analytics.optIn).not.toHaveBeenCalled();
    expect(analytics.identify).toHaveBeenCalledWith({
      [UserProfileProperty.HAS_MARKETING_CONSENT]: true,
    });
    expect(
      jest.mocked(analytics.identify).mock.invocationCallOrder[0],
    ).toBeLessThan(
      jest.mocked(analytics.trackEvent).mock.invocationCallOrder[0],
    );
    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.ANALYTICS_PREFERENCE_SELECTED.category,
        properties: expect.objectContaining({
          [UserProfileProperty.HAS_MARKETING_CONSENT]: true,
          account_type: AccountType.MetamaskGoogle,
          location: 'push_pre_prompt',
          updated_after_onboarding: true,
        }),
      }),
    );
    // is_metrics_opted_in must NOT be present — this flow never touches metrics.
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.not.objectContaining({
          is_metrics_opted_in: expect.anything(),
        }),
      }),
    );
  });

  it('does not send analytics signals or sync to OAuth when saving marketing consent fails', async () => {
    mockMessengerCall.mockRejectedValueOnce(new Error('AUS error'));
    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    const { result } = renderUseEnableMarketingConsent({
      isSeedlessOnboardingLoginFlow: true,
    });

    await expect(
      act(async () => {
        await result.current.enableMarketingConsent();
      }),
    ).rejects.toThrow('AUS error');

    expect(analytics.identify).not.toHaveBeenCalled();
    expect(analytics.trackEvent).not.toHaveBeenCalled();
    expect(OAuthService.updateMarketingOptInStatus).not.toHaveBeenCalled();
  });

  it('does nothing when marketing consent is already enabled', async () => {
    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    const { result } = renderUseEnableMarketingConsent({
      hasMarketingConsent: true,
    });

    await act(async () => {
      await result.current.enableMarketingConsent();
    });

    expect(mockMessengerCall).not.toHaveBeenCalled();
    expect(analytics.identify).not.toHaveBeenCalled();
    expect(analytics.trackEvent).not.toHaveBeenCalled();
    expect(OAuthService.updateMarketingOptInStatus).not.toHaveBeenCalled();
  });

  it('stores marketing consent locally and posts it to the OAuth backend for seedless users', async () => {
    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    const { result } = renderUseEnableMarketingConsent({
      isSeedlessOnboardingLoginFlow: true,
    });

    await act(async () => {
      await result.current.enableMarketingConsent();
    });

    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      true,
    );
    expect(analytics.identify).toHaveBeenCalledWith({
      [UserProfileProperty.HAS_MARKETING_CONSENT]: true,
    });
    expect(OAuthService.updateMarketingOptInStatus).toHaveBeenCalledTimes(1);
    expect(OAuthService.updateMarketingOptInStatus).toHaveBeenCalledWith(true);
  });

  it('keeps the local marketing consent and logs when the OAuth backend sync fails', async () => {
    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    const syncError = new Error('sync failed');
    jest
      .mocked(OAuthService.updateMarketingOptInStatus)
      .mockRejectedValue(syncError);
    const { result } = renderUseEnableMarketingConsent({
      isSeedlessOnboardingLoginFlow: true,
    });

    await act(async () => {
      await result.current.enableMarketingConsent();
    });

    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      true,
    );
    expect(analytics.identify).toHaveBeenCalledWith({
      [UserProfileProperty.HAS_MARKETING_CONSENT]: true,
    });
    expect(loggerErrorSpy).toHaveBeenCalledWith(syncError);
  });
});
