import { renderHook } from '@testing-library/react-hooks';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { HOME_FUNDING_LIST_ENTRY_POINT } from './abTestConfig';
import { HOME_FUNDING_LIST_OPTION } from './useWalletHomeFundingListActions';
import { useWalletHomeFundingListViewed } from './useWalletHomeFundingListViewed';

const mockTrackEvent = jest.fn();
const mockBuild = jest.fn(() => ({ builtEvent: true }));
const mockAddProperties = jest.fn(() => ({ build: mockBuild }));
const mockCreateEventBuilder = jest.fn(() => ({
  addProperties: mockAddProperties,
}));

jest.mock('../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

const mockUseIsFocused = jest.fn(() => true);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockUseIsFocused(),
}));

const mockUseHomepageScrollContext = jest.fn();
jest.mock('../../Views/Homepage/context/HomepageScrollContext', () => ({
  useHomepageScrollContext: () => mockUseHomepageScrollContext(),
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
    if (selector === selectSelectedAccountGroupId) {
      return 'entropy:wallet/0';
    }
    if (selector === selectInternalAccountsByGroupId) {
      return mockSelectInternalAccountsByGroup;
    }
    return undefined;
  }),
}));

jest.mock('../../../util/analytics/addressListViewedTracking', () => ({
  getAddressListViewedAccountType: () => 'eip155:eoa',
}));

describe('useWalletHomeFundingListViewed', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsFocused.mockReturnValue(true);
    mockUseHomepageScrollContext.mockReturnValue({
      visitId: 1,
      appSessionId: 'session-abc',
    });
  });

  it('does not fire when visitId is 0', () => {
    mockUseHomepageScrollContext.mockReturnValue({
      visitId: 0,
      appSessionId: 'session-abc',
    });

    renderHook(() =>
      useWalletHomeFundingListViewed({ isAwaitingBalance: false }),
    );

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('does not fire when screen is not focused', () => {
    mockUseIsFocused.mockReturnValue(false);

    renderHook(() =>
      useWalletHomeFundingListViewed({ isAwaitingBalance: false }),
    );

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('does not fire while awaiting balance', () => {
    renderHook(() =>
      useWalletHomeFundingListViewed({ isAwaitingBalance: true }),
    );

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('fires HOME_FUNDING_SHEET_VIEWED once per visit', () => {
    renderHook(() =>
      useWalletHomeFundingListViewed({ isAwaitingBalance: false }),
    );

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.HOME_FUNDING_SHEET_VIEWED,
    );
    expect(mockAddProperties).toHaveBeenCalledWith({
      rows_shown: [
        HOME_FUNDING_LIST_OPTION.RECEIVE,
        HOME_FUNDING_LIST_OPTION.BUY,
      ],
      order: `${HOME_FUNDING_LIST_OPTION.RECEIVE},${HOME_FUNDING_LIST_OPTION.BUY}`,
      entry_point: HOME_FUNDING_LIST_ENTRY_POINT,
      account_type: 'eip155:eoa',
      app_session_id: 'session-abc',
      visit_number: 1,
    });
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
  });

  it('refires when visitId increments', () => {
    const { rerender } = renderHook(() =>
      useWalletHomeFundingListViewed({ isAwaitingBalance: false }),
    );

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);

    mockUseHomepageScrollContext.mockReturnValue({
      visitId: 2,
      appSessionId: 'session-abc',
    });
    rerender();

    expect(mockTrackEvent).toHaveBeenCalledTimes(2);
    expect(mockAddProperties).toHaveBeenLastCalledWith(
      expect.objectContaining({ visit_number: 2 }),
    );
  });

  it('does not duplicate fire for the same visit', () => {
    const { rerender } = renderHook(() =>
      useWalletHomeFundingListViewed({ isAwaitingBalance: false }),
    );

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    rerender();
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
  });
});
