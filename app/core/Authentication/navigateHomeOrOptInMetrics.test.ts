import Routes from '../../constants/navigation/Routes';
import { OPTIN_META_METRICS_UI_SEEN } from '../../constants/storage';
import { analytics } from '../../util/analytics/analytics';
import StorageWrapper from '../../store/storage-wrapper';
import NavigationService from '../NavigationService';
import { cancelDeeplinkNavigatedTrace } from '../Performance/DeeplinkPerformance';
import { cancelHomepageReadyTrace } from '../Performance/HomepageReady';
import {
  clearUnlockAppStartType,
  getUnlockAppStartType,
  resumeUnlockDeeplinkNavigatedAfterOptIn,
} from '../Performance/unlockTraces';
import { navigateHomeOrOptInMetrics } from './navigateHomeOrOptInMetrics';

const mockNavigateToPostUnlockHome = jest.fn().mockResolvedValue(undefined);
jest.mock('../DeeplinkManager/utils/startupDeeplinkNavigation', () => ({
  navigateToPostUnlockHome: (...args: unknown[]) =>
    mockNavigateToPostUnlockHome(...args),
}));

jest.mock('../NavigationService', () => ({
  __esModule: true,
  default: {
    navigation: {
      reset: jest.fn(),
    },
  },
}));

jest.mock('../../util/analytics/analytics', () => ({
  analytics: {
    isEnabled: jest.fn(() => true),
  },
}));

jest.mock('../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue('true'),
  },
}));

jest.mock('../Performance/DeeplinkPerformance', () => ({
  cancelDeeplinkNavigatedTrace: jest.fn(),
}));

jest.mock('../Performance/HomepageReady', () => ({
  cancelHomepageReadyTrace: jest.fn(),
}));

jest.mock('../Performance/unlockTraces', () => ({
  clearUnlockAppStartType: jest.fn(),
  getUnlockAppStartType: jest.fn(() => 'cold'),
  resumeUnlockDeeplinkNavigatedAfterOptIn: jest.fn(),
}));

describe('navigateHomeOrOptInMetrics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    jest.mocked(StorageWrapper.getItem).mockResolvedValue('true');
  });

  it('navigates home when metrics are enabled', async () => {
    await navigateHomeOrOptInMetrics();

    expect(StorageWrapper.getItem).toHaveBeenCalledWith(
      OPTIN_META_METRICS_UI_SEEN,
    );
    expect(mockNavigateToPostUnlockHome).toHaveBeenCalledTimes(1);
    expect(NavigationService.navigation?.reset).not.toHaveBeenCalled();
  });

  it('resets to opt-in metrics and cancels traces when consent UI is unseen', async () => {
    jest.mocked(analytics.isEnabled).mockReturnValue(false);
    jest.mocked(StorageWrapper.getItem).mockResolvedValue(null);

    await navigateHomeOrOptInMetrics();

    expect(cancelDeeplinkNavigatedTrace).toHaveBeenCalledWith({
      reason: 'metrics_opt_in',
    });
    expect(cancelHomepageReadyTrace).toHaveBeenCalledWith({
      reason: 'metrics_opt_in',
    });
    expect(clearUnlockAppStartType).toHaveBeenCalled();
    expect(NavigationService.navigation?.reset).toHaveBeenCalledWith({
      routes: [
        {
          name: Routes.ONBOARDING.ROOT_NAV,
          params: {
            screen: Routes.ONBOARDING.NAV,
            params: {
              screen: Routes.ONBOARDING.OPTIN_METRICS,
              params: {
                onContinue: expect.any(Function),
              },
            },
          },
        },
      ],
    });
    expect(mockNavigateToPostUnlockHome).not.toHaveBeenCalled();

    const resetArg = jest.mocked(NavigationService.navigation?.reset).mock
      .calls[0][0] as {
      routes: {
        params: {
          params: {
            params: { onContinue: () => Promise<void> };
          };
        };
      }[];
    };
    await resetArg.routes[0].params.params.params.onContinue();

    expect(resumeUnlockDeeplinkNavigatedAfterOptIn).toHaveBeenCalledWith({
      appStartType: 'cold',
    });
    expect(mockNavigateToPostUnlockHome).toHaveBeenCalledTimes(1);
    expect(getUnlockAppStartType).toHaveBeenCalled();
  });
});
