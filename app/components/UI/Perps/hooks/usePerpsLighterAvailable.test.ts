import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { isLighterProviderEnabled } from '../utils/lighterFeatureFlags';
import { usePerpsLighterAvailable } from './usePerpsLighterAvailable';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));
jest.mock('../utils/lighterFeatureFlags', () => ({
  isLighterProviderEnabled: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockIsLighterProviderEnabled = jest.mocked(isLighterProviderEnabled);

describe('usePerpsLighterAvailable', () => {
  it.each([
    { flag: true, build: true, expected: true },
    { flag: false, build: true, expected: false },
    { flag: true, build: false, expected: false },
    { flag: false, build: false, expected: false },
  ])(
    'returns $expected when the remote flag is $flag and the build flag is $build',
    ({ flag, build, expected }) => {
      mockUseSelector.mockReturnValue(flag);
      mockIsLighterProviderEnabled.mockReturnValue(build);

      const { result } = renderHook(() => usePerpsLighterAvailable());

      expect(result.current).toBe(expected);
    },
  );
});
