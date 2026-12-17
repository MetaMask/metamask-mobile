import { useSyncExternalStore } from 'react';
import { getIsOnPhoneCall, subscribeToPhoneCallState } from './callState';

export const useIsOnPhoneCall = (): boolean =>
  useSyncExternalStore(subscribeToPhoneCallState, getIsOnPhoneCall);
