import { followersOptions, useSocialScope } from '#app/core/Social';
import { useConnectionPage } from '../../hooks/useConnectionPage';
import type { FollowerConnection } from './types';

export interface UseFollowersOptions {
  /** Omit the target for the viewer's inbound connections. */
  addressOrId?: string;
  mutuals?: boolean;
  enabled?: boolean;
}

export interface UseFollowersResult {
  followers: FollowerConnection[];
  count: number | undefined;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export const useFollowers = ({
  addressOrId,
  mutuals,
  enabled,
}: UseFollowersOptions = {}): UseFollowersResult => {
  const scope = useSocialScope();
  const { rows, count, isLoading, error, refresh } = useConnectionPage(
    followersOptions(addressOrId, mutuals, scope),
    scope,
    enabled,
  );
  return { followers: rows, count, isLoading, error, refresh };
};

export default useFollowers;
