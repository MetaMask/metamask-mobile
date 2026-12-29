import { renderHook, act } from '@testing-library/react-native';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { ActionLocation } from '../../../util/analytics/actionButtonTracking';
import { useWalletHomeOnboardingChecklistFundPress } from './useWalletHomeOnboardingChecklistFundPress';
import {
  cancelWalletHomeOnboardingFundFlow,
  consumeWalletHomeOnboardingFundFlowCompletion,
} from './walletHomeOnboardingFundFlow';

const mockTrackEvent = jest.fn();
const mockAddProperties = jest.fn().mockReturnThis();
const mockBuild = jest.fn().mockReturnValue({ event: 'built' });
const mockCreateEventBuilder = jest.fn(() => ({
  addProperties: mockAddProperties,
  build: mockBuild,
}));

jest.mock('../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

const mockUseRampsButtonClickData = jest.fn();
jest.mock('../Ramp/hooks/useRampsButtonClickData', () => ({
  useRampsButtonClickData: () => mockUseRampsButtonClickData(),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector: (...args: unknown[]) => unknown) =>
    selector({} as never),
  ),
}));

jest.mock('../../../reducers/fiatOrders', () => ({
  getDetectedGeolocation: () => 'US',
}));

jest.mock('./walletHomeOnboardingStepsStrings', () => ({
  walletHomeOnboardingPrimaryLabelForStep: jest.fn(() => 'Add funds'),
}));

const defaultButtonClickData = {
  is_authenticated: true,
  preferred_provider: 'test-provider',
  order_count: 2,
};

describe('useWalletHomeOnboardingChecklistFundPress', () => {
  const goToBuy = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    cancelWalletHomeOnboardingFundFlow();
    mockUseRampsButtonClickData.mockReturnValue(defaultButtonClickData);
  });

  it('fires RAMPS_BUTTON_CLICKED with location onboarding_checklist then calls goToBuy', async () => {
    const { result } = renderHook(() =>
      useWalletHomeOnboardingChecklistFundPress(goToBuy),
    );

    await act(async () => {
      result.current(jest.fn());
      await Promise.resolve();
    });

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.RAMPS_BUTTON_CLICKED,
    );
    expect(mockAddProperties).toHaveBeenCalledWith({
      button_text: 'Add funds',
      location: ActionLocation.ONBOARDING_CHECKLIST,
      ramp_type: 'UNIFIED_BUY_2',
      region: 'US',
      is_authenticated: true,
      preferred_provider: 'test-provider',
      order_count: 2,
    });
    expect(mockTrackEvent).toHaveBeenCalledWith({ event: 'built' });
    expect(goToBuy).toHaveBeenCalledWith(undefined, {
      surface: 'home',
    });
  });

  it('clears the active flow and notifies the caller when Buy launch fails', async () => {
    const onLaunchFailure = jest.fn();
    goToBuy.mockRejectedValueOnce(new Error('Buy launch failed'));
    const { result } = renderHook(() =>
      useWalletHomeOnboardingChecklistFundPress(goToBuy),
    );

    await act(async () => {
      result.current(onLaunchFailure);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onLaunchFailure).toHaveBeenCalledTimes(1);
    expect(consumeWalletHomeOnboardingFundFlowCompletion()).toBe(false);
  });
});
