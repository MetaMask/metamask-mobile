import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { getBuildNumber } from 'react-native-device-info';
import Routes from '../../../constants/navigation/Routes';
import useMinimumVersions from './useMinimumVersions';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

const mockNavigation = { navigate: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

jest.mock('react-native-device-info', () => ({
  ...jest.requireActual('../../../__mocks__/react-native-device-info'),
  getBuildNumber: jest.fn(),
}));

describe('useMinimumVersions', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    jest.mocked(useSelector).mockReturnValue(100);
    jest.mocked(getBuildNumber).mockReturnValue('99');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each(['100', '101'])(
    'keeps supported build %s on the current screen',
    (build) => {
      jest.mocked(getBuildNumber).mockReturnValue(build);

      renderHook(useMinimumVersions);
      jest.runOnlyPendingTimers();

      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    },
  );

  it('defers one update prompt for an unsupported build across rerenders', () => {
    const { rerender } = renderHook(useMinimumVersions);
    expect(mockNavigation.navigate).not.toHaveBeenCalled();

    jest.runOnlyPendingTimers();
    rerender(undefined);
    jest.runOnlyPendingTimers();

    expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
    expect(mockNavigation.navigate).toHaveBeenCalledWith(
      Routes.MODAL.ROOT_MODAL_FLOW,
      expect.objectContaining({ screen: Routes.MODAL.UPDATE_NEEDED }),
    );
  });

  it('cancels the prompt if the minimum changes before navigation', () => {
    const { rerender } = renderHook(useMinimumVersions);

    jest.mocked(useSelector).mockReturnValue(99);
    rerender(undefined);
    jest.runOnlyPendingTimers();

    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });

  it('cancels the pending prompt on unmount', () => {
    const { unmount } = renderHook(useMinimumVersions);

    unmount();
    jest.runOnlyPendingTimers();

    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });

  it('surfaces a navigation error on the next timer turn', () => {
    const failure = new Error('Navigation failed');
    mockNavigation.navigate.mockImplementationOnce(() => {
      throw failure;
    });

    renderHook(useMinimumVersions);
    jest.runOnlyPendingTimers();

    expect(() => jest.runOnlyPendingTimers()).toThrow(failure);
  });
});
