import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { selectKalshiOnboardingStatusOwner } from '../accountReadiness';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { resolveVenueAuthProfile } from '../config/predictConfig';
import { selectPredictConfig } from '../selectors/predictConfig';
import type { PredictVenueId } from '../types';
import { createKalshiActivationClient } from './createKalshiActivationClient';
import { selectKalshiKycStatus } from './selectKalshiKycStatus';
import {
  useKalshiActivationStatus,
  type KalshiActivationStatusRead,
} from './useKalshiActivationStatus';

/**
 * Owns the Kalshi onboarding status read on focus and after KYC approval. It needs
 * only the user's auth, not a payout wallet, so Account Readiness can tell an
 * approved KYC decision apart before the activation card can show.
 *
 * @param venueId - The Venue Home shows. Only Kalshi reads.
 * @returns The read, for the activation card.
 */
export const useHomeKalshiActivationStatus = (
  venueId: PredictVenueId,
): KalshiActivationStatusRead => {
  const config = useSelector(selectPredictConfig);
  const signedIn = useSelector(selectIsSignedIn);
  const unlocked = useSelector(selectIsUnlocked);
  const enabled = Boolean(
    venueId === KALSHI_VENUE_ID &&
      resolveVenueAuthProfile(config) &&
      signedIn &&
      unlocked,
  );
  const owner = useSelector(selectKalshiOnboardingStatusOwner);
  const kycStatus = useSelector(selectKalshiKycStatus);
  const networkTier = useNetworkTier();
  const client = useMemo(
    () => (enabled ? createKalshiActivationClient() : undefined),
    [enabled],
  );
  return useKalshiActivationStatus({
    client,
    enabled,
    owner,
    pollEnabled: kycStatus === 'approved',
    networkTier,
  });
};
