import React, { useCallback } from 'react';
import {
  SectionHeader as MMDSSectionHeader,
  Text,
  TextVariant,
  TextColor,
  Box,
} from '@metamask/design-system-react-native';
import {
  trackExploreSectionSeeAll,
  type ExploreTabName,
  type ExploreSectionName,
} from '../search/analytics';
import type { PredictActiveVenueAnalyticsProperties } from '../../../UI/PredictNext';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  /** When provided, the title becomes tappable with a trailing chevron. */
  onViewAll?: () => void;
  testID?: string;
  /** Tab context for analytics — required when onViewAll is set. */
  tabName?: ExploreTabName;
  /** Section context for analytics — required when onViewAll is set. */
  sectionName?: ExploreSectionName;
  /** The Active Venue, sent with a Predictions section's View all. */
  predictActiveVenueProperties?: PredictActiveVenueAnalyticsProperties;
  /** Extra Tailwind classes for the title row (e.g. bottom padding overrides). */
  titleClassName?: string;
  /** @deprecated Use `titleClassName` instead. */
  titleTwClassName?: string;
  /** Extra Tailwind classes for the optional subtitle. */
  subtitleClassName?: string;
  /** @deprecated Use `subtitleClassName` instead. */
  subtitleTwClassName?: string;
}

const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  onViewAll,
  testID,
  tabName,
  sectionName,
  predictActiveVenueProperties,
  titleClassName,
  titleTwClassName,
  subtitleClassName,
  subtitleTwClassName,
}) => {
  const handleViewAll = useCallback(() => {
    if (tabName && sectionName) {
      trackExploreSectionSeeAll({
        tabName,
        sectionName,
        predictActiveVenueProperties,
      });
    }
    onViewAll?.();
  }, [onViewAll, tabName, sectionName, predictActiveVenueProperties]);

  const resolvedTitleClassName =
    titleClassName ?? titleTwClassName ?? (subtitle ? 'pb-1' : undefined);
  const resolvedSubtitleClassName =
    subtitleClassName ??
    subtitleTwClassName ??
    (subtitle ? 'mb-3 px-4' : undefined);

  return (
    <Box>
      <MMDSSectionHeader
        testID={testID}
        title={title}
        isInteractive={Boolean(onViewAll)}
        onPress={onViewAll ? handleViewAll : undefined}
        className={resolvedTitleClassName}
      />
      {subtitle ? (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          className={resolvedSubtitleClassName}
        >
          {subtitle}
        </Text>
      ) : null}
    </Box>
  );
};

export default SectionHeader;
