import { renderHook } from '@testing-library/react-native';
import { MetaMetricsEvents } from '../../../core/Analytics';
import {
  ActionButtonType,
  ActionLocation,
  ActionPosition,
} from '../../../util/analytics/actionButtonTracking';
import { AddressListViewedSource } from '../../../util/analytics/addressListViewedTracking';
import { useWalletHomeOnboardingChecklistReceivePress } from './useWalletHomeOnboardingChecklistReceivePress';

const mockNavigation = { navigate: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

let mockSelectedAccountGroupId: string | undefined = 'entropy:wallet/0';
jest.mock('react-redux', () => ({
  useSelector: () => mockSelectedAccountGroupId,
}));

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

const mockNavigateToReceiveAddressList = jest.fn();
jest.mock(
  '../../Views/MultichainAccounts/AddressList/navigateToReceiveAddressList',
  () => ({
    navigateToReceiveAddressList: (...args: unknown[]) =>
      mockNavigateToReceiveAddressList(...args),
  }),
);

describe('useWalletHomeOnboardingChecklistReceivePress', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectedAccountGroupId = 'entropy:wallet/0';
    mockNavigateToReceiveAddressList.mockReturnValue(true);
  });

  it('tracks Action Button Clicked with the onboarding checklist location', () => {
    const { result } = renderHook(() =>
      useWalletHomeOnboardingChecklistReceivePress(),
    );

    result.current();

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.ACTION_BUTTON_CLICKED,
    );
    expect(mockAddProperties).toHaveBeenCalledWith({
      action_name: ActionButtonType.RECEIVE,
      action_position: ActionPosition.FIRST_POSITION,
      button_label: 'Receive',
      location: ActionLocation.ONBOARDING_CHECKLIST,
    });
    expect(mockTrackEvent).toHaveBeenCalledWith({ event: 'built' });
  });

  it('opens the address list with the onboarding checklist source', () => {
    const { result } = renderHook(() =>
      useWalletHomeOnboardingChecklistReceivePress(),
    );

    result.current();

    expect(mockNavigateToReceiveAddressList).toHaveBeenCalledWith({
      navigation: mockNavigation,
      groupId: 'entropy:wallet/0',
      source: AddressListViewedSource.ONBOARDING_CHECKLIST,
      caller: 'WalletHomeOnboardingSteps::onReceive',
    });
  });

  it('does not track when navigation was skipped', () => {
    mockNavigateToReceiveAddressList.mockReturnValue(false);
    const { result } = renderHook(() =>
      useWalletHomeOnboardingChecklistReceivePress(),
    );

    result.current();

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('uses overrides and calls onNavigated after successful navigation', () => {
    const onNavigated = jest.fn();
    const { result } = renderHook(() =>
      useWalletHomeOnboardingChecklistReceivePress({
        source: AddressListViewedSource.HOME_FUNDING_SHEET,
        caller: 'WalletHomeFundingList::onReceive',
        buttonLabel: 'Receive crypto',
        location: ActionLocation.HOME_FUNDING_SHEET,
        onNavigated,
      }),
    );

    result.current();

    expect(mockNavigateToReceiveAddressList).toHaveBeenCalledWith({
      navigation: mockNavigation,
      groupId: 'entropy:wallet/0',
      source: AddressListViewedSource.HOME_FUNDING_SHEET,
      caller: 'WalletHomeFundingList::onReceive',
    });
    expect(onNavigated).toHaveBeenCalledTimes(1);
    expect(mockAddProperties).toHaveBeenCalledWith({
      action_name: ActionButtonType.RECEIVE,
      action_position: ActionPosition.FIRST_POSITION,
      button_label: 'Receive crypto',
      location: ActionLocation.HOME_FUNDING_SHEET,
    });
  });

  it('does not call onNavigated when navigation was skipped', () => {
    mockNavigateToReceiveAddressList.mockReturnValue(false);
    const onNavigated = jest.fn();
    const { result } = renderHook(() =>
      useWalletHomeOnboardingChecklistReceivePress({ onNavigated }),
    );

    result.current();

    expect(onNavigated).not.toHaveBeenCalled();
  });
});
