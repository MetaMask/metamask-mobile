import React from 'react';
import { Linking } from 'react-native';
import { render } from '@testing-library/react-native';
import VbaAccountCreateError from '../VbaAccountCreateError';
import type { VbaOnboardingParamList } from '../routes';
import VbaAccountCreateErrorAdapter from './AccountCreateErrorAdapter';
import { METAMASK_SUPPORT_URL } from '../../../../../../constants/urls';
import { useScreenPerformance } from '../../../../../../hooks/useScreenPerformance';
import {
  VBA_SCREEN_CONTENT_STATE,
  VBA_SCREEN_ID,
  VBA_SCREEN_PERFORMANCE_CONFIG,
} from '../vbaScreenPerformance';
import { endVbaCufJourney } from '../vbaCufTrace';
import { VBA_CUF_END_REASON } from '../vbaCufTags';

const mockNavigation = { navigate: jest.fn() };
const mockOpenCompletedVbaAccount = jest.fn();
const mockExitVbaOnboardingToMoneyHome = jest.fn();
const mockResumeOnboarding = jest.fn();
const mockOpenSupportWithConsent = jest.fn();
const mockVbaAccountCreateError = jest.fn(
  (_props: React.ComponentProps<typeof VbaAccountCreateError>) => null,
);
let mockRouteParams: VbaOnboardingParamList['VbaAccountCreateError'];

const renderAdapter = () => {
  render(<VbaAccountCreateErrorAdapter />);
  const props = mockVbaAccountCreateError.mock.calls[0]?.[0];
  if (!props) {
    throw new Error('VbaAccountCreateError was not rendered');
  }
  return props;
};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: mockRouteParams }),
}));

jest.mock('../hooks/useVbaOnboardingRouting', () => ({
  openCompletedVbaAccount: (...args: unknown[]) =>
    mockOpenCompletedVbaAccount(...args),
  exitVbaOnboardingToMoneyHome: (...args: unknown[]) =>
    mockExitVbaOnboardingToMoneyHome(...args),
  useOpenVbaOnboarding: () => mockResumeOnboarding,
}));

jest.mock('../../../../../hooks/useSupportConsent', () => ({
  useSupportConsent: () => ({
    openSupportWithConsent: mockOpenSupportWithConsent,
  }),
}));

jest.mock('../VbaAccountCreateError', () => ({
  __esModule: true,
  default: (props: React.ComponentProps<typeof VbaAccountCreateError>) =>
    mockVbaAccountCreateError(props),
}));

jest.mock('../../../../../../hooks/useScreenPerformance');
const mockUseScreenPerformance = jest.mocked(useScreenPerformance);

jest.mock('../vbaCufTrace', () => ({ endVbaCufJourney: jest.fn() }));
const mockEndVbaCufJourney = jest.mocked(endVbaCufJourney);

describe('VbaAccountCreateErrorAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    mockRouteParams = {
      variant: 'generic',
      failure: { httpStatus: 500 },
      sourceCurrency: 'USD',
    };
  });

  it('ends the VBA journey as an error', () => {
    renderAdapter();

    expect(mockEndVbaCufJourney).toHaveBeenCalledTimes(1);
    expect(mockEndVbaCufJourney).toHaveBeenCalledWith(
      false,
      VBA_CUF_END_REASON.ERROR,
    );
  });

  it('reopens account creation in the failed source currency', () => {
    const props = renderAdapter();

    props.onPrimary();
    props.onPrimary();

    expect(props.primaryActionType).toBe('retry');
    expect(mockOpenCompletedVbaAccount).toHaveBeenCalledWith(mockNavigation);
    expect(mockOpenCompletedVbaAccount).toHaveBeenCalledTimes(1);
    expect(mockResumeOnboarding).not.toHaveBeenCalled();
  });

  it('resolves onboarding again when the failure has no source currency', () => {
    mockRouteParams = {
      variant: 'generic',
      failure: { httpStatus: 500 },
    };
    const props = renderAdapter();

    props.onPrimary();

    expect(mockResumeOnboarding).toHaveBeenCalledTimes(1);
    expect(mockOpenCompletedVbaAccount).not.toHaveBeenCalled();
  });

  it('retries a recoverable setup failure without an HTTP status', () => {
    mockRouteParams = {
      variant: 'generic',
      sourceCurrency: 'BRL',
      retryable: true,
    };
    const props = renderAdapter();

    props.onPrimary();

    expect(props.primaryActionType).toBe('retry');
    expect(mockOpenCompletedVbaAccount).toHaveBeenCalledWith(mockNavigation);
    expect(mockOpenSupportWithConsent).not.toHaveBeenCalled();
  });

  it.each([
    ['generic without status', { variant: 'generic' }, 'generic'],
    [
      'generic unauthorized',
      { variant: 'generic', failure: { httpStatus: 401 } },
      'generic',
    ],
    [
      'details failure',
      { variant: 'details', failure: { httpStatus: 400 } },
      'details',
    ],
  ] as const)('opens support for %s', async (_label, params, variant) => {
    mockRouteParams = params;
    const props = renderAdapter();

    props.onPrimary();

    expect(props.variant).toBe(variant);
    expect(mockUseScreenPerformance).toHaveBeenCalledWith({
      config: VBA_SCREEN_PERFORMANCE_CONFIG,
      screenId:
        variant === 'details'
          ? VBA_SCREEN_ID.ACCOUNT_CREATE_DETAILS_ERROR
          : VBA_SCREEN_ID.ACCOUNT_CREATE_GENERIC_ERROR,
      contentReady: true,
      contentState: VBA_SCREEN_CONTENT_STATE.ERROR,
    });
    expect(props.primaryActionType).toBe('contactSupport');
    expect(mockOpenSupportWithConsent).toHaveBeenCalledTimes(1);
    expect(mockOpenCompletedVbaAccount).not.toHaveBeenCalled();
    expect(mockResumeOnboarding).not.toHaveBeenCalled();

    const [openUrl, supportUrl] = mockOpenSupportWithConsent.mock.calls[0];
    await openUrl('https://support.example/path');

    expect(supportUrl).toContain('https://support.metamask.com/');
    expect(Linking.openURL).toHaveBeenCalledWith(
      'https://support.example/path',
    );
  });

  describe('when mUSD is not offered to the customer', () => {
    beforeEach(() => {
      mockRouteParams = { variant: 'unavailable', sourceCurrency: 'BRL' };
    });

    it('shows the unavailable screen with Done as the main action', () => {
      const props = renderAdapter();

      expect(props.variant).toBe('unavailable');
      expect(props.primaryActionType).toBe('done');
      expect(mockUseScreenPerformance).toHaveBeenCalledWith({
        config: VBA_SCREEN_PERFORMANCE_CONFIG,
        screenId: 'account_create_unavailable_error',
        contentReady: true,
        contentState: VBA_SCREEN_CONTENT_STATE.ERROR,
      });
    });

    it.each(['onPrimary', 'onBack'] as const)(
      'leaves to Money home from %s',
      async (action) => {
        const props = renderAdapter();

        await props[action]?.();

        expect(mockExitVbaOnboardingToMoneyHome).toHaveBeenCalledTimes(1);
        expect(mockExitVbaOnboardingToMoneyHome).toHaveBeenCalledWith(
          mockNavigation,
        );
        expect(mockOpenSupportWithConsent).not.toHaveBeenCalled();
      },
    );

    it('ends the VBA journey as region unavailable, not as an error', () => {
      renderAdapter();

      expect(mockEndVbaCufJourney).toHaveBeenCalledTimes(1);
      expect(mockEndVbaCufJourney).toHaveBeenCalledWith(
        false,
        VBA_CUF_END_REASON.REGION_UNAVAILABLE,
      );
    });

    it('opens support from the secondary action', async () => {
      const props = renderAdapter();

      await props.onSecondary();

      expect(mockOpenSupportWithConsent).toHaveBeenCalledWith(
        expect.any(Function),
        METAMASK_SUPPORT_URL,
      );
      expect(mockExitVbaOnboardingToMoneyHome).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['details error', 'onBack', { variant: 'details' as const }],
    ['details error', 'onSecondary', { variant: 'details' as const }],
    ['generic error', 'onBack', { variant: 'generic' as const }],
    ['generic error', 'onSecondary', { variant: 'generic' as const }],
  ] as const)('leaves the %s from %s', (_label, action, params) => {
    mockRouteParams = params;
    const props = renderAdapter();

    if (action === 'onBack') {
      props.onBack?.();
    } else {
      props.onSecondary();
    }

    expect(mockExitVbaOnboardingToMoneyHome).toHaveBeenCalledTimes(1);
    expect(mockExitVbaOnboardingToMoneyHome).toHaveBeenCalledWith(
      mockNavigation,
    );
    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });
});
