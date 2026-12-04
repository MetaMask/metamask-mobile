import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { Position } from '@metamask/social-controllers';
import React, { useEffect, useMemo } from 'react';
import { AccessibilityInfo, TouchableOpacity, type View } from 'react-native';
import { strings } from '../../../../../../locales/i18n';
import DottedUnderline from '../../../../UI/DottedUnderline';
import { useTheme } from '../../../../../util/theme';
import PositionRow from '../../TraderProfileView/components/PositionRow';
import { PositionRowSkeleton } from '../../TraderProfileView/components/Skeletons';
import { sortPositions } from '../../TraderProfileView/utils/sortPositions';
import { MyProfileViewSelectorsIDs } from '../MyProfileView.testIds';
import { partitionUncountedPositions } from '../utils/partitionUncountedPositions';
import {
  filterPositionsByAsset,
  getProfilePositionsEmptyMessageKey,
  type ProfileAssetFilter,
} from '../utils/splitPositionsByType';

const POSITION_SKELETON_KEYS = ['s1', 's2', 's3', 's4'] as const;

const getPositionListKey = (position: Position): string =>
  position.positionId ?? `${position.tokenAddress}-${position.chain}`;

interface ProfilePositionsErrorProps {
  onRetry: () => void;
}

/**
 * Shown when the positions failed to load and nothing is listed. Screen
 * readers hear the title once each time it appears. The announcement is
 * explicit because iOS ignores `accessibilityLiveRegion`.
 */
const ProfilePositionsError: React.FC<ProfilePositionsErrorProps> = ({
  onRetry,
}) => {
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(
      strings('social_leaderboard.feed.error.title'),
    );
  }, []);

  return (
    <Box
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Center}
      className="w-full gap-3 px-4 py-16"
      testID={MyProfileViewSelectorsIDs.POSITIONS_ERROR}
    >
      <Text
        variant={TextVariant.HeadingSm}
        fontWeight={FontWeight.Bold}
        color={TextColor.TextDefault}
        className="text-center"
      >
        {strings('social_leaderboard.feed.error.title')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
        className="text-center"
      >
        {strings('social_leaderboard.feed.error.description')}
      </Text>
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Sm}
        onPress={onRetry}
        className="self-center"
        testID={MyProfileViewSelectorsIDs.POSITIONS_RETRY_BUTTON}
      >
        {strings('social_leaderboard.feed.error.retry')}
      </Button>
    </Box>
  );
};

export interface ProfilePositionsTabProps {
  positions: Position[];
  isLoading: boolean;
  error: string | null;
  isClosed: boolean;
  filter: ProfileAssetFilter;
  onPositionPress: (position: Position) => void;
  onRetry: () => void;
  /**
   * When true, flagged rows use the V1 subline treatment and stay pressable
   * so position history can open. Own profiles omit this so flagged data
   * stays a normal row.
   */
  showFlaggedState?: boolean;
  uncountedSectionRef?: React.Ref<View>;
  uncountedHeaderRef?: React.Ref<View>;
  onUncountedSectionLayout?: () => void;
  /** Opens the uncounted-positions explainer. */
  onUncountedHeaderPress?: () => void;
}

const ProfilePositionsTab: React.FC<ProfilePositionsTabProps> = ({
  positions,
  isLoading,
  error,
  isClosed,
  filter,
  onPositionPress,
  onRetry,
  showFlaggedState,
  uncountedSectionRef,
  uncountedHeaderRef,
  onUncountedSectionLayout,
  onUncountedHeaderPress,
}) => {
  const { colors } = useTheme();
  const tw = useTailwind();
  const { counted, uncounted } = useMemo(() => {
    // Every viewer, including the owner, pins flagged rows after the counted
    // list. `showFlaggedState` draws the subline treatment and still passes
    // presses through, so history can open. The owner omits it. The filter
    // applies inside the pin.
    const split = partitionUncountedPositions(positions);
    // Newest first within each section, matching the trader profile's default.
    const tab = isClosed ? 'closed' : 'open';

    return {
      counted: sortPositions(
        filterPositionsByAsset(split.counted, filter),
        'recent',
        tab,
      ),
      uncounted: sortPositions(
        filterPositionsByAsset(split.uncounted, filter),
        'recent',
        tab,
      ),
    };
  }, [filter, isClosed, positions]);
  const isEmpty = counted.length === 0 && uncounted.length === 0;
  const emptyMessage = strings(
    getProfilePositionsEmptyMessageKey(isClosed ? 'closed' : 'open', filter),
  );

  const uncountedAccessibilityLabel = strings(
    uncounted.length === 1
      ? 'social_leaderboard.my_profile.not_counted_section_a11y_one'
      : 'social_leaderboard.my_profile.not_counted_section_a11y_other',
    { count: uncounted.length },
  );
  const renderRows = (sectionPositions: Position[]) =>
    sectionPositions.map((position) => (
      <PositionRow
        key={getPositionListKey(position)}
        position={position}
        isClosed={isClosed}
        showTradeDate
        flaggedPresentation={showFlaggedState ? 'subline' : undefined}
        onPress={onPositionPress}
      />
    ));

  return (
    <Box paddingTop={4} testID={MyProfileViewSelectorsIDs.POSITIONS_LIST}>
      {error && isEmpty ? (
        <ProfilePositionsError onRetry={onRetry} />
      ) : isLoading && isEmpty ? (
        POSITION_SKELETON_KEYS.map((key) => <PositionRowSkeleton key={key} />)
      ) : isEmpty ? (
        <Box
          className="px-4 py-8"
          alignItems={BoxAlignItems.Center}
          testID={MyProfileViewSelectorsIDs.POSITIONS_EMPTY}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {emptyMessage}
          </Text>
        </Box>
      ) : (
        <>
          {renderRows(counted)}
          {uncounted.length > 0 ? (
            <Box
              ref={uncountedSectionRef}
              collapsable={false}
              onLayout={onUncountedSectionLayout}
              testID={MyProfileViewSelectorsIDs.UNCOUNTED_SECTION}
            >
              <TouchableOpacity
                ref={uncountedHeaderRef}
                accessibilityRole="button"
                accessibilityLabel={uncountedAccessibilityLabel}
                onPress={onUncountedHeaderPress}
                style={tw.style(
                  'min-h-11 self-start items-center justify-center px-4 py-2',
                )}
                testID={MyProfileViewSelectorsIDs.UNCOUNTED_SECTION_HEADER}
              >
                <DottedUnderline
                  color={colors.text.default}
                  twClassName="self-start shrink-0"
                >
                  <Text
                    variant={TextVariant.BodySm}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.TextDefault}
                    numberOfLines={1}
                    className="-mt-0.5 shrink-0"
                  >
                    {strings(
                      'social_leaderboard.my_profile.not_counted_in_pnl',
                    )}
                  </Text>
                </DottedUnderline>
              </TouchableOpacity>
              {renderRows(uncounted)}
            </Box>
          ) : null}
        </>
      )}
    </Box>
  );
};

export default ProfilePositionsTab;
