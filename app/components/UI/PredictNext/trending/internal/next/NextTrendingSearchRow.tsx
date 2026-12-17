import React, { useCallback, useMemo } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { formatPercentage } from '../../../../Predict/utils/format';
import { PredictEventValues } from '../../../analytics';
import { getEventTeamLogoVariant } from '../../../events/game';
import { TeamLogo } from '../../../events/shared/ui';
import type { PredictEvent } from '../../../types';
import { PredictTrendingTestIds } from '../../PredictTrending.testIds';
import { getTopOutcome } from './getTopOutcome';
import { useOpenNextTrendingEvent } from './useNextTrendingActions';

export interface NextTrendingSearchRowProps {
  event: PredictEvent;
}

/**
 * A next Venue's Event as an Explore search row, laid out as the Polymarket
 * row (`PredictMarketRowItem`): image, title, and the most likely Outcome's
 * chance. A Game without an Event image shows that Outcome's Team logo. A
 * press opens the Event through the `event` intent, attributed to
 * `explore_search`; Explore tracks the tap itself. Screen readers announce
 * it as a button named by its title and chance.
 */
export const NextTrendingSearchRow = ({
  event,
}: NextTrendingSearchRowProps) => {
  const tw = useTailwind();
  const openEvent = useOpenNextTrendingEvent(
    PredictEventValues.ENTRY_POINT.EXPLORE_SEARCH,
  );
  const topOutcome = useMemo(() => getTopOutcome(event), [event]);
  const handlePress = useCallback(() => {
    openEvent(event);
  }, [event, openEvent]);
  const chance = topOutcome
    ? strings('predict_next.trending.search_row_chance', {
        probability: formatPercentage(topOutcome.percent, { truncate: true }),
        outcome: topOutcome.label,
      })
    : undefined;

  let leading: React.ReactNode = null;
  if (event.imageUrl) {
    leading = (
      <Image
        source={{ uri: event.imageUrl }}
        style={tw.style('w-full h-full')}
        contentFit="cover"
        recyclingKey={event.imageUrl}
      />
    );
  } else if (topOutcome?.teamPresentation) {
    leading = (
      <TeamLogo
        {...topOutcome.teamPresentation}
        size="medium"
        variant={getEventTeamLogoVariant(event)}
      />
    );
  }

  return (
    <TouchableOpacity
      style={tw.style('flex-row items-center self-stretch py-2')}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={chance ? `${event.title}, ${chance}` : event.title}
      testID={PredictTrendingTestIds.searchRow(event.id)}
    >
      <Box className="size-10 items-center justify-center overflow-hidden rounded-full bg-muted">
        {leading}
      </Box>
      <View style={tw.style('flex-1 pl-4')}>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextDefault}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {event.title}
        </Text>
        {chance ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            style={tw.style('mt-0.5')}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {chance}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};
