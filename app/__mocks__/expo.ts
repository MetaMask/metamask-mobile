import { View } from 'react-native';

export {
  EventEmitter,
  NativeModule,
  requireNativeModule,
  requireOptionalNativeModule,
} from 'expo-modules-core';

export const requireNativeView = jest.fn(() => View);
export const reloadAppAsync = jest.fn().mockResolvedValue(undefined);
