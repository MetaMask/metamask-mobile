import { Platform, type PressableProps } from 'react-native';

type NativeRippleConfig = NonNullable<PressableProps['android_ripple']>;

const ANDROID_BUTTON_RIPPLE: NativeRippleConfig = {
  color: 'rgba(255, 255, 255, 0.2)',
  borderless: false,
};

const ANDROID_SURFACE_RIPPLE: NativeRippleConfig = {
  color: 'rgba(128, 128, 128, 0.2)',
  borderless: false,
};

/**
 * Native Android UI-thread press feedback for primary and secondary VBA CTA
 * buttons. Renders via Android's `RippleDrawable` on the RenderThread before
 * the JS thread processes `onPressIn`, so tap feedback stays responsive under
 * JS load.
 */
export const getAndroidVbaButtonRipple = ():
  | PressableProps['android_ripple']
  | undefined =>
  Platform.OS === 'android' ? ANDROID_BUTTON_RIPPLE : undefined;

/**
 * Native Android UI-thread press feedback for interactive surface rows such as
 * currency picker rows.
 */
export const getAndroidVbaSurfaceRipple = ():
  | PressableProps['android_ripple']
  | undefined =>
  Platform.OS === 'android' ? ANDROID_SURFACE_RIPPLE : undefined;
