import React, { useCallback, useRef } from 'react';
import {
  BottomSheet,
  BottomSheetHeader,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { getVenueCapabilitySource } from '../capabilities/venueCapabilities';
import { PredictFlowSheetHost } from '../components/PredictFlowSheetHost';
import { useVenueStatus } from '../hooks/useVenueStatus';
import type { PredictVenueId } from '../types';
import { openPredictLink } from '../utils/openPredictLink';
import { useVenueCategoryLabel } from './useVenueRestriction';
import { useVenueSwitchOffer } from './useVenueSwitchOffer';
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
 * Withdraw still work. When all of the Venue is blocked and another Venue is
 * selectable, it offers that Venue instead, with the blocked Venue's terms.
 */
export const VenueUnavailableSheet = ({
  venueId,
  category,
  onClose,
}: VenueUnavailableSheetProps) => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const isSwitchingRef = useRef(false);
  const close = useCallback(() => sheetRef.current?.onCloseBottomSheet(), []);
  const venue = getVenueCapabilitySource(venueId)?.displayName ?? venueId;
  const categoryLabel = useVenueCategoryLabel(venueId, category);
  const isCategoryBlock = categoryLabel !== undefined;
  const { switchVenue, selectVenue } = useVenueSwitchOffer(venueId);
  const venueStatus = useVenueStatus(venueId, { enabled: !isCategoryBlock });
  const termsUrl = isCategoryBlock ? undefined : venueStatus.data?.termsUrl;
  const offersSwitch = !isCategoryBlock && switchVenue !== undefined;
  const switchVenueName = switchVenue
    ? (getVenueCapabilitySource(switchVenue)?.displayName ?? switchVenue)
    : undefined;
  const description = categoryLabel
    ? strings('predict_next.venue_unavailable.description_category', {
        category: categoryLabel,
        venue,
      })
    : offersSwitch && switchVenueName
      ? strings('predict_next.venue_unavailable.description_switch', {
          venue,
          alternative: switchVenueName,
        })
      : strings('predict_next.venue_unavailable.description', { venue });
  const bodyVariant = isCategoryBlock ? TextVariant.BodyMd : TextVariant.BodySm;

  const handleTermsPress = useCallback(() => {
    if (!termsUrl) {
      return;
    }
    // Opening the terms page must never break the sheet; the helper logs a
    // failure, so nothing is left to handle here.
    openPredictLink(termsUrl).catch(() => undefined);
  }, [termsUrl]);

  const handleSwitch = useCallback(() => {
    if (!switchVenue || isSwitchingRef.current) {
      return;
    }
    isSwitchingRef.current = true;
    if (sheetRef.current) {
      sheetRef.current.onCloseBottomSheet(() => selectVenue(switchVenue));
      return;
    }
    onClose();
    selectVenue(switchVenue);
  }, [onClose, selectVenue, switchVenue]);

  return (
    <PredictFlowSheetHost onClose={close}>
      <BottomSheet
        ref={sheetRef}
        onClose={onClose}
        testID={VenueUnavailableSheetTestIds.SHEET}
      >
        <BottomSheetHeader onClose={close}>
          {strings('predict_next.venue_unavailable.title')}
        </BottomSheetHeader>
        <Box className="gap-6 px-4 pb-6">
          <Box className="gap-1">
            <Text
              variant={bodyVariant}
              color={TextColor.TextAlternative}
              testID={VenueUnavailableSheetTestIds.DESCRIPTION}
            >
              {description}
            </Text>
            {termsUrl ? (
              <Text
                variant={bodyVariant}
                color={TextColor.PrimaryDefault}
                accessibilityRole="link"
                onPress={handleTermsPress}
                testID={VenueUnavailableSheetTestIds.TERMS_LINK}
              >
                {strings('predict_next.venue_unavailable.terms_link', {
                  venue,
                })}
              </Text>
            ) : null}
          </Box>
          {offersSwitch && switchVenueName ? (
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={handleSwitch}
              testID={VenueUnavailableSheetTestIds.SWITCH}
            >
              {strings('predict_next.venue_unavailable.switch_button', {
                alternative: switchVenueName,
              })}
            </Button>
          ) : (
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={close}
              testID={VenueUnavailableSheetTestIds.CLOSE}
            >
              {strings('predict_next.venue_unavailable.button')}
            </Button>
          )}
        </Box>
      </BottomSheet>
    </PredictFlowSheetHost>
  );
};
