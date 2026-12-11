import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type Position,
} from '@metamask/perps-controller';
import type { Position as SocialPosition } from '@metamask/social-controllers';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import Engine from '../../../../core/Engine';
import { areAddressesEqual } from '../../../../util/address';
import { resolveSocialProfileId } from '../../../../util/social/getSocialProfileId';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../hooks/useNetworkTier';
import {
  getHardwareTier,
  type HardwareTier,
} from '../../../../util/deviceCapability';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectSelectedInternalAccountByScope } from '../../../../selectors/multichainAccounts/accounts';
import { getLinkedEvmAddress } from '../../../../selectors/profileController';
import { useProfileController } from '../../../Views/SocialLeaderboard/ManageProfileView/hooks/useProfileController';
import { isProfileNotFoundError } from '../../../Views/SocialLeaderboard/MyProfileView/utils/isProfileNotFoundError';
import { useTraderPositions } from '../../../Views/SocialLeaderboard/TraderProfileView/hooks/useTraderPositions';
import type { OpenComposerOptions } from '../../../Views/SocialLeaderboard/hooks/useOpenSocialPostComposer';
import {
  HYPERLIQUID_CHAIN_NAME,
  getPerpPositionDirection,
  isPerpPosition,
} from '../../SocialFeed/utils/perp';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import {
  PERPS_SHARE_POSITION_INTERACTION_TYPE,
  type PerpsSharePositionSource,
} from '../Views/PerpsSharePositionView/PerpsSharePositionView.constants';
import { usePerpsSocialEnabled } from './usePerpsSocialEnabled';

const PERPS_SHARE_SOCIAL_PROFILE_QUERY_KEY = [
  'perps',
  'shareSocialProfile',
] as const;
const PERPS_ACCOUNT_SCOPE = 'eip155:1';

type PerpsPostDirection = 'long' | 'short';

export const getPerpsShareDirection = (
  position: Position,
): PerpsPostDirection =>
  Number.parseFloat(position.size) > 0 ? 'long' : 'short';

export const findIndexedPerpsSocialPosition = ({
  position,
  accountAddress,
  linkedAddress,
  openPositions,
}: {
  position: Position;
  accountAddress?: string;
  linkedAddress: string | null;
  openPositions: SocialPosition[];
}): SocialPosition | undefined => {
  if (
    !linkedAddress ||
    accountAddress === undefined ||
    !areAddressesEqual(accountAddress, linkedAddress)
  ) {
    return undefined;
  }

  const providerId = position.providerId ?? PROVIDER_CONFIG.DefaultProvider;
  if (providerId !== PROVIDER_CONFIG.DefaultProvider) {
    return undefined;
  }

  const direction = getPerpsShareDirection(position);
  return openPositions.find(
    (candidate) =>
      isPerpPosition(candidate) &&
      candidate.chain?.toLowerCase() === HYPERLIQUID_CHAIN_NAME &&
      candidate.tokenSymbol === position.symbol &&
      getPerpPositionDirection(candidate) === direction,
  );
};

interface PostPerpsPositionToFeedParams {
  socialPosition: SocialPosition;
  symbol: string;
  direction: PerpsPostDirection;
  /** Button that started the post. Sent as `source` and as the composer's `post_trigger` when known. */
  source?: PerpsSharePositionSource;
  track: (
    event: (typeof MetaMetricsEvents)['PERPS_UI_INTERACTION'],
    properties: Record<string, string>,
  ) => void;
  openComposer: (options: OpenComposerOptions) => void;
}

export const postPerpsPositionToFeed = ({
  socialPosition,
  symbol,
  direction,
  source,
  track,
  openComposer,
}: PostPerpsPositionToFeedParams): void => {
  track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
    [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
      PERPS_SHARE_POSITION_INTERACTION_TYPE.POST_TO_METAMASK,
    [PERPS_EVENT_PROPERTY.ASSET]: symbol,
    [PERPS_EVENT_PROPERTY.DIRECTION]:
      direction === 'long'
        ? PERPS_EVENT_VALUE.DIRECTION.LONG
        : PERPS_EVENT_VALUE.DIRECTION.SHORT,
    ...(source ? { [PERPS_EVENT_PROPERTY.SOURCE]: source } : {}),
  });
  openComposer({
    position: socialPosition,
    entryPoint: 'perps',
    ...(source ? { postTrigger: source } : {}),
  });
};

interface UnindexedPositionRefresh {
  intervalMs: number;
  maxAttempts: number;
}

export const DEFAULT_UNINDEXED_POSITION_REFRESH: UnindexedPositionRefresh = {
  intervalMs: 3_000,
  maxAttempts: 10,
};
export const SLOW_CELLULAR_UNINDEXED_POSITION_REFRESH: UnindexedPositionRefresh =
  { intervalMs: 15_000, maxAttempts: 4 };
export const LOW_END_SLOW_CELLULAR_UNINDEXED_POSITION_REFRESH: UnindexedPositionRefresh =
  { intervalMs: 30_000, maxAttempts: 3 };

/**
 * How often to reload social open positions while a live position is not
 * indexed yet. Offline skips the reload. Unknown hardware is not treated as
 * low-end, and an unknown network uses the default cadence.
 */
export const getUnindexedPositionRefresh = ({
  hardwareTier,
  networkTier,
}: {
  hardwareTier: HardwareTier | null;
  networkTier: NetworkTier | null;
}): UnindexedPositionRefresh | undefined => {
  if (networkTier === 'NONE') {
    return undefined;
  }
  if (networkTier === 'SLOW_CELLULAR') {
    return hardwareTier === 'LOW'
      ? LOW_END_SLOW_CELLULAR_UNINDEXED_POSITION_REFRESH
      : SLOW_CELLULAR_UNINDEXED_POSITION_REFRESH;
  }
  return DEFAULT_UNINDEXED_POSITION_REFRESH;
};

