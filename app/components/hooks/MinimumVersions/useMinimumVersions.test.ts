import { act, renderHook } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { getBuildNumber } from 'react-native-device-info';
import { createUpdateNeededNavDetails } from '../../UI/UpdateNeeded/UpdateNeeded';
import useMinimumVersions from './useMinimumVersions';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

jest.mock('react-native-device-info', () => ({
  getBuildNumber: jest.fn(),
}));

let mockIsNavigationSettled = true;
jest.mock('../useScreenTransitionComplete', () => ({
  __esModule: true,
  default: () => mockIsNavigationSettled,
}));

jest.mock('../../UI/UpdateNeeded/UpdateNeeded', () => ({
  createUpdateNeededNavDetails: jest.fn(),
}));

describe('useMinimumVersions', () => {
  let mockIsFocused = true;
  let focusListener: (() => void) | undefined;
  const mockNavigation = {
    navigate: jest.fn(),
    isFocused: () => mockIsFocused,
    addListener: (_event: string, listener: () => void) => {
      focusListener = listener;
      return jest.fn();
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsNavigationSettled = true;
    mockIsFocused = true;
    focusListener = undefined;
    jest.mocked(useNavigation).mockReturnValue(mockNavigation as never);
    jest
      .mocked(createUpdateNeededNavDetails)
      .mockReturnValue(['RootModalFlow', { screen: 'UpdateNeeded' }] as never);
  });

  it('requires update only if currentBuildNumber is lower than appMinimumBuild', () => {
    jest.mocked(useSelector).mockReturnValue(100 as never);
    jest.mocked(getBuildNumber).mockReturnValue('101');

    renderHook(() => useMinimumVersions());

    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });

  it('navigates once after the opening transition when the build is below the minimum', () => {
    jest.mocked(useSelector).mockReturnValue(200 as never);
    jest.mocked(getBuildNumber).mockReturnValue('101');

    renderHook(() => useMinimumVersions());

    expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
    expect(mockNavigation.navigate).toHaveBeenCalledWith('RootModalFlow', {
      screen: 'UpdateNeeded',
    });

    focusListener?.();

    expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
  });

  it('does not navigate until the opening transition has settled', () => {
    mockIsNavigationSettled = false;
    jest.mocked(useSelector).mockReturnValue(200 as never);
    jest.mocked(getBuildNumber).mockReturnValue('101');

    const { rerender } = renderHook(() => useMinimumVersions());

    expect(mockNavigation.navigate).not.toHaveBeenCalled();

    mockIsNavigationSettled = true;
    rerender();

    expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
  });

  it('waits until the screen is focused, then navigates once', () => {
    mockIsFocused = false;
    jest.mocked(useSelector).mockReturnValue(200 as never);
    jest.mocked(getBuildNumber).mockReturnValue('101');

    renderHook(() => useMinimumVersions());

    expect(mockNavigation.navigate).not.toHaveBeenCalled();

    mockIsFocused = true;
    act(() => {
      focusListener?.();
    });
    act(() => {
      focusListener?.();
    });

    expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
  });

  it('does not navigate after unmount', () => {
    mockIsFocused = false;
    jest.mocked(useSelector).mockReturnValue(200 as never);
    jest.mocked(getBuildNumber).mockReturnValue('101');

    const { unmount } = renderHook(() => useMinimumVersions());
    const listener = focusListener;
    unmount();
    mockIsFocused = true;
    act(() => {
      listener?.();
    });

    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });
});
