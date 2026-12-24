import { createContext, useContext, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { selectPerpsPersistentChartEnabledFlag } from '../../selectors/featureFlags';

/**
 * Set by `PerpsChartPortalContainer` once per Perps stack, so the portal and
 * every chart section agree even if the remote flag changes mid-session.
 */
export const PerpsPersistentChartContext = createContext(false);

/** Whether the market chart is kept alive across market screens. */
export const usePerpsPersistentChart = (): boolean =>
  useContext(PerpsPersistentChartContext);

/**
 * Whether the persistent chart may be used: the remote flag is on and the
 * device is not low-end, where a WebView that outlives its screen costs more
 * than it saves. An unknown tier (null) is not treated as low.
 */
export const useIsPersistentChartAllowed = (): boolean => {
  const isEnabled = useSelector(selectPerpsPersistentChartEnabledFlag);
  const isLowEnd = useMemo(() => getHardwareTier() === 'LOW', []);
  return isEnabled && !isLowEnd;
};
