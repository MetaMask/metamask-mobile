import { Box, SectionHeader } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { strings } from '../../../../../../../locales/i18n';
import Routes from '../../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import { navigateToSocialV1Profile } from '../../../navigation/navigateToSocialV1Profile';
import { SocialEvent } from '../../../analytics';
import { useFollowWithNotificationSetup } from '../../../hooks/useFollowWithNotificationSetup';
import {
  POPULAR_TRADERS_DISPLAY_COUNT,
  usePopularTraders,
} from '../hooks/usePopularTraders';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import type { TopTrader } from '../../../../Homepage/Sections/TopTraders/types';
import PopularTraderCard, {
  POPULAR_TRADER_CARD_WIDTH,
} from './PopularTraderCard';
import PopularTraderCardSkeleton from './PopularTraderCardSkeleton';
import { PopularTradersCarouselSelectorsIDs } from './PopularTradersCarousel.testIds';

const SKELETON_KEYS = Array.from(
  { length: POPULAR_TRADERS_DISPLAY_COUNT },
  (_, i) => `popular-trader-skeleton-${i}`,
);

/** Matches the rail's `gap-3` so a closing slot takes its gutter with it. */
const POPULAR_TRADER_CARD_GAP = 12;
const POPULAR_TRADER_SLOT_WIDTH =
  POPULAR_TRADER_CARD_WIDTH + POPULAR_TRADER_CARD_GAP;
const RAIL_STEP_MS = 200;

type RailPhase =
  | { type: 'idle' }
  | { type: 'exit'; id: string }
  | { type: 'slide'; id: string }
  | { type: 'enter'; id: string };

type SlotMode = 'steady' | 'exit' | 'slide' | 'enter';

const sameIds = (
  left: readonly TopTrader[],
  right: readonly TopTrader[],
): boolean =>
  left.length === right.length &&
  left.every((trader, index) => trader.id === right[index]?.id);

const sameRail = (
  left: readonly TopTrader[],
  right: readonly TopTrader[],
): boolean =>
  sameIds(left, right) &&
  left.every(
    (trader, index) => trader.isFollowing === right[index]?.isFollowing,
  );

/**
 * The cards that stay keep their order as a prefix of the target. Extras on
 * the target are replacements at the end. A restored trader in the middle is
 * not this shape, and the rail snaps instead of animating.
 */
const isOrderedRemoval = (
  current: readonly TopTrader[],
  target: readonly TopTrader[],
): boolean => {
  const targetIds = new Set(target.map((trader) => trader.id));
  const kept = current.filter((trader) => targetIds.has(trader.id));
  return kept.every((trader, index) => target[index]?.id === trader.id);
};

interface CarouselCardSlotProps {
  mode: SlotMode;
  onFinished: () => void;
  children: React.ReactNode;
}

/**
 * One rail slot. Exit scales and fades the card in place, slide collapses the
 * slot so the cards on the right move over, and enter fades the replacement in.
 */
