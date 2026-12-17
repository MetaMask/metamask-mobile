import { useSelector } from 'react-redux';
import type { PerpsProviderType } from '@metamask/perps-controller';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { selectPerpsLighterProviderEnabledFlag } from '../selectors/featureFlags';
import { isLighterProviderEnabled } from '../utils/lighterFeatureFlags';

/**
 * Venue to badge on a position or order row. A position or order lives on one
 * venue, so it is badged whenever more than one venue is available (same
 * condition as `usePerpsProvider().isMultiProviderEnabled`, which is the
 * source of truth: keep the two in sync). Redux-only, so it
 * is safe outside the Perps stream provider and cheap in list rows.
 *
 * @param providerId - Provider of the position or order.
 * @returns The provider to badge, or undefined when multi-provider is off.
 */
export const usePerpsVenueBadgeProviderId = (
  providerId?: PerpsProviderType,
): PerpsProviderType | undefined => {
  const lighterEnabled = useSelector(selectPerpsLighterProviderEnabledFlag);
  if (!lighterEnabled || !isLighterProviderEnabled()) {
    return undefined;
  }
  return providerId ?? PROVIDER_CONFIG.DefaultProvider;
};
