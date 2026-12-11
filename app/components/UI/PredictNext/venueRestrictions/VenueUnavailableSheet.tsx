import React, { useCallback, useRef } from 'react';
import {
  BottomSheet,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import BottomSheetHeaderGlass from '../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { strings } from '../../../../../locales/i18n';
import { getVenueCapabilitySource } from '../capabilities/venueCapabilities';
import { PredictFlowSheetHost } from '../components/PredictFlowSheetHost';
import type { PredictVenueId } from '../types';
import { useVenueCategoryLabel } from './useVenueRestriction';
import { VenueUnavailableSheetTestIds } from './VenueUnavailableSheet.testIds';

interface VenueUnavailableSheetProps {
  venueId: PredictVenueId;
  /** The Event Category the rules block, when only that Category is. */
  category?: string;
  /** Called once the sheet has closed. */
  onClose: () => void;
}

/**
 * Shown in place of an action a Venue's location rules block. It names the
 * Venue, and the Category for a Category block, and says that Cash Out and
 * Withdraw still work. Modeled on the legacy Polymarket `PredictUnavailable`
 * sheet, without its terms link.
 */
export const VenueUnavailableSheet = ({
  venueId,
  category,
  onClose,
}: VenueUnavailableSheetProps) => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const close = useCallback(() => sheetRef.current?.onCloseBottomSheet(), []);
  const venue = getVenueCapabilitySource(venueId)?.displayName ?? venueId;
  const categoryLabel = useVenueCategoryLabel(venueId, category);
  const description = categoryLabel
    ? strings('predict_next.venue_unavailable.description_category', {
        category: categoryLabel,
        venue,
      })
    : strings('predict_next.venue_unavailable.description', { venue });

  return (
    <PredictFlowSheetHost onClose={close}>
      <BottomSheet
        ref={sheetRef}
        onClose={onClose}
        testID={VenueUnavailableSheetTestIds.SHEET}
      >
        <BottomSheetHeaderGlass onClose={close}>
          {strings('predict_next.venue_unavailable.title')}
        </BottomSheetHeaderGlass>
        <Box className="gap-6 px-4 pb-6">
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            testID={VenueUnavailableSheetTestIds.DESCRIPTION}
          >
            {description}
          </Text>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={close}
            testID={VenueUnavailableSheetTestIds.CLOSE}
          >
            {strings('predict_next.venue_unavailable.button')}
          </Button>
        </Box>
      </BottomSheet>
    </PredictFlowSheetHost>
  );
};
