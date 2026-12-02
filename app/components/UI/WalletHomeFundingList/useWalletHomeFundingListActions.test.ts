import { renderHook, act } from '@testing-library/react-native';
import { MetaMetricsEvents } from '../../../core/Analytics';
import {
  ActionButtonType,
  ActionLocation,
  ActionPosition,
} from '../../../util/analytics/actionButtonTracking';
import { AddressListViewedSource } from '../../../util/analytics/addressListViewedTracking';
import { HOME_FUNDING_LIST_ENTRY_POINT } from './abTestConfig';
import {
  HOME_FUNDING_LIST_OPTION,
  HOME_FUNDING_LIST_POSITION,
  useWalletHomeFundingListActions,
} from './useWalletHomeFundingListActions';

const mockNavigation = { navigate: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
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

const mockSelectInternalAccountsByGroup = jest.fn(() => []);
jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector: unknown) => {
    const { selectSelectedAccountGroupId } = jest.requireActual(
      '../../../selectors/multichainAccounts/accountTreeController',
    );
    const { selectInternalAccountsByGroupId } = jest.requireActual(
      '../../../selectors/multichainAccounts/accounts',
    );
    const { getDetectedGeolocation } = jest.requireActual(
      '../../../reducers/fiatOrders',
    );
    if (selector === selectSelectedAccountGroupId) {
      return 'entropy:wallet/0';
    }
    if (selector === selectInternalAccountsByGroupId) {
      return mockSelectInternalAccountsByGroup;
    }
    if (selector === getDetectedGeolocation) {
      return 'US';
    }
    return undefined;
  }),
}));

jest.mock('../../../util/analytics/addressListViewedTracking', () => ({
  AddressListViewedSource: jest.requireActual(
    '../../../util/analytics/addressListViewedTracking',
  ).AddressListViewedSource,
  getAddressListViewedAccountType: () => 'eip155:eoa',
}));

const mockNavigateToReceiveAddressList = jest.fn();
jest.mock(
  '../../Views/MultichainAccounts/AddressList/navigateToReceiveAddressList',
  () => ({
    navigateToReceiveAddressList: (...args: unknown[]) =>
      mockNavigateToReceiveAddressList(...args),
  }),
);

const mockGoToBuy = jest.fn(async () => undefined);
jest.mock('../Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: () => ({ goToBuy: mockGoToBuy }),
}));

const mockUseRampsButtonClickData = jest.fn();
jest.mock('../Ramp/hooks/useRampsButtonClickData', () => ({
  useRampsButtonClickData: () => mockUseRampsButtonClickData(),
}));

const mockUseWalletHomeOnboardingFundRampIntent = jest.fn();
jest.mock(
  '../WalletHomeOnboardingSteps/useWalletHomeOnboardingFundRampIntent',
  () => ({
    useWalletHomeOnboardingFundRampIntent: () =>
      mockUseWalletHomeOnboardingFundRampIntent(),
  }),
);

const mockUseRampsUserRegion = jest.fn();
jest.mock('../Ramp/hooks/useRampsUserRegion', () => ({
  useRampsUserRegion: () => mockUseRampsUserRegion(),
}));

describe('useWalletHomeFundingListActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigateToReceiveAddressList.mockReturnValue(true);
    mockGoToBuy.mockResolvedValue(undefined);
    mockUseRampsButtonClickData.mockReturnValue({
      is_authenticated: true,
      preferred_provider: 'test-provider',
      order_count: 2,
    });
    mockUseWalletHomeOnboardingFundRampIntent.mockReturnValue({
      rampIntent: undefined,
      isLoading: false,
    });
    mockUseRampsUserRegion.mockReturnValue({
      userRegion: { country: { defaultAmount: 100 } },
    });
  });

  it('onReceivePress opens the address list and tracks funding + action events', () => {
    const { result } = renderHook(() => useWalletHomeFundingListActions());

    act(() => {
      result.current.onReceivePress();
    });

    expect(mockNavigateToReceiveAddressList).toHaveBeenCalledWith({
      navigation: mockNavigation,
      groupId: 'entropy:wallet/0',
      source: AddressListViewedSource.HOME_FUNDING_SHEET,
      caller: 'WalletHomeFundingList::onReceive',
    });
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.HOME_FUNDING_OPTION_CLICKED,
    );
    expect(mockAddProperties).toHaveBeenCalledWith({
      option: HOME_FUNDING_LIST_OPTION.RECEIVE,
      position: HOME_FUNDING_LIST_POSITION.RECEIVE,
      pay_method_label: null,
      entry_point: HOME_FUNDING_LIST_ENTRY_POINT,
      account_type: 'eip155:eoa',
    });
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.ACTION_BUTTON_CLICKED,
    );
    expect(mockAddProperties).toHaveBeenCalledWith({
      action_name: ActionButtonType.RECEIVE,
      action_position: ActionPosition.FIRST_POSITION,
      button_label: 'Receive crypto',
      location: ActionLocation.HOME_FUNDING_SHEET,
    });
    expect(mockTrackEvent).toHaveBeenCalled();
  });

  it('onReceivePress does not track when navigation was skipped', () => {
    mockNavigateToReceiveAddressList.mockReturnValue(false);
    const { result } = renderHook(() => useWalletHomeFundingListActions());

    act(() => {
      result.current.onReceivePress();
    });

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('onBuyPress tracks funding + ramps events and launches buy with amount', async () => {
    mockUseWalletHomeOnboardingFundRampIntent.mockReturnValue({
      rampIntent: { assetId: 'eip155:1/erc20:0xmusd' },
      isLoading: false,
    });
    const { result } = renderHook(() => useWalletHomeFundingListActions());

    await act(async () => {
      result.current.onBuyPress();
      await Promise.resolve();
    });

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.HOME_FUNDING_OPTION_CLICKED,
    );
    expect(mockAddProperties).toHaveBeenCalledWith({
      option: HOME_FUNDING_LIST_OPTION.BUY,
      position: HOME_FUNDING_LIST_POSITION.BUY,
      pay_method_label: null,
      entry_point: HOME_FUNDING_LIST_ENTRY_POINT,
      account_type: 'eip155:eoa',
    });
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.RAMPS_BUTTON_CLICKED,
    );
    expect(mockAddProperties).toHaveBeenCalledWith({
      button_text: 'Buy crypto',
      location: HOME_FUNDING_LIST_ENTRY_POINT,
      ramp_type: 'UNIFIED_BUY_2',
      region: 'US',
      is_authenticated: true,
      preferred_provider: 'test-provider',
      order_count: 2,
    });
    expect(mockGoToBuy).toHaveBeenCalledWith(
      {
        assetId: 'eip155:1/erc20:0xmusd',
        amount: '100',
      },
      { surface: 'home' },
    );
  });

  it('onBuyPress launches buy without intent when ramp intent is unavailable', async () => {
    const { result } = renderHook(() => useWalletHomeFundingListActions());

    await act(async () => {
      result.current.onBuyPress();
      await Promise.resolve();
    });

    expect(mockGoToBuy).toHaveBeenCalledWith(undefined, { surface: 'home' });
  });

  it('onBuyPress swallows goToBuy rejection', async () => {
    mockGoToBuy.mockRejectedValueOnce(new Error('buy failed'));
    const { result } = renderHook(() => useWalletHomeFundingListActions());

    await act(async () => {
      result.current.onBuyPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockGoToBuy).toHaveBeenCalled();
  });
});
