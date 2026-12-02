import { AppState } from 'react-native';
import {
  addEventListener as addNetInfoEventListener,
  type NetInfoState,
} from '@react-native-community/netinfo';
import { isDeviceOnline, subscribeToNetworkTriggers } from './triggers';

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(),
}));

type NetInfoListener = (state: NetInfoState) => void;
type AppStateListener = (state: string) => void;

function netState(
  type: string,
  isConnected: boolean | null,
  isInternetReachable: boolean | null = true,
): NetInfoState {
  return { type, isConnected, isInternetReachable } as unknown as NetInfoState;
}

describe('subscribeToNetworkTriggers', () => {
  let netInfoListener: NetInfoListener;
  let appStateListener: AppStateListener;
  const unsubscribeNetInfo = jest.fn();
  const removeAppState = jest.fn();
  const handlers = { onNetworkChange: jest.fn(), onForeground: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(addNetInfoEventListener).mockImplementation((listener) => {
      netInfoListener = listener;
      return unsubscribeNetInfo;
    });
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, listener) => {
        appStateListener = listener as unknown as AppStateListener;
        return { remove: removeAppState };
      });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not trigger on the initial NetInfo state', () => {
    subscribeToNetworkTriggers(handlers);

    netInfoListener(netState('wifi', true));

    expect(handlers.onNetworkChange).not.toHaveBeenCalled();
  });

  it('triggers when the transport type changes', () => {
    subscribeToNetworkTriggers(handlers);
    netInfoListener(netState('wifi', true));

    netInfoListener(netState('cellular', true));

    expect(handlers.onNetworkChange).toHaveBeenCalledTimes(1);
  });

  it('triggers when a VPN transport appears', () => {
    subscribeToNetworkTriggers(handlers);
    netInfoListener(netState('wifi', true));

    netInfoListener(netState('vpn', true));

    expect(handlers.onNetworkChange).toHaveBeenCalledTimes(1);
  });

  it('does not trigger when only reachability flips on the same transport', () => {
    subscribeToNetworkTriggers(handlers);
    netInfoListener(netState('wifi', true, null));

    netInfoListener(netState('wifi', true, true));

    expect(handlers.onNetworkChange).not.toHaveBeenCalled();
  });

  it('does not trigger while offline, and triggers when connectivity returns', () => {
    subscribeToNetworkTriggers(handlers);
    netInfoListener(netState('wifi', true));

    netInfoListener(netState('none', false));
    expect(handlers.onNetworkChange).not.toHaveBeenCalled();
    expect(isDeviceOnline()).toBe(false);

    netInfoListener(netState('wifi', true));
    expect(handlers.onNetworkChange).toHaveBeenCalledTimes(1);
    expect(isDeviceOnline()).toBe(true);
  });

  it('treats an unknown connection state as online', () => {
    subscribeToNetworkTriggers(handlers);

    netInfoListener(netState('unknown', null));

    expect(isDeviceOnline()).toBe(true);
  });

  it('triggers a foreground check only when returning from the background', () => {
    subscribeToNetworkTriggers(handlers);

    appStateListener('inactive');
    appStateListener('active');
    expect(handlers.onForeground).not.toHaveBeenCalled();

    appStateListener('background');
    appStateListener('active');
    expect(handlers.onForeground).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes from both sources', () => {
    const unsubscribe = subscribeToNetworkTriggers(handlers);

    unsubscribe();

    expect(unsubscribeNetInfo).toHaveBeenCalled();
    expect(removeAppState).toHaveBeenCalled();
  });
});
