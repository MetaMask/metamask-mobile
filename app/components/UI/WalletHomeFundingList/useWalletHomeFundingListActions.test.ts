import { renderHook, act } from '@testing-library/react-native';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { ActionLocation } from '../../../util/analytics/actionButtonTracking';
import { AddressListViewedSource } from '../../../util/analytics/addressListViewedTracking';
import { HOME_FUNDING_LIST_ENTRY_POINT } from './abTestConfig';
import {
  HOME_FUNDING_LIST_OPTION,
  HOME_FUNDING_LIST_POSITION,
  useWalletHomeFundingListActions,
} from './useWalletHomeFundingListActions';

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

jest.mock('../../../util/analytics/useSelectedAccountGroupAccountType', () => ({
  useSelectedAccountGroupAccountType: () => 'eip155:eoa',
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector: unknown) => {
    const { getDetectedGeolocation } = jest.requireActual(
      '../../../reducers/fiatOrders',
    );
    if (selector === getDetectedGeolocation) {
      return 'US';
    }
    return undefined;
  }),
}));

const mockReceivePress = jest.fn();
const mockUseWalletHomeOnboardingChecklistReceivePress = jest.fn(
  (_options?: {
    source?: string;
    caller?: string;
    buttonLabel?: string;
    location?: ActionLocation;
    onNavigated?: () => void;
  }) => mockReceivePress,
);
jest.mock(
  '../WalletHomeOnboardingSteps/useWalletHomeOnboardingChecklistReceivePress',
  () => ({
    useWalletHomeOnboardingChecklistReceivePress: (
      options?: Parameters<
        typeof mockUseWalletHomeOnboardingChecklistReceivePress
      >[0],
    ) => mockUseWalletHomeOnboardingChecklistReceivePress(options),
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
    mockGoToBuy.mockResolvedValue(undefined);
    mockUseWalletHomeOnboardingChecklistReceivePress.mockReturnValue(
      mockReceivePress,
    );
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

  it('wires receive press through the shared receive hook with funding-sheet options', () => {
    const { result } = renderHook(() => useWalletHomeFundingListActions());

    expect(
      mockUseWalletHomeOnboardingChecklistReceivePress,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        source: AddressListViewedSource.HOME_FUNDING_SHEET,
        caller: 'WalletHomeFundingList::onReceive',
        buttonLabel: 'Receive crypto',
        location: ActionLocation.HOME_FUNDING_SHEET,
        onNavigated: expect.any(Function),
      }),
    );
    expect(result.current.onReceivePress).toBe(mockReceivePress);
  });

  it('tracks HOME_FUNDING_OPTION_CLICKED receive when onNavigated runs', () => {
    renderHook(() => useWalletHomeFundingListActions());
    const options =
      mockUseWalletHomeOnboardingChecklistReceivePress.mock.calls[0]?.[0];
    expect(options?.onNavigated).toEqual(expect.any(Function));

    act(() => {
      options?.onNavigated?.();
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
