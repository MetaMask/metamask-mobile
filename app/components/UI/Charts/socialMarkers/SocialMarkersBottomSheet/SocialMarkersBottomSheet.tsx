import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigation } from '@react-navigation/native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
// The gesture-handler ScrollView works with the sheet's drag-to-dismiss pan;
// the React Native one doesn't scroll inside the sheet on Android.
import { ScrollView } from 'react-native-gesture-handler';
import {
  BadgeIcon,
  BadgeWrapper,
  BadgeWrapperPosition,
  BottomSheet,
  BottomSheetHeader,
  Box,
  FilterButton,
  FilterButtonGroup,
  FilterButtonSize,
  FilterButtonVariant,
  FontWeight,
  IconName,
  ListItem,
  SectionDivider,
  Tag,
  TagSeverity,
  Text,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useParams } from '../../../../../util/navigation/navUtils';
import { playSelection } from '../../../../../util/haptics';
import { SocialEvent } from '../../../../Views/SocialLeaderboard/analytics/socialEvents';
import TraderAvatar from '../../../SocialFeed/components/TraderAvatar';
import {
  formatAbbreviatedUsd,
  formatTokenAmount,
  formatTradeDate,
  formatTradeUnitPrice,
} from '../../../SocialFeed/utils/formatters';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import type { CandleAvatarMarkerEntry } from '../mapFollowingPositionsToCandleAvatarMarkers';
import {
  buildSheetRowTappedProperties,
  summarizeMarkerEntries,
  type ChartSocialMarkersSheetViewedProperties,
} from '../analytics/chartSocialMarkersEvents';
import type {
  SocialMarkersBottomSheetParams,
  TradeFilter,
} from './SocialMarkersBottomSheet.types';
import {
  FILTER_OPTIONS,
  LIST_MAX_HEIGHT,
  ROW_AVATAR_SIZE,
} from './SocialMarkersBottomSheet.constants';
import { SocialMarkersBottomSheetSelectorsIDs } from './SocialMarkersBottomSheet.testIds';

const isTradeFilter = (value: string): value is TradeFilter =>
  FILTER_OPTIONS.some((option) => option.value === value);

interface TradeRowProps {
  entry: CandleAvatarMarkerEntry;
  onPress: (entry: CandleAvatarMarkerEntry) => void;
}

/**
 * One trade. Left: the trader avatar with a +/- badge, the name with a
 * Buy/Sell tag, and the date. Right: the USD value and the token amount at
 * the unit price. Opens the trader's position sheet on press.
 */
const TradeRow = ({ entry, onPress }: TradeRowProps): React.JSX.Element => {
  const { actor, trade, position } = entry;
  const isBuy = trade.direction === 'buy';
  const amount = `${formatTokenAmount(trade.tokenAmount)} ${position.tokenSymbol}`;
  const subvalue =
    trade.tokenAmount > 0
      ? strings('social_leaderboard.chart_markers_sheet.amount_at_price', {
          amount,
          price: formatTradeUnitPrice(trade.usdCost / trade.tokenAmount),
        })
      : amount;
  const handlePress = useCallback(() => onPress(entry), [onPress, entry]);

  return (
    <ListItem
      isInteractive
      onPress={handlePress}
      accessibilityRole="button"
      accessoryGap={3}
      startAccessory={
        <BadgeWrapper
          position={BadgeWrapperPosition.BottomRight}
          badge={
            <BadgeIcon
              iconName={isBuy ? IconName.Add : IconName.Minus}
              className={`border-2 border-background-default ${
                isBuy ? 'bg-success-default' : 'bg-error-default'
              }`}
            />
          }
        >
          <TraderAvatar
            imageUrl={actor.imageUrl}
            address={actor.address}
            profileId={actor.profileId}
            size={ROW_AVATAR_SIZE}
          />
        </BadgeWrapper>
      }
      title={
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
          className="min-w-0 shrink"
        >
          {actor.name}
        </Text>
      }
      titleEndAccessory={
        <Tag
          severity={isBuy ? TagSeverity.Success : TagSeverity.Danger}
          className="shrink-0"
        >
          {strings(
            isBuy
              ? 'social_leaderboard.feed.position_card.buy'
              : 'social_leaderboard.feed.position_card.sell',
          )}
        </Tag>
      }
      description={formatTradeDate(trade.timestamp)}
      value={
        <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
          {formatAbbreviatedUsd(trade.usdCost)}
        </Text>
      }
      subvalue={subvalue}
      testID={SocialMarkersBottomSheetSelectorsIDs.ROW}
    />
  );
};

/**
 * Route `Routes.SOCIAL.CHART_MARKERS_SHEET`: the trades behind a tapped avatar
 * marker on the token details candlestick chart, newest first. When the
 * candle has more than one trade it shows an All filter, plus Buys and Sells
 * when it mixes both.
 *
 * A row pushes the position sheet on top of this one. That sheet's back button
 * pops back here, since this sheet stays mounted underneath it.
 */
