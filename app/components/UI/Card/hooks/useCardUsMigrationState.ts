import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { selectRemoteFeatureFlags } from '../../../../selectors/featureFlagController';
import {
  resolveCardUsMigrationState,
  type CardRemoteFeatureFlags,
  type CardUkMigrationState,
} from '../../../../selectors/featureFlagController/card';

/**
 * Live US migration phase.
 *
 * Re-resolves on focus and pull-to-refresh so `endDate` starts forced mode
 * without waiting for a new remote flag bag. The flag is off by default.
 */
export function useCardUsMigrationState(): {
  state: CardUkMigrationState;
  refresh: () => void;
} {
  const remoteFeatureFlags = useSelector(selectRemoteFeatureFlags);
  const [evaluationTime, setEvaluationTime] = useState(() => new Date());

  const refresh = useCallback(() => {
    setEvaluationTime(new Date());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const state = useMemo(
    () =>
      resolveCardUsMigrationState(
        remoteFeatureFlags as CardRemoteFeatureFlags,
        evaluationTime,
      ),
    [remoteFeatureFlags, evaluationTime],
  );

  return { state, refresh };
}
