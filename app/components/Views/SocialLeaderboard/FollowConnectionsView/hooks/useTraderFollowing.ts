import { traderFollowingOptions, useSocialScope } from '#app/core/Social';
import { useConnectionPage } from '../../hooks/useConnectionPage';
import type { FollowedTrader } from '../../NotificationPreferences/hooks';

export interface UseTraderFollowingOptions {
  addressOrId: string;
  enabled?: boolean;
}

export interface UseTraderFollowingResult {
  traders: FollowedTrader[];
  count: number | undefined;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export const useTraderFollowing = ({
  addressOrId,
  enabled = true,
}: UseTraderFollowingOptions): UseTraderFollowingResult => {
  const scope = useSocialScope();
  const { rows, count, isLoading, error, refresh } = useConnectionPage(
    traderFollowingOptions(addressOrId, scope),
    scope,
    enabled && Boolean(addressOrId),
  );
  return { traders: rows, count, isLoading, error, refresh };
};

export default useTraderFollowing;
