// Reanimated 4.7 splits native Jest matcher declarations from its web entrypoint.
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';

declare module 'react-native-reanimated/lib/typescript/jestUtils' {
  export function getAnimatedStyle(
    ...args: Parameters<typeof getNativeAnimatedStyle>
  ): ReturnType<typeof getNativeAnimatedStyle>;
}
