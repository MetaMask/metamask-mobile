import React from 'react';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { AnimationDuration } from '@metamask/design-tokens';
import {
  BadgeStatus,
  BadgeStatusStatus,
  BadgeWrapper,
  BadgeWrapperPosition,
  BadgeWrapperPositionAnchorShape,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonAnimated,
  ButtonIcon,
  ButtonIconSize,
  FontWeight,
  HeaderStandard,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

import HeaderGlass, { type HeaderGlassOptions } from '../HeaderGlass';
import CapsuleGlass, { CAPSULE_ITEM_HIT_SLOP } from '../CapsuleGlass';
import ButtonIconGlass from '../ButtonIconGlass';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ProfileAvatar from '../../../components/Views/SocialLeaderboard/MyProfileView/components/ProfileAvatar';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useMyProfile } from '../../../components/Views/SocialLeaderboard/MyProfileView/hooks';
import { usePrototypeProfileToggle } from '../../../hooks/prototypeProfileState';
import { openAccountsDrawer } from '../../../hooks/prototypeAccountsDrawer';

/** The vertical enter offset for the scroll-revealed centered title. */
const COMPACT_TITLE_ENTER_OFFSET_PX = 8;

/** Fallback scroll threshold when no titleSectionHeight is measured. */
const DEFAULT_SCROLL_THRESHOLD = 44;

/** Transparent background so the glass material stays visible. */
const HEADER_ICON_BUTTON_CLASS = 'bg-transparent';

const glassPaddingStyle: StyleProp<ViewStyle> = {
  paddingLeft: 16,
  paddingRight: 16,
};

export type HeaderHubLeadingItem = 'menu' | 'avatar' | 'back';
export type HeaderHubTitleMode = 'scroll' | 'always';

export interface HeaderHubActionItem {
  iconName: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  hasUnreadDot?: boolean;
  testID?: string;
}

