import { renderHook } from '@testing-library/react-native';
import { useProHubDeviceProfile } from './useProHubDeviceProfile';

const mockGetHardwareTier = jest.fn();
let mockGlassFlag: boolean | undefined;

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => mockGetHardwareTier(),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: () => mockGlassFlag,
}));

describe('useProHubDeviceProfile', () => {
  beforeEach(() => {
    mockGlassFlag = true;
    mockGetHardwareTier.mockReturnValue('HIGH');
  });

  it('keeps the glass header on a high-end device', () => {
    const { result } = renderHook(() => useProHubDeviceProfile());

    expect(result.current).toEqual({
      isLowEndDevice: false,
      isGlassHeader: true,
    });
  });

  it('turns the glass header off on a low-end device', () => {
    mockGetHardwareTier.mockReturnValue('LOW');

    const { result } = renderHook(() => useProHubDeviceProfile());

    expect(result.current).toEqual({
      isLowEndDevice: true,
      isGlassHeader: false,
    });
  });

  it('does not treat an unknown tier as low-end', () => {
    mockGetHardwareTier.mockReturnValue(null);

    const { result } = renderHook(() => useProHubDeviceProfile());

    expect(result.current.isLowEndDevice).toBe(false);
    expect(result.current.isGlassHeader).toBe(true);
  });

  it('keeps the glass header off when the flag is off', () => {
    mockGlassFlag = undefined;

    const { result } = renderHook(() => useProHubDeviceProfile());

    expect(result.current.isGlassHeader).toBe(false);
  });
});
