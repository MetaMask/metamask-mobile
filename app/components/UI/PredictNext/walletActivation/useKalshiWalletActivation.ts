import { useCallback, useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';
import { v4 as uuidv4 } from 'uuid';
import type { KalshiOnboardingClient } from '../adapters/remote/KalshiOnboardingClient';
import type { KalshiWalletNetwork } from './walletActivationConfig';
import {
  describeWalletActivationFailure,
  initialWalletActivationState,
  walletActivationReducer,
  type WalletActivationState,
} from './kalshiWalletActivationMachine';

export const ACTIVATE_POLL_LIMIT_MS = 60_000;
export type KalshiActivationApi = Pick<
  KalshiOnboardingClient,
  'activate' | 'getStatus'
>;
export interface UseKalshiWalletActivationOptions {
  client: KalshiActivationApi;
  walletAddress?: string;
  network: KalshiWalletNetwork;
  pollIntervalMs: number;
  canPoll?: () => boolean;
  onActivated: () => void;
  newKey?: () => string;
  now?: () => number;
}
export interface PinnedDestination {
  walletAddress: string;
  network: KalshiWalletNetwork;
  key: string;
}
export interface KalshiWalletActivation {
  state: WalletActivationState;
  activate: () => void;
  retry: () => void;
  pinnedDestination?: PinnedDestination;
}
export const useKalshiWalletActivation = (
  options: UseKalshiWalletActivationOptions,
): KalshiWalletActivation => {
  const [state, dispatch] = useReducer(
    walletActivationReducer,
    initialWalletActivationState,
  );
  const inputs = useRef(options);
  inputs.current = options;
  const pinned = useRef<PinnedDestination | undefined>(undefined);
  const running = useRef(false);
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      generation.current += 1;
      clearTimeout(timer.current);
    },
    [],
  );
  const run = useCallback(() => {
    const destination = pinned.current;
    if (!destination || running.current) return;
    running.current = true;
    const currentGeneration = generation.current;
    const current = () => currentGeneration === generation.current;
    dispatch({ type: 'busy' });
    const execute = async () => {
      await inputs.current.client.activate(
        destination.walletAddress,
        destination.network,
        destination.key,
      );
      if (!current()) return;
      const deadline =
        (inputs.current.now ?? Date.now)() + ACTIVATE_POLL_LIMIT_MS;
      while ((inputs.current.now ?? Date.now)() < deadline) {
        await new Promise<void>((resolve) => {
          timer.current = setTimeout(resolve, inputs.current.pollIntervalMs);
        });
        if (!current()) return;
        if ((inputs.current.now ?? Date.now)() >= deadline) break;
        if (inputs.current.canPoll && !inputs.current.canPoll())
          throw new Error('Network unavailable');
        if (AppState.currentState !== 'active') continue;
        const status = await inputs.current.client.getStatus();
        if (!current()) return;
        if (status.state === 'active') {
          dispatch({ type: 'activated' });
          inputs.current.onActivated();
          return;
        }
      }
      if (current()) dispatch({ type: 'timed_out' });
    };
    execute()
      .catch((error: unknown) => {
        if (!current()) return;
        const failure = describeWalletActivationFailure(error);
        if (!failure.retryable) pinned.current = undefined;
        dispatch({ type: 'failed', failure });
      })
      .finally(() => {
        if (current()) running.current = false;
      });
  }, []);
  const activate = useCallback(() => {
    if (!pinned.current) {
      const { walletAddress, network, newKey = uuidv4 } = inputs.current;
      if (!walletAddress) return;
      pinned.current = { walletAddress, network, key: newKey() };
    }
    run();
  }, [run]);
  return { state, activate, retry: run, pinnedDestination: pinned.current };
};
