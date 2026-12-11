import { useSyncExternalStore } from 'react';
import {
  getFormattingLocale,
  subscribeToDeviceRegionChanges,
} from '../../util/locale';

// App language combined with the device region, e.g. "en-DE".
export function useFormattingLocale() {
  return useSyncExternalStore(
    subscribeToDeviceRegionChanges,
    getFormattingLocale,
  );
}
