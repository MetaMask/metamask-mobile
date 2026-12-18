import { Platform } from 'react-native';
import {
  getAndroidVbaButtonRipple,
  getAndroidVbaSurfaceRipple,
} from './androidPressFeedback';

describe('androidPressFeedback', () => {
  const originalPlatformOs = Platform.OS;

  afterEach(() => {
    Platform.OS = originalPlatformOs;
  });

  it('returns native ripple configs on Android', () => {
    Platform.OS = 'android';

    expect(getAndroidVbaButtonRipple()).toEqual({
      color: 'rgba(255, 255, 255, 0.2)',
      borderless: false,
    });
    expect(getAndroidVbaSurfaceRipple()).toEqual({
      color: 'rgba(128, 128, 128, 0.2)',
      borderless: false,
    });
  });

  it('returns undefined on iOS', () => {
    Platform.OS = 'ios';

    expect(getAndroidVbaButtonRipple()).toBeUndefined();
    expect(getAndroidVbaSurfaceRipple()).toBeUndefined();
  });
});
