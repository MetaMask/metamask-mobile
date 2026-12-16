import { renderHook } from '@testing-library/react-native';
import { useABTest } from './useABTest';
import { useSocialV1Exposure } from './useSocialV1Exposure';
import {
  SOCIAL_V1_AB_KEY,
  SOCIAL_V1_EXPOSURE_METADATA,
  SOCIAL_V1_VARIANTS,
} from '../constants/socialV1';

jest.mock('./useABTest', () => ({
  useABTest: jest.fn(),
}));

const mockUseABTest = jest.mocked(useABTest);

describe('useSocialV1Exposure', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('tracks exposure to the Social V1 experiment', () => {
    renderHook(() => useSocialV1Exposure());

    expect(mockUseABTest).toHaveBeenCalledWith(
      SOCIAL_V1_AB_KEY,
      SOCIAL_V1_VARIANTS,
      SOCIAL_V1_EXPOSURE_METADATA,
    );
  });
});