export type HeaderHubGlassProps = HeaderGlassOptions & {
  /** Leading control: 'menu' (default), 'avatar' (L1 profile), or 'back' (L2). */
  leadingItem?: HeaderHubLeadingItem;
  /** Handler for tapping the leading item. */
  onLeadingPress?: () => void;
  /** Accessibility label for the leading item. */
  leadingAccessibilityLabel?: string;
  /** Shows an attention dot on the leading menu/avatar item. */
  hasUnreadDot?: boolean;
  /**
   * Custom avatar node when leadingItem === 'avatar'. Defaults to the shared
   * social profile avatar (profile image/preset, else the default social art).
   */
  avatar?: React.ReactNode;
  /** Custom testID for the default avatar's fallback (no-profile) artwork. */
  avatarTestID?: string;
  /** Shows a chevron-down next to the leading avatar (account-selector affordance). */
  hasLeadingChevron?: boolean;
  /** Optional centered title string. */
  title?: string;
  /** Custom testID for the centered title string. */
  titleTestID?: string;
  /** Custom testID for the leading control. */
  leadingTestID?: string;
  /** Custom center accessory (e.g. an account-selector chip). Overrides `title`. */
  centerAccessory?: React.ReactNode;
  /** 'scroll' reveals title after scroll threshold; 'always' keeps it visible. @default 'scroll' */
  titleMode?: HeaderHubTitleMode;
  /** Page scroll offset (UI-thread SharedValue) driving both title reveal and backdrop fade. */
  scrollY?: SharedValue<number>;
  /** Measured height of the page's large-title section (matches useHeaderStandardAnimated). */
  titleSectionHeight?: SharedValue<number>;
  /** Optional static pixel threshold fallback when titleSectionHeight is not passed. @default 44 */
  scrollThreshold?: number;
  /** Right-side icon buttons grouped into a single CapsuleGlass pill. */
  endActions?: HeaderHubActionItem[];
  /** Escape hatch for custom right accessory. */
  endAccessory?: React.ReactNode;
  /**
   * Extra content appended to the right of the leading control (16px gap),
   * e.g. an account-selector chip. When set, it overrides `centerAccessory`.
   */
  startAccessory?: React.ReactNode;
  /** Adds safe-area top inset inside the header. @default true */
  includesTopInset?: boolean;
  /** Status bar space passed to the floating HeaderGlass wrapper. */
  topInset?: number;
  onLayout?: (event: LayoutChangeEvent) => void;
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Default leading avatar: the user's social profile image/preset when the
 * prototype profile exists, else the default social artwork. Shared by every
 * header that leads with the avatar so they all match the Social header.
 */
const HeaderHubAvatar = ({ testID }: { testID?: string }) => {
  const { profile: myProfile } = useMyProfile();
  const [hasPrototypeProfile] = usePrototypeProfileToggle();
  const showSocialAvatar = hasPrototypeProfile && myProfile;

  return (
    <CapsuleGlass className="w-10 justify-center">
      {showSocialAvatar ? (
        <ProfileAvatar
          imageUrl={myProfile.imageUrl}
          avatarPresetId={myProfile.avatarPresetId}
          avatarBackgroundId={myProfile.avatarBackgroundId}
          diameter={32}
          testID={testID}
        />
      ) : (
        <ProfileAvatar diameter={32} testID={testID} />
      )}
    </CapsuleGlass>
  );
};

const renderLeadingAccessory = ({
  leadingItem,
  onLeadingPress,
  leadingAccessibilityLabel,
  hasUnreadDot,
  avatar,
  avatarTestID,
  hasLeadingChevron,
  leadingTestID,
}: Pick<
  HeaderHubGlassProps,
  | 'leadingItem'
  | 'onLeadingPress'
  | 'leadingAccessibilityLabel'
  | 'hasUnreadDot'
  | 'avatar'
  | 'avatarTestID'
  | 'hasLeadingChevron'
  | 'leadingTestID'
>): React.ReactNode => {
  if (leadingItem === 'back') {
    return (
      <ButtonIconGlass
        isCapsule
        size={ButtonIconSize.Md}
        iconName={IconName.ArrowLeft}
        onPress={onLeadingPress}
        accessibilityLabel={leadingAccessibilityLabel ?? 'Back'}
        className={HEADER_ICON_BUTTON_CLASS}
      />
    );
  }

  if (leadingItem === 'avatar') {
    return (
      <ButtonAnimated
        // TMCU-1969 prototype: the avatar opens the X-style accounts drawer.
        onPress={openAccountsDrawer}
        accessibilityRole="button"
        accessibilityLabel={leadingAccessibilityLabel ?? 'Account'}
        hitSlop={CAPSULE_ITEM_HIT_SLOP}
        testID={leadingTestID}
      >
        <BadgeWrapper
          position={BadgeWrapperPosition.TopRight}
          positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
          badge={
            hasUnreadDot ? (
              <BadgeStatus status={BadgeStatusStatus.Attention} />
            ) : null
          }
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={1}
          >
            {avatar ?? <HeaderHubAvatar testID={avatarTestID} />}
            {hasLeadingChevron ? (
              <Icon
                name={IconName.ArrowDown}
                size={IconSize.Sm}
                color={IconColor.IconDefault}
              />
            ) : null}
          </Box>
        </BadgeWrapper>
      </ButtonAnimated>
    );
  }

  // Default: 'menu'
  return (
    <BadgeWrapper
      position={BadgeWrapperPosition.TopRight}
      positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
      badge={
        hasUnreadDot ? (
          <BadgeStatus status={BadgeStatusStatus.Attention} />
        ) : null
      }
    >
      <ButtonIconGlass
        isCapsule
        size={ButtonIconSize.Md}
        iconName={IconName.Menu}
        onPress={onLeadingPress}
        accessibilityLabel={leadingAccessibilityLabel ?? 'Menu'}
        className={HEADER_ICON_BUTTON_CLASS}
      />
    </BadgeWrapper>
  );
};

const renderEndActions = (
  endActions: HeaderHubActionItem[],
): React.ReactNode => {
  if (endActions.length === 0) {
    return undefined;
  }

  if (endActions.length === 1) {
    const action = endActions[0];
    return (
      <BadgeWrapper
        position={BadgeWrapperPosition.TopRight}
        positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
        badge={
          action.hasUnreadDot ? (
            <BadgeStatus status={BadgeStatusStatus.Attention} />
          ) : null
        }
      >
        <ButtonIconGlass
          isCapsule
          size={ButtonIconSize.Md}
          iconName={action.iconName}
          onPress={action.onPress}
          accessibilityLabel={action.accessibilityLabel}
          testID={action.testID}
          className={HEADER_ICON_BUTTON_CLASS}
        />
      </BadgeWrapper>
    );
  }

  return (
    <CapsuleGlass className="px-2">
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={2}
      >
        {endActions.map((action, index) => (
          <BadgeWrapper
            key={`header-hub-action-${index}`}
            position={BadgeWrapperPosition.TopRight}
            positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
            badge={
              action.hasUnreadDot ? (
                <BadgeStatus status={BadgeStatusStatus.Attention} />
              ) : null
            }
          >
            <ButtonIcon
              iconName={action.iconName}
              onPress={action.onPress}
              size={ButtonIconSize.Md}
              accessibilityLabel={action.accessibilityLabel}
              testID={action.testID}
              hitSlop={CAPSULE_ITEM_HIT_SLOP}
              className={HEADER_ICON_BUTTON_CLASS}
            />
          </BadgeWrapper>
        ))}
      </Box>
    </CapsuleGlass>
  );
};

/**
 * Brand-refresh hub header: a leading avatar/menu/back item on the left, a
 * single glass pill of icon buttons on the right, and an optional centered
 * title that either always shows or fades in once the page's large title
 * scrolls out of view. Built on MMDS HeaderStandard inside HeaderGlass so the
 * backdrop fades with scroll on iOS and Android.
 *
 * The 'avatar' leading item defaults to the shared social profile avatar
 * (`HeaderHubAvatar`), so every screen that leads with the avatar matches the
 * Social header without wiring profile state itself.
 */
const HeaderHubGlass = ({
  isGlass: isGlassProp = true,
  backdrop,
  fadeInDistance,
  isFloating: isFloatingProp,
  leadingItem = 'menu',
  onLeadingPress,
  leadingAccessibilityLabel,
  hasUnreadDot = false,
  avatar,
  avatarTestID,
  hasLeadingChevron = false,
  title,
  titleTestID,
  centerAccessory,
  titleMode = 'scroll',
  scrollY,
  titleSectionHeight,
  scrollThreshold = DEFAULT_SCROLL_THRESHOLD,
  endActions = [],
  endAccessory,
  startAccessory,
  includesTopInset = false,
  topInset = 0,
  onLayout,
  className,
  style,
  testID,
  leadingTestID,
}: HeaderHubGlassProps) => {
  // TMCU-1969 prototype: back and close stay glass even where the screen's
  // flag is off. Those screens lay out for an in-flow header.
  const isGlass = true;
  const isFloating = isGlassProp ? isFloatingProp : false;
  const resolvedLeadingAccessory = renderLeadingAccessory({
    leadingItem,
    onLeadingPress,
    leadingAccessibilityLabel,
    hasUnreadDot,
    avatar,
    avatarTestID,
    hasLeadingChevron,
    leadingTestID,
  });

  const resolvedEndAccessory = endAccessory ?? renderEndActions(endActions);

  // An explicit startAccessory sits 16px to the right of the leading control
  // and replaces the centered accessory (which is then unused).
  const resolvedStartAccessory = startAccessory ? (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={4}
    >
      {resolvedLeadingAccessory}
      {startAccessory}
    </Box>
  ) : (
    resolvedLeadingAccessory
  );

  const titleProgress = useDerivedValue(() => {
    if (!title) {
      return 0;
    }
    if (titleMode === 'always') {
      return 1;
    }
    const threshold =
      titleSectionHeight && titleSectionHeight.value > 0
        ? titleSectionHeight.value
        : scrollThreshold;
    const isRevealed = scrollY ? scrollY.value >= threshold : false;
    return withTiming(isRevealed ? 1 : 0, {
      duration: AnimationDuration.Fast,
    });
  });

  const titleAnimatedStyle = useAnimatedStyle(() => {
    const progress = titleProgress.value;
    return {
      opacity: progress,
      transform: [
        { translateY: (1 - progress) * COMPACT_TITLE_ENTER_OFFSET_PX },
      ],
    };
  });

  const header = (
    <HeaderStandard
      includesTopInset={includesTopInset}
      startAccessory={resolvedStartAccessory}
      endAccessory={resolvedEndAccessory}
      className={className}
      style={[glassPaddingStyle, style]}
      testID={testID}
    >
      {startAccessory
        ? null
        : (centerAccessory ??
          (title ? (
            <Animated.View style={titleAnimatedStyle}>
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Bold}
                color={TextColor.TextDefault}
                numberOfLines={1}
                ellipsizeMode="tail"
                testID={titleTestID}
              >
                {title}
              </Text>
            </Animated.View>
          ) : null))}
    </HeaderStandard>
  );

  if (!isGlass) {
    return header;
  }

  return (
    <HeaderGlass
      backdrop={backdrop}
      scrollDistance={scrollY}
      fadeInDistance={fadeInDistance}
      isFloating={isFloating}
      topInset={topInset}
      onLayout={onLayout}
      testID={testID ? `${testID}-glass` : undefined}
    >
      {header}
    </HeaderGlass>
  );
};

HeaderHubGlass.displayName = 'HeaderHubGlass';

export default HeaderHubGlass;
