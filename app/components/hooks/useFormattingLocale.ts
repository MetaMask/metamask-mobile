import { useSyncExternalStore } from 'react';
import {
  getFormattingLocale,
  subscribeToFormattingLocaleChanges,
} from '../../util/locale';

// App language, plus the device region when mobileRegionFormatting is on, e.g. "en-DE".
export function useFormattingLocale() {
  return useSyncExternalStore(
    subscribeToFormattingLocaleChanges,
    getFormattingLocale,
  );
}
