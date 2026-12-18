import { followingOptions, useSocialScope } from '#app/core/Social';
import { useConnectionPage } from '../../hooks/useConnectionPage';

export interface FollowedTrader {
  id: string;
  username: string;
  address: string;
  avatarUri?: string;
  verified?: boolean;
}

export interface UseFollowedTradersOptions {
  enabled?: boolean;
}

export interface UseFollowedTradersResult {
  traders: FollowedTrader[];
  /** Undefined until the viewer's list has loaded. */
  count: number | undefined;
  /** Only a complete list can establish that nobody is followed. */
  isComplete: boolean;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export const useFollowedTraders = (
  options?: UseFollowedTradersOptions,
): UseFollowedTradersResult => {
  const scope = useSocialScope();
  const { rows, complete, ...state } = useConnectionPage(
    followingOptions(scope),
    scope,
    options?.enabled,
  );
  return { traders: rows, isComplete: complete, ...state };
};

export default useFollowedTraders;