const CarouselCardSlot: React.FC<CarouselCardSlotProps> = ({
  mode,
  onFinished,
  children,
}) => {
  const width = useSharedValue(POPULAR_TRADER_SLOT_WIDTH);
  const opacity = useSharedValue(mode === 'enter' ? 0 : 1);
  const scale = useSharedValue(1);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    if (mode === 'steady') {
      width.value = POPULAR_TRADER_SLOT_WIDTH;
      opacity.value = 1;
      scale.value = 1;
      return undefined;
    }

    let cancelled = false;
    const finish = (finished?: boolean): void => {
      if (cancelled || finished === false) {
        return;
      }
      scheduleOnRN(onFinishedRef.current);
    };

    if (mode === 'exit') {
      opacity.value = withTiming(0, { duration: RAIL_STEP_MS }, finish);
      scale.value = withTiming(0.8, { duration: RAIL_STEP_MS });
    } else if (mode === 'slide') {
      width.value = withTiming(0, { duration: RAIL_STEP_MS }, finish);
    } else {
      width.value = POPULAR_TRADER_SLOT_WIDTH;
      scale.value = 1;
      opacity.value = 0;
      opacity.value = withTiming(1, { duration: RAIL_STEP_MS }, finish);
    }

    return (): void => {
      cancelled = true;
    };
  }, [mode, opacity, scale, width]);

  const animatedStyle = useAnimatedStyle(() => ({
    width: width.value,
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={animatedStyle}
      pointerEvents={mode === 'exit' || mode === 'slide' ? 'none' : 'auto'}
    >
      <View style={{ width: POPULAR_TRADER_CARD_WIDTH }}>{children}</View>
    </Animated.View>
  );
};

/**
 * Popular traders rail for Social V1 Trending. Horizontal cards of traders
 * the viewer does not follow; a follow plays the card out and the next
 * suggestion fills the row. The header chevron opens Profiles to follow.
 */
const PopularTradersCarousel: React.FC = () => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const isFocused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const hardwareTier = getHardwareTier();
  // The replacement is already in the fetched leaderboard, so the network
  // tier does not change this rail. Reading it keeps the capability matrix
  // in the component that animates.
  useNetworkTier();
  const { followWithSetup } = useFollowWithNotificationSetup({
    screenName: SocialEvent.Screen.TRENDING,
    requireSocialTerms: true,
    requireSocialProfile: true,
  });
  const title = strings('social_leaderboard.popular_traders');

  const {
    traders,
    carouselTraders,
    isLoading,
    isFetching,
    hasFetched,
    toggleFollow,
  } = usePopularTraders();

  const snap = reducedMotion || hardwareTier === 'LOW' || !isFocused;

  const [displayed, setDisplayed] = useState(carouselTraders);
  const [phase, setPhase] = useState<RailPhase>({ type: 'idle' });
  const carouselRef = useRef(carouselTraders);
  const displayedRef = useRef(displayed);
  const phaseRef = useRef(phase);
  carouselRef.current = carouselTraders;
  displayedRef.current = displayed;
  phaseRef.current = phase;

  if (
    phase.type === 'idle' &&
    (snap || sameIds(displayed, carouselTraders)) &&
    !sameRail(displayed, carouselTraders)
  ) {
    setDisplayed(carouselTraders);
  }

  const finishPhase = useCallback(() => {
    const current = phaseRef.current;
    const target = carouselRef.current;
    if (current.type === 'exit') {
      setPhase({ type: 'slide', id: current.id });
      return;
    }
    if (current.type === 'slide') {
      const without = displayedRef.current.filter(
        (trader) => trader.id !== current.id,
      );
      const nextNew = target.find(
        (trader) => !without.some((item) => item.id === trader.id),
      );
      if (nextNew) {
        setDisplayed([...without, nextNew]);
        setPhase({ type: 'enter', id: nextNew.id });
      } else {
        setDisplayed(without);
        setPhase({ type: 'idle' });
      }
      return;
    }
    if (current.type === 'enter') {
      setPhase({ type: 'idle' });
    }
  }, []);

  useEffect(() => {
    if (phase.type === 'idle') {
      return;
    }
    const interrupted =
      snap ||
      (phase.type === 'enter'
        ? !carouselTraders.some((trader) => trader.id === phase.id)
        : carouselTraders.some((trader) => trader.id === phase.id));
    if (interrupted) {
      setPhase({ type: 'idle' });
      setDisplayed(carouselTraders);
    }
  }, [carouselTraders, phase, snap]);

  useEffect(() => {
    if (phase.type !== 'idle' || snap) {
      return;
    }
    if (sameIds(displayed, carouselTraders)) {
      return;
    }
    if (!isOrderedRemoval(displayed, carouselTraders)) {
      setDisplayed(carouselTraders);
      return;
    }
    const leaving = displayed.find(
      (trader) => !carouselTraders.some((next) => next.id === trader.id),
    );
    if (!leaving) {
      setDisplayed(carouselTraders);
      return;
    }
    setPhase({ type: 'exit', id: leaving.id });
  }, [carouselTraders, displayed, phase, snap]);

  const isInFlight = isLoading || isFetching;
  const hasTraders = carouselTraders.length > 0 || displayed.length > 0;
  const showSkeletons = !hasTraders && (!hasFetched || isInFlight);
  const hideRail = !showSkeletons && !hasTraders;

  const traderById = useCallback(
    (traderId: string) =>
      carouselTraders.find((trader) => trader.id === traderId) ??
      traders.find((trader) => trader.id === traderId) ??
      displayed.find((trader) => trader.id === traderId),
    [carouselTraders, displayed, traders],
  );

  const handleViewAll = useCallback(() => {
    navigation.navigate(Routes.SOCIAL.PROFILES_TO_FOLLOW);
  }, [navigation]);

  const handleTraderPress = useCallback(
    (traderId: string, traderName: string) => {
      const trader = traderById(traderId);
      navigateToSocialV1Profile(navigation, {
        traderId,
        traderName,
        traderAddress: trader?.address,
        traderAvatarUri: trader?.avatarUri,
        source: 'trending_carousel',
        traderRank: trader?.rank,
      });
    },
    [navigation, traderById],
  );

  const handleFollowPress = useCallback(
    async (traderId: string) => {
      const leavingId =
        phaseRef.current.type === 'exit' || phaseRef.current.type === 'slide'
          ? phaseRef.current.id
          : null;
      if (traderId === leavingId) {
        return;
      }
      const trader = traderById(traderId);
      await followWithSetup(trader?.isFollowing ?? false, () =>
        toggleFollow(traderId, {
          source: 'trending_carousel',
          traderAddress: trader?.address ?? '',
          traderUsername: trader?.username,
          traderRank: trader?.rank,
          traderAvatarUri: trader?.avatarUri,
        }),
      );
    },
    [followWithSetup, toggleFollow, traderById],
  );

  const tradersById = new Map(traders.map((trader) => [trader.id, trader]));
  const rail = displayed.map((trader) => tradersById.get(trader.id) ?? trader);

  if (hideRail) {
    return null;
  }

  return (
    <Box testID={PopularTradersCarouselSelectorsIDs.SECTION} className="-mt-4">
      <SectionHeader
        title={title}
        isInteractive
        onPress={handleViewAll}
        className="py-0"
        testID={PopularTradersCarouselSelectorsIDs.HEADER}
      />
      <Box paddingTop={3}>
        {showSkeletons ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={tw.style('px-4 gap-3')}
            testID={PopularTradersCarouselSelectorsIDs.LIST}
          >
            {SKELETON_KEYS.map((key) => (
              <PopularTraderCardSkeleton key={key} />
            ))}
          </ScrollView>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={tw.style('px-4 items-stretch')}
            testID={PopularTradersCarouselSelectorsIDs.LIST}
          >
            {rail.map((trader) => {
              let mode: SlotMode = 'steady';
              if (phase.type !== 'idle' && phase.id === trader.id) {
                mode = phase.type;
              }
              return (
                <CarouselCardSlot
                  key={trader.id}
                  mode={mode}
                  onFinished={finishPhase}
                >
                  <PopularTraderCard
                    trader={trader}
                    onFollowPress={handleFollowPress}
                    onTraderPress={handleTraderPress}
                  />
                </CarouselCardSlot>
              );
            })}
          </ScrollView>
        )}
      </Box>
    </Box>
  );
};

export default PopularTradersCarousel;
