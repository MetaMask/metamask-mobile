import { useSelector } from 'react-redux';
import { selectRemoteFeatureFlagControllerState } from '../../../../selectors/featureFlagController';
import { selectGeolocationStatus } from '../../../../selectors/geolocationController';
import { MONEY_AS_DEFAULT_DESTINATION_AB_KEY } from '../utils/moneyAsDefaultDestinationAbTestConfig';

export const MONEY_AS_DEFAULT_DEST_READY_TIMEOUT_MS = 10_000;

const isMoneyAsDefaultDestReady = ({
  cacheTimestamp,
  hasAbTestFlag,
  geolocationStatus,
}: {
  cacheTimestamp?: number;
  hasAbTestFlag: boolean;
  geolocationStatus?: 'error' | 'loading' | 'complete' | 'idle' | null;
}) =>
  ((cacheTimestamp ?? 0) > 0 || hasAbTestFlag) &&
  geolocationStatus !== 'idle' &&
  geolocationStatus !== 'loading';

/**
 * True when remote flags and geo have resolved enough to choose money vs
 * chain-default dest. Missing AB flag still looks like control, so do not
 * treat empty flags as a final assignment.
 */
export const useMoneyAsDefaultDestReady = () => {
  const flagsController = useSelector(selectRemoteFeatureFlagControllerState);
  const geolocationStatus = useSelector(selectGeolocationStatus);
  const flags = flagsController?.remoteFeatureFlags ?? {};
  const thresholdGroups = flagsController?.featureFlagThresholdGroups ?? {};

  return isMoneyAsDefaultDestReady({
    cacheTimestamp: flagsController?.cacheTimestamp,
    hasAbTestFlag:
      MONEY_AS_DEFAULT_DESTINATION_AB_KEY in flags ||
      MONEY_AS_DEFAULT_DESTINATION_AB_KEY in thresholdGroups,
    geolocationStatus,
  });
};