const SocialMarkersBottomSheet = (): React.JSX.Element => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const { entries: unsortedEntries, chartContext } =
    useParams<SocialMarkersBottomSheetParams>();
  const analytics = useAnalytics();
  const sheetRef = useRef<BottomSheetRef>(null);
  const [filter, setFilter] = useState<TradeFilter>('all');

  const entries = useMemo(
    () =>
      [...(unsortedEntries ?? [])].sort(
        (a, b) => b.trade.timestamp - a.trade.timestamp,
      ),
    [unsortedEntries],
  );

  const visibleEntries = useMemo(
    () =>
      filter === 'all'
        ? entries
        : entries.filter((entry) => entry.trade.direction === filter),
    [entries, filter],
  );

  const filterOptions = useMemo(() => {
    if (entries.length < 2) return [];
    const hasBuys = entries.some((entry) => entry.trade.direction === 'buy');
    const hasSells = entries.some((entry) => entry.trade.direction === 'sell');
    return hasBuys && hasSells
      ? FILTER_OPTIONS
      : FILTER_OPTIONS.filter((option) => option.value === 'all');
  }, [entries]);

  // One view per sheet open. The sheet stays mounted under the position
  // sheet, so coming back from it does not count again.
  const hasTrackedViewRef = useRef(false);
  useEffect(() => {
    if (hasTrackedViewRef.current) return;
    hasTrackedViewRef.current = true;
    const properties: ChartSocialMarkersSheetViewedProperties = {
      ...chartContext,
      chart_type: chartContext?.chart_type ?? 'candlestick',
      ...summarizeMarkerEntries(entries),
      source: SocialEvent.Source.TOKEN_DETAILS_CHART,
      has_filters: filterOptions.length > 0,
    };
    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.CHART_SOCIAL_MARKERS_SHEET_VIEWED)
        .addProperties(properties)
        .build(),
    );
  }, [chartContext, entries, filterOptions, analytics]);

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const handleFilterChange = useCallback(
    (value: string) => {
      if (!isTradeFilter(value) || value === filter) return;
      playSelection().catch(() => undefined);
      setFilter(value);
    },
    [filter],
  );

  const handleRowPress = useCallback(
    (entry: CandleAvatarMarkerEntry) => {
      const { actor, position } = entry;
      playSelection().catch(() => undefined);
      analytics.trackEvent(
        analytics
          .createEventBuilder(
            MetaMetricsEvents.CHART_SOCIAL_MARKERS_SHEET_ROW_TAPPED,
          )
          .addProperties(
            buildSheetRowTappedProperties(entry, {
              ...chartContext,
              chart_type: chartContext?.chart_type ?? 'candlestick',
              source: SocialEvent.Source.TOKEN_DETAILS_CHART,
              row_index: visibleEntries.findIndex(({ id }) => id === entry.id),
              filter,
            }),
          )
          .build(),
      );
      navigation.navigate(Routes.SOCIAL.POSITION_SHEET, {
        positionId: position.positionId,
        position,
        author: {
          id: actor.profileId,
          username: actor.name,
          address: actor.address,
          avatarUri: actor.imageUrl ?? null,
          // Not on the followed-by-me actor, so the sheet omits the badge.
          winRatePercent: null,
        },
        // followed-by-me only returns open positions.
        isClosed: false,
        // Not streamed here, so the sheet refetches the position on open.
        isSnapshotLive: false,
        analyticsSource: SocialEvent.Source.TOKEN_DETAILS_CHART,
        showBackButton: true,
      });
    },
    [navigation, analytics, chartContext, visibleEntries, filter],
  );

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={navigation.goBack}
      testID={SocialMarkersBottomSheetSelectorsIDs.CONTAINER}
    >
      <BottomSheetHeader
        onClose={handleClose}
        closeButtonProps={{
          testID: SocialMarkersBottomSheetSelectorsIDs.CLOSE_BUTTON,
        }}
      >
        {strings('social_leaderboard.chart_markers_sheet.title')}
      </BottomSheetHeader>

      {filterOptions.length > 0 ? (
        <Box paddingHorizontal={4} paddingBottom={2}>
          <FilterButtonGroup
            value={filter}
            onChange={handleFilterChange}
            variant={FilterButtonVariant.Secondary}
            className="gap-2"
          >
            {filterOptions.map((option) => (
              <FilterButton
                key={option.value}
                value={option.value}
                size={FilterButtonSize.Sm}
              >
                {strings(option.labelKey)}
              </FilterButton>
            ))}
          </FilterButtonGroup>
        </Box>
      ) : null}

      {/* Capped so a busy candle doesn't fill the screen. */}
      <ScrollView style={tw.style(`max-h-[${LIST_MAX_HEIGHT}px]`)}>
        {visibleEntries.map((entry, index) => (
          <React.Fragment key={entry.id}>
            {index > 0 ? (
              <SectionDivider marginVertical={0} className="mx-4" />
            ) : null}
            <TradeRow entry={entry} onPress={handleRowPress} />
          </React.Fragment>
        ))}
      </ScrollView>
    </BottomSheet>
  );
};

export default SocialMarkersBottomSheet;
