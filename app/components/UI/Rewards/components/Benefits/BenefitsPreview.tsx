import {
  Box,
  BoxFlexDirection,
  BoxJustifyContent,
  Icon,
  IconColor,
  IconName,
  IconSize,
  SectionHeader,
  Skeleton,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import { REWARDS_VIEW_SELECTORS } from '../../Views/RewardsView.constants';
import { useHorizontalSafeAreaBleed } from '../../../../../util/prototypes/horizontalSafeArea';
import { useSelector } from 'react-redux';
import {
  selectBenefits,
  selectBenefitsLoading,
} from '../../../../../reducers/rewards/selectors.ts';
import { useBenefits } from '../../hooks/useBenefits.ts';
import BenefitCard, {
  BENEFIT_PREVIEW_CARD_HEIGHT,
  BENEFIT_PREVIEW_CARD_WIDTH,
} from './BenefitCard.tsx';
import Routes from '../../../../../constants/navigation/Routes.ts';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import BenefitEmptyList from './BenefitEmptyList.tsx';

const BENEFIT_CARD_GAP = 12;
const CAROUSEL_EDGE_PADDING = 16;
const BENEFIT_CARD_PITCH = BENEFIT_PREVIEW_CARD_WIDTH + BENEFIT_CARD_GAP;

const BenefitsPreview = () => {
  const tw = useTailwind();
  const benefits = useSelector(selectBenefits);
  const isLoading = useSelector(selectBenefitsLoading);
  const navigation = useNavigation<AppNavigationProp>();
  useBenefits();

  const handleNavigateToBenefitsFullView = () => {
    navigation.navigate(Routes.REWARD_BENEFITS_FULL_VIEW);
  };

  const hasBenefits = benefits.length > 0;
  const { width: screenWidth } = useWindowDimensions();
  // LOCAL-DUO: bleed under the side rail, first/last tile on the safe margin.
  const { bleedStyle, contentPadding } = useHorizontalSafeAreaBleed(
    CAROUSEL_EDGE_PADDING,
  );
  const edgePaddingLeft = Number(
    contentPadding.paddingLeft ?? CAROUSEL_EDGE_PADDING,
  );
  const edgePaddingRight = Number(
    contentPadding.paddingRight ?? CAROUSEL_EDGE_PADDING,
  );

  // Snapping on the card pitch alone would need a viewport of 242px or less
  // for the trailing tile to reach a snap point, so on a phone the last tile
  // springs back instead of settling. Explicit offsets snap every tile but
  // the last flush-left, and the last one flush-right with its neighbour
  // peeking in, matching EarnRewardsPreview.
  const snapOffsets = useMemo(() => {
    const count = benefits.length;
    const contentWidth =
      edgePaddingLeft +
      edgePaddingRight +
      count * BENEFIT_PREVIEW_CARD_WIDTH +
      Math.max(0, count - 1) * BENEFIT_CARD_GAP;
    // Clamped so a viewport wide enough to show every tile keeps the offsets
    // ascending rather than pointing past the end of the content.
    const maxScroll = Math.max(0, contentWidth - screenWidth);
    return Array.from({ length: count }, (_, index) =>
      index === count - 1
        ? maxScroll
        : Math.min(index * BENEFIT_CARD_PITCH, maxScroll),
    );
  }, [benefits.length, screenWidth, edgePaddingLeft, edgePaddingRight]);

  // Disable presses only while the user is actively dragging the carousel.
  // Momentum is left out on purpose: a tap during deceleration still
  // registers and stops the scroll. Same approach as EarnRewardsPreview.
  const [isDragging, setIsDragging] = useState(false);
  const handleScrollBeginDrag = useCallback(() => setIsDragging(true), []);
  const handleScrollEndDrag = useCallback(() => setIsDragging(false), []);

  const benefitsCountLabel =
    benefits.length > 99 ? '99+' : String(benefits.length);

  const benefitsCountBadge =
    benefits.length > 0 ? (
      <Tag severity={TagSeverity.Neutral}>
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('rewards.benefits.available_count', {
            count: benefitsCountLabel,
          })}
        </Text>
      </Tag>
    ) : null;

  const displayHeader = hasBenefits ? (
    <SectionHeader
      title={strings('rewards.benefits.title')}
      titleAccessory={
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Md}
          color={IconColor.IconAlternative}
          twClassName="shrink-0"
        />
      }
      // The growing end accessory takes the remaining row width so the count
      // tag sits flush against the right edge instead of next to the title.
      endAccessory={
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.End}
          twClassName="grow"
        >
          {benefitsCountBadge}
        </Box>
      }
      isInteractive
      onPress={handleNavigateToBenefitsFullView}
    />
  ) : (
    <SectionHeader title={strings('rewards.benefits.title')} />
  );

  const displayContent = hasBenefits ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToOffsets={snapOffsets}
      onScrollBeginDrag={handleScrollBeginDrag}
      onScrollEndDrag={handleScrollEndDrag}
      style={bleedStyle}
      contentContainerStyle={[tw.style('gap-3 px-4'), contentPadding]}
      testID={REWARDS_VIEW_SELECTORS.TOP_BENEFIT_DETAILS}
    >
      {benefits.map((benefit) => (
        <BenefitCard
          key={benefit.id}
          benefit={benefit}
          variant="preview"
          disabled={isDragging}
        />
      ))}
    </ScrollView>
  ) : (
    <Box twClassName="px-4">
      <BenefitEmptyList />
    </Box>
  );

  return (
    <Box testID={REWARDS_VIEW_SELECTORS.TOP_BENEFIT_SECTION}>
      {displayHeader}
      {/* paddingTop matches the Home tab, where sections pair SectionHeader
          with a pt-3 content box. The carousel is full-bleed, so horizontal
          padding lives on the scroll content instead of this box. */}
      <Box paddingTop={3} twClassName="pb-6">
        {isLoading ? (
          <Box
            flexDirection={BoxFlexDirection.Row}
            twClassName="gap-3 px-4"
            testID={REWARDS_VIEW_SELECTORS.TOP_BENEFIT_SKELETON}
          >
            {[0, 1].map((index) => (
              <Skeleton
                key={index}
                style={tw.style('rounded-xl', {
                  width: BENEFIT_PREVIEW_CARD_WIDTH,
                  height: BENEFIT_PREVIEW_CARD_HEIGHT,
                })}
              />
            ))}
          </Box>
        ) : (
          displayContent
        )}
      </Box>
    </Box>
  );
};

export default BenefitsPreview;
