import { useSelector } from 'react-redux';
import { selectPerpsLighterProviderEnabledFlag } from '../selectors/featureFlags';
import { isLighterProviderEnabled } from '../utils/lighterFeatureFlags';

/**
 * Whether Lighter can currently be routed to: the build includes it and the
 * remote flag is on. Redux-only, so it is safe outside the Perps stream
 * provider. Same condition as `usePerpsProvider().isProviderSelectorEnabled`.
 *
 * @returns True when a saved Lighter default can still be honored.
 */
export const usePerpsLighterAvailable = (): boolean => {
  const lighterEnabled = useSelector(selectPerpsLighterProviderEnabledFlag);
  return Boolean(lighterEnabled) && isLighterProviderEnabled();
};
