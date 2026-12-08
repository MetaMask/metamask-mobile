import React from 'react';
import {
  Box,
  Button,
  ButtonVariant,
  Text,
} from '@metamask/design-system-react-native';
import type { PredictVenueCapabilities } from '../../../capabilities';
import { useTrackVenueUnavailable } from '../../../analytics/useVenueEvents';
import type { PredictVenueUnavailableReport } from '../../../analytics/venueEvents';
import type { PredictVenueId } from '../../../types';
import { strings } from '../../../../../../../locales/i18n';
import { PredictHomeTestIds } from '../PredictHome.testIds';

interface HomeSectionsStatusProps {
  venueId: PredictVenueId;
  capabilities: PredictVenueCapabilities;
  /** Whether any Home section's Feed key is supported. */
  hasSections: boolean;
}

/** The `Predict Venue Unavailable` report for what this component shows. */
const toUnavailableReport = (
  venueId: PredictVenueId,
  capabilities: PredictVenueCapabilities,
  hasSections: boolean,
): PredictVenueUnavailableReport | undefined => {
  if (capabilities.status === 'unavailable') {
    return {
      venueId,
      reason: 'catalog_unavailable',
      catalogReason: capabilities.reason,
      attemptedAction: 'browse',
    };
  }
  if (capabilities.status === 'ready' && !hasSections) {
    return {
      venueId,
      reason: 'no_supported_sections',
      attemptedAction: 'browse',
    };
  }
  return undefined;
};

/**
 * What Home shows in place of its Feed sections while the Venue's
 * capabilities are unresolved, failed, or support none of them. Renders
 * nothing once at least one section is supported.
 */
export const HomeSectionsStatus = ({
  venueId,
  capabilities,
  hasSections,
}: HomeSectionsStatusProps) => {
  useTrackVenueUnavailable(
    toUnavailableReport(venueId, capabilities, hasSections),
  );
  if (capabilities.status === 'loading') {
    return (
      <Box testID={PredictHomeTestIds.SECTIONS_LOADING} className="gap-3">
        <Box className="h-6 w-24 rounded bg-muted" />
        <Box className="h-32 rounded-xl bg-muted" />
        <Box className="h-32 rounded-xl bg-muted" />
      </Box>
    );
  }
  if (
    capabilities.status === 'unavailable' &&
    capabilities.reason === 'error'
  ) {
    return (
      <Box
        testID={PredictHomeTestIds.SECTIONS_ERROR}
        className="items-start gap-2 py-4"
      >
        <Text>{strings('predict_next.home_sections.error')}</Text>
        <Button
          testID={PredictHomeTestIds.SECTIONS_RETRY}
          variant={ButtonVariant.Tertiary}
          onPress={capabilities.retry}
        >
          {strings('predict_next.home_sections.retry')}
        </Button>
      </Box>
    );
  }
  if (hasSections) {
    return null;
  }
  return (
    <Box testID={PredictHomeTestIds.SECTIONS_UNAVAILABLE} className="py-4">
      <Text>{strings('predict_next.home_sections.unavailable')}</Text>
    </Box>
  );
};