/**
 * Filter that matches every `SocialService` cache entry of a trader's open
 * positions, whatever the chain, limit, or page. The service keys its entries
 * as `[action, addressOrId, chain, sort, limit, page]`, so this prefix reaches
 * them. The UI query keys have a different shape and never match them.
 */
export const getSocialOpenPositionsCacheFilter = (
  addressOrId: string,
): { queryKey: [string, string]; refetchType: 'none' } => ({
  queryKey: ['SocialService:fetchOpenPositions', addressOrId],
  refetchType: 'none',
});

export interface UsePerpsCanPostPositionResult {
  accountAddress?: string;
  canPost: (position: Position, accountAddress?: string) => boolean;
  findSocialPosition: (
    position: Position,
    accountAddress?: string,
  ) => SocialPosition | undefined;
}

export const usePerpsCanPostPosition = (
  watchPosition?: Position | null,
): UsePerpsCanPostPositionResult => {
  const isSocialFeedAvailable = usePerpsSocialEnabled();
  const isSignedIn = useSelector(selectIsSignedIn);
  const accountAddress = useSelector(selectSelectedInternalAccountByScope)(
    PERPS_ACCOUNT_SCOPE,
  )?.address;
  const { profile: socialProfile, fetchAndUpdateProfile } =
    useProfileController();
  const shouldLookUpProfile =
    isSocialFeedAvailable && isSignedIn && socialProfile === undefined;

  const { data: lookedUpProfileId } = useQuery({
    queryKey: [...PERPS_SHARE_SOCIAL_PROFILE_QUERY_KEY, isSignedIn],
    queryFn: async () => {
      // A failed session lookup must reject so it is not cached as "no profile".
      const profileId = resolveSocialProfileId(
        await Engine.context.AuthenticationController.getSessionProfile(),
      );
      if (!profileId) {
        return null;
      }
      try {
        await fetchAndUpdateProfile(profileId);
        return profileId;
      } catch (error) {
        if (isProfileNotFoundError(error)) {
          return null;
        }
        throw error;
      }
    },
    enabled: shouldLookUpProfile,
    staleTime: Infinity,
    retry: false,
  });

  const hasProfile = socialProfile !== undefined || Boolean(lookedUpProfileId);
  const linkedAddress = socialProfile
    ? getLinkedEvmAddress(socialProfile.linkedAddresses)
    : null;
  const { openPositions, refetchOpen } = useTraderPositions(
    isSocialFeedAvailable && linkedAddress ? linkedAddress : '',
  );
  const refetchOpenRef = useRef(refetchOpen);
  refetchOpenRef.current = refetchOpen;
  const networkTier = useNetworkTier();
  const [hardwareTier] = useState((): HardwareTier | null => getHardwareTier());
  const refresh = useMemo(
    () => getUnindexedPositionRefresh({ hardwareTier, networkTier }),
    [hardwareTier, networkTier],
  );

  const findSocialPosition = useCallback(
    (position: Position, shareAccount = accountAddress) => {
      if (!isSocialFeedAvailable || !hasProfile) {
        return undefined;
      }
      return findIndexedPerpsSocialPosition({
        position,
        accountAddress: shareAccount,
        linkedAddress,
        openPositions,
      });
    },
    [
      accountAddress,
      hasProfile,
      isSocialFeedAvailable,
      linkedAddress,
      openPositions,
    ],
  );

  const watchSymbol = watchPosition?.symbol;
  const watchDirection = watchPosition
    ? getPerpsShareDirection(watchPosition)
    : undefined;
  const watchProvider =
    watchPosition?.providerId ?? PROVIDER_CONFIG.DefaultProvider;
  const indexedWatchPosition = watchPosition
    ? findSocialPosition(watchPosition)
    : undefined;
  const shouldRefreshIndex = Boolean(
    watchPosition &&
      refresh &&
      isSocialFeedAvailable &&
      hasProfile &&
      watchProvider === PROVIDER_CONFIG.DefaultProvider &&
      linkedAddress &&
      accountAddress !== undefined &&
      areAddressesEqual(accountAddress, linkedAddress) &&
      !indexedWatchPosition,
  );

  useEffect(() => {
    if (!shouldRefreshIndex || !refresh || !linkedAddress) {
      return undefined;
    }
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const reloadOpenPositions = async (): Promise<void> => {
      // SocialService caches positions under its own key for a minute, so a
      // UI refetch alone keeps returning the list from before the fill. A
      // failed invalidation still reloads: it only returns the cached list.
      try {
        await Engine.context.SocialService.invalidateQueries(
          getSocialOpenPositionsCacheFilter(linkedAddress),
        );
      } catch {
        // Best effort. The next interval tries again.
      }
      await refetchOpenRef.current();
    };
    const pull = (): void => {
      if (cancelled) {
        return;
      }
      attempts += 1;
      reloadOpenPositions().catch(() => undefined);
      if (attempts >= refresh.maxAttempts) {
        return;
      }
      timer = setTimeout(pull, refresh.intervalMs);
    };
    pull();
    return (): void => {
      cancelled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [
    linkedAddress,
    refresh,
    shouldRefreshIndex,
    watchDirection,
    watchProvider,
    watchSymbol,
  ]);

  const canPost = useCallback(
    (position: Position, shareAccount = accountAddress) =>
      findSocialPosition(position, shareAccount) !== undefined,
    [accountAddress, findSocialPosition],
  );

  return {
    accountAddress,
    canPost,
    findSocialPosition,
  };
};
