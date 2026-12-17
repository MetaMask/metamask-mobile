import React, { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useReducedMotion,
} from 'react-native-reanimated';
import PredictNextStack from '../PredictNextStack';
import {
  PredictImplementationSwitch,
  usePredictImplementation,
} from '../../implementation';
import { useReportResolvedVenueChange } from '../../analytics/useVenueEvents';
import LegacyPredictScreenStack from '../../../Predict/routes';

const VENUE_SWITCH_FADE_MS = 200;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

const PredictRoot = () => {
  // Legacy Predict has no visit, so a Venue the app picked on its own is
  // reported here; PredictNext reports it from inside its visit.
  useReportResolvedVenueChange('legacy');

  const resolution = usePredictImplementation();
  const isReducedMotion = useReducedMotion();
  const activeKey =
    resolution.status === 'resolving'
      ? 'resolving'
      : resolution.implementation === 'legacy'
        ? 'legacy'
        : `next:${resolution.venueId}`;

  const previousResolvedKeyRef = useRef<string | null>(
    activeKey === 'resolving' ? null : activeKey,
  );
  const isVenueSwitch =
    activeKey !== 'resolving' &&
    previousResolvedKeyRef.current !== null &&
    previousResolvedKeyRef.current !== activeKey;

  useEffect(() => {
    if (activeKey !== 'resolving') {
      previousResolvedKeyRef.current = activeKey;
    }
  }, [activeKey]);

  const entering =
    isVenueSwitch && !isReducedMotion
      ? FadeIn.duration(VENUE_SWITCH_FADE_MS).easing(Easing.out(Easing.cubic))
      : undefined;

  return (
    <Animated.View key={activeKey} style={styles.container} entering={entering}>
      <PredictImplementationSwitch
        legacy={<LegacyPredictScreenStack />}
        next={<PredictNextStack />}
        resolving={null}
      />
    </Animated.View>
  );
};

export default PredictRoot;
