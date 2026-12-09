import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { useSelector } from 'react-redux';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useTheme } from '../../../../../util/theme';
import { useBottomSafeAreaInset } from '../../../../hooks/useBottomSafeAreaInset';
import HeaderCompactStandard from '../../../../../component-library/components-temp/HeaderCompactStandard';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectPredictBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/predictBrandRefresh';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import TitleSubpage from '../../../../../component-library/components-temp/TitleSubpage';
import {
  PredictMarketStatus,
  type PredictMarket,
  type PredictOutcomeToken,
  type PredictSeries,
} from '../../types';
import { formatCurrencyValue, formatMarketEndDate } from '../../utils/format';
import usePredictShare from '../../hooks/usePredictShare';
import { useCryptoTargetPrice } from '../../hooks/useCryptoTargetPrice';
import { PredictCryptoUpDownDetailsSelectorsIDs } from '../../Predict.testIds';
import { usePredictSeries } from '../../hooks/usePredictSeries';
import {
  RECURRENCE_TO_DURATION_SECS,
  getCryptoSymbol,
  isMetalSymbol,
  getEventStartTime,
  getVariant,
  resolveCryptoTargetPrice,
} from '../../utils/cryptoUpDown';
import { resolveReferencePriceWindow } from '../../utils/referencePriceWindow';
import { TimeSlotPicker } from '../TimeSlotPicker';
import { formatTime } from '../TimeSlotPicker/TimeSlotPicker.utils';
import { findLiveMarket, getCurrentSeriesWindowMs } from '../../utils/series';
import PredictCryptoUpDownChart from '../PredictCryptoUpDownChart';
import PredictCryptoUpDownPositions from '../PredictCryptoUpDownPositions';
import { usePredictSeriesPositions } from '../../hooks/usePredictSeriesPositions';
import PredictMarketDetailsActions from '../../views/PredictMarketDetails/components/PredictMarketDetailsActions';
import { useOpenOutcomes } from '../../views/PredictMarketDetails/hooks/useOpenOutcomes';
import { strings } from '../../../../../../locales/i18n';
import { usePredictBottomSheet } from '../../hooks/usePredictBottomSheet';
import PredictCryptoTwapInfoSheet from './PredictCryptoTwapInfoSheet';

// Chart sizing tuned for the Figma layout: without positions, the chart
// occupies roughly the middle half of the viewport. When positions exist, the
// chart shrinks so the first position row remains visible above the sticky
// action buttons.
const CHART_HEIGHT_MIN_WITH_POSITIONS = 280;
const CHART_HEIGHT_MAX_WITH_POSITIONS = 430;
const CHART_HEIGHT_MIN_NO_POSITIONS = 420;
const CHART_HEIGHT_MAX_NO_POSITIONS = 560;
const CHART_HEIGHT_RATIO_WITH_POSITIONS = 0.44;
const CHART_HEIGHT_RATIO_NO_POSITIONS = 0.55;
const MARKET_ROLLOVER_TIMEOUT_MAX_MS = 2_147_483_647;
const METAL_PRE_OPEN_BUFFER_MS = 60_000;
const NOOP = () => undefined;
const ACTIONS_BOTTOM_PADDING_IOS = 32;
const ACTIONS_BOTTOM_PADDING_ANDROID = 24;
const DEFAULT_CRYPTO_ACCENT_COLOR = 'rgb(245, 158, 11)';
const CRYPTO_SYMBOL_TO_ACCENT_COLOR: Record<string, string> = {
  BTC: 'rgb(247, 147, 26)',
  ETH: 'rgb(94, 109, 183)', // #5E6DB7
};

const splitCurrency = (
  formatted: string | undefined,
): { whole: string; fraction: string } => {
  if (!formatted) {
    return { whole: '--', fraction: '' };
  }
  const dotIdx = formatted.lastIndexOf('.');
  return dotIdx >= 0
    ? { whole: formatted.slice(0, dotIdx), fraction: formatted.slice(dotIdx) }
    : { whole: formatted, fraction: '' };
};

type PredictMarketWithSeries = PredictMarket & { series: PredictSeries };

const getEndDateTime = (endDate?: string) => {
  if (!endDate) {
    return undefined;
  }

  const time = new Date(endDate).getTime();
  return Number.isFinite(time) ? time : undefined;
};

const hasMarketEnded = (market: PredictMarket) => {
  const endDateTime = getEndDateTime(market.endDate);
  return typeof endDateTime === 'number' && Date.now() >= endDateTime;
};

export interface PredictCryptoUpDownDetailsProps {
  market: PredictMarket & { series: PredictSeries };
  onBack: () => void;
  onRefresh?: () => Promise<void>;
  refreshing?: boolean;
  onBetPress?: (
    token: PredictOutcomeToken,
    market?: PredictMarket & { series: PredictSeries },
  ) => void;
  onClaimPress?: () => void;
  isClaimablePositionsLoading?: boolean;
  hasPositivePnl?: boolean;
  isMarketLoading?: boolean;
  isClaimPending?: boolean;
}

const PredictCryptoUpDownDetails: React.FC<PredictCryptoUpDownDetailsProps> = ({
  market,
  onBack,
  onBetPress,
  onClaimPress,
  onRefresh,
  refreshing = false,
  isClaimablePositionsLoading = false,
  hasPositivePnl = false,
  isMarketLoading = false,
  isClaimPending = false,
}) => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const isBrandRefresh = useSelector(selectPredictBrandRefreshEnabled) === true;
  const { height: windowHeight } = useWindowDimensions();
  // The root SafeAreaView has no bottom edge, and on Android `useSafeAreaInsets`
  // can report 0 under edge-to-edge, so reserve the navigation bar explicitly.
  const bottomInset = useBottomSafeAreaInset();
  const actionsBottomPadding =
    Platform.OS === 'android'
      ? ACTIONS_BOTTOM_PADDING_ANDROID + bottomInset
      : ACTIONS_BOTTOM_PADDING_IOS;
  const [selectedMarket, setSelectedMarket] =
    useState<PredictMarketWithSeries>(market);
  const previousMarketIdRef = useRef(market.id);
  const marketRef = useRef(market);
  const [currentPrice, setCurrentPrice] = useState<number>();
  const {
    sheetRef: twapInfoSheetRef,
    isVisible: isTwapInfoSheetVisible,
    handleSheetClosed: handleTwapInfoSheetClosed,
    getRefHandlers: getTwapInfoSheetRefHandlers,
  } = usePredictBottomSheet();
  const twapInfoSheetHandlers = useMemo(
    () => getTwapInfoSheetRefHandlers(),
    [getTwapInfoSheetRefHandlers],
  );
  marketRef.current = market;

  const { handleSharePress } = usePredictShare({
    marketId: selectedMarket.id,
    marketSlug: selectedMarket.slug,
  });

  const recurrence = selectedMarket.series.recurrence;
  const durationSecs = RECURRENCE_TO_DURATION_SECS[recurrence] ?? 5 * 60;
  const durationMs = Number.isFinite(durationSecs)
    ? durationSecs * 1000
    : 5 * 60 * 1000;
  const selectedEndDateMs = getEndDateTime(selectedMarket.endDate);
  const [currentWindowState, setCurrentWindowState] = useState(() => ({
    durationMs,
    windowMs: getCurrentSeriesWindowMs(durationMs),
  }));
  const currentWindowMs =
    currentWindowState.durationMs === durationMs
      ? currentWindowState.windowMs
      : getCurrentSeriesWindowMs(durationMs);
  const { endDateMin, endDateMax } = useMemo(() => {
    const seriesWindowAnchorMs = Math.max(
      currentWindowMs,
      selectedEndDateMs ?? Number.NEGATIVE_INFINITY,
    );

    return {
      endDateMin: new Date(seriesWindowAnchorMs - 3 * durationMs).toISOString(),
      endDateMax: new Date(
        seriesWindowAnchorMs + 10 * durationMs,
      ).toISOString(),
    };
  }, [currentWindowMs, durationMs, selectedEndDateMs]);

  const { data: seriesMarkets } = usePredictSeries({
    seriesId: market.series.id,
    endDateMin,
    endDateMax,
  });
  // Switching time slots shifts the endDate window → new query cache key →
  // `seriesMarkets` is `undefined` while refetching. Without this ref,
  // `seedMarkets` momentarily shrinks, which cascades into `hasPositions`
  // flipping false and resizing the chart (visible layout shift).
  const stableSeriesMarketsRef = useRef<PredictMarket[] | undefined>(undefined);
  useEffect(() => {
    if (seriesMarkets && seriesMarkets.length > 0) {
      stableSeriesMarketsRef.current = seriesMarkets;
    }
  }, [seriesMarkets]);
  const stableSeriesMarkets =
    seriesMarkets && seriesMarkets.length > 0
      ? seriesMarkets
      : stableSeriesMarketsRef.current;
  const currentSeriesMarkets = useMemo(() => {
    if (!stableSeriesMarkets?.length) {
      return undefined;
    }

    const hasCurrentSeriesMarket = stableSeriesMarkets.some(
      (seriesMarket) =>
        seriesMarket.id === market.id ||
        seriesMarket.series?.id === market.series.id,
    );

    return hasCurrentSeriesMarket ? stableSeriesMarkets : undefined;
  }, [market.id, market.series.id, stableSeriesMarkets]);
  const visibleSlotMarkets = useMemo(
    () =>
      (currentSeriesMarkets ?? []).filter(
        (slotMarket) => !hasMarketEnded(slotMarket),
      ),
    [currentSeriesMarkets],
  );

  const seedMarkets = useMemo<PredictMarket[]>(() => {
    const map = new Map<string, PredictMarket>();
    map.set(selectedMarket.id, selectedMarket);
    currentSeriesMarkets?.forEach((seriesMarket) => {
      if (!map.has(seriesMarket.id)) {
        map.set(seriesMarket.id, seriesMarket);
      }
    });
    return Array.from(map.values());
  }, [currentSeriesMarkets, selectedMarket]);

  const { rows: seriesPositionRows } = usePredictSeriesPositions({
    seriesId: selectedMarket.series.id,
    seedMarkets,
  });

  const hasPositions = seriesPositionRows.length > 0;

  const chartAreaHeight = hasPositions
    ? Math.min(
        CHART_HEIGHT_MAX_WITH_POSITIONS,
        Math.max(
          CHART_HEIGHT_MIN_WITH_POSITIONS,
          Math.round(windowHeight * CHART_HEIGHT_RATIO_WITH_POSITIONS),
        ),
      )
    : Math.min(
        CHART_HEIGHT_MAX_NO_POSITIONS,
        Math.max(
          CHART_HEIGHT_MIN_NO_POSITIONS,
          Math.round(windowHeight * CHART_HEIGHT_RATIO_NO_POSITIONS),
        ),
      );

  const targetPriceSymbol = getCryptoSymbol(selectedMarket);
  const targetPriceEventStartTime = getEventStartTime(
    selectedMarket.endDate,
    selectedMarket.series.recurrence,
  );
  const referenceWindowSeconds = resolveReferencePriceWindow(
    selectedMarket.twapWindowSeconds,
  );
  const { data: targetPrice, isFetching: isTargetPriceFetching } =
    useCryptoTargetPrice({
      eventId: selectedMarket.id,
      symbol: targetPriceSymbol ?? '',
      eventStartTime: targetPriceEventStartTime ?? '',
      variant: getVariant(selectedMarket.series.recurrence),
      endDate: selectedMarket.endDate ?? '',
      twapWindowSeconds: referenceWindowSeconds,
      enabled:
        !!targetPriceSymbol &&
        !!targetPriceEventStartTime &&
        !!selectedMarket.endDate,
    });
  const validatedTargetPrice = resolveCryptoTargetPrice(
    selectedMarket,
    targetPrice,
  );

  // The chart is always anchored to the currently-live market so its data
  // (BTC price history + live ticks) stays continuous regardless of which
  // time slot the user has selected. Future slots have no chart data of
  // their own — `selectedMarket` only drives the target line, Up/Down
  // buttons, and outcomes.
  const liveSeriesMarket = useMemo(
    () =>
      currentSeriesMarkets && Number.isFinite(currentWindowMs)
        ? findLiveMarket(currentSeriesMarkets)
        : undefined,
    [currentSeriesMarkets, currentWindowMs],
  );
  const liveMarketForChart = useMemo<PredictMarketWithSeries>(() => {
    const live = liveSeriesMarket;
    if (!live) {
      return selectedMarket;
    }
    return live.series
      ? (live as PredictMarketWithSeries)
      : { ...live, series: market.series };
  }, [liveSeriesMarket, market.series, selectedMarket]);
  const isMetal = isMetalSymbol(targetPriceSymbol);
  const metalCandidate = liveSeriesMarket ?? selectedMarket;
  const metalCandidateRecurrence =
    metalCandidate.series?.recurrence ?? selectedMarket.series.recurrence;
  const metalCandidateStartTime =
    metalCandidate.startTime ??
    getEventStartTime(metalCandidate.endDate, metalCandidateRecurrence);
  const metalCandidateStartMs = getEndDateTime(metalCandidateStartTime);
  const metalCandidateEndMs = getEndDateTime(metalCandidate.endDate);
  const metalNowMs = Date.now();
  const isMetalCandidateActive =
    typeof metalCandidateStartMs === 'number' &&
    typeof metalCandidateEndMs === 'number' &&
    metalNowMs >= metalCandidateStartMs - METAL_PRE_OPEN_BUFFER_MS &&
    metalNowMs < metalCandidateEndMs;
  const isMetalCandidateFuture =
    typeof metalCandidateStartMs === 'number' &&
    metalNowMs < metalCandidateStartMs - METAL_PRE_OPEN_BUFFER_MS;
  const isSeriesPending =
    seriesMarkets === undefined && currentSeriesMarkets === undefined;
  const isMetalOnBreak =
    isMetal &&
    !isMetalCandidateActive &&
    (!isSeriesPending || isMetalCandidateFuture);
  const formattedMetalReopenTime =
    isMetalOnBreak && isMetalCandidateFuture && metalCandidateStartTime
      ? formatTime(metalCandidateStartTime)
      : '';
  const metalReopenTime =
    formattedMetalReopenTime.length > 0 ? formattedMetalReopenTime : undefined;
  // Metals have no price history, only live ticks, so during a scheduled
  // break or weekend closure there is nothing to draw: swap the chart for a
  // break state until a trading window is active again. Crypto always mounts
  // the chart and falls back to the selected market's history.
  const shouldRenderChart = !isMetal || !isMetalOnBreak;
  const chartTargetPrice =
    liveMarketForChart.id === selectedMarket.id ||
    liveMarketForChart.twapWindowSeconds === selectedMarket.twapWindowSeconds
      ? validatedTargetPrice
      : undefined;
  const isSelectedMarketLive =
    !isMetalOnBreak && liveMarketForChart.id === selectedMarket.id;

  const { openOutcomes: selectedOpenOutcomes } = useOpenOutcomes({
    market: selectedMarket,
  });
  const canClaim = Boolean(onClaimPress && hasPositivePnl);
  const shouldRenderActions = Boolean(onBetPress || canClaim);

  const handleCurrentPriceChange = useCallback((value: number | undefined) => {
    setCurrentPrice(value);
  }, []);

  useEffect(() => {
    if (isMetalOnBreak) {
      setCurrentPrice(undefined);
    }
  }, [isMetalOnBreak]);

  useEffect(() => {
    let isActive = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const scheduleNextWindowRefresh = () => {
      if (!isActive) {
        return;
      }

      const currentTimeMs = Date.now();
      const remainder =
        Number.isFinite(currentTimeMs) && durationMs > 0
          ? currentTimeMs % durationMs
          : 0;
      const timeUntilNextWindow =
        remainder > 0 ? durationMs - remainder : durationMs;

      timeout = setTimeout(() => {
        if (!isActive) {
          return;
        }

        setCurrentWindowState({
          durationMs,
          windowMs: getCurrentSeriesWindowMs(durationMs),
        });
        scheduleNextWindowRefresh();
      }, timeUntilNextWindow);
    };

    setCurrentWindowState({
      durationMs,
      windowMs: getCurrentSeriesWindowMs(durationMs),
    });
    scheduleNextWindowRefresh();

    return () => {
      isActive = false;
      if (timeout) {
        clearTimeout(timeout);
      }
    };
  }, [durationMs]);

  const handleBuyPress = useCallback(
    (token: PredictOutcomeToken) => {
      onBetPress?.(token, selectedMarket);
    },
    [onBetPress, selectedMarket],
  );

  const attachSeries = useCallback(
    (nextMarket: PredictMarket): PredictMarketWithSeries => ({
      ...nextMarket,
      series: nextMarket.series ?? market.series,
    }),
    [market.series],
  );

  // Stable reference so the memoized TimeSlotPicker doesn't re-render on
  // every live price tick of this screen.
  const handleMarketSelected = useCallback(
    (nextMarket: PredictMarket) => {
      setSelectedMarket(attachSeries(nextMarket));
    },
    [attachSeries],
  );

  const getNextSelectedMarket = useCallback(
    (currentMarket: PredictMarketWithSeries): PredictMarketWithSeries => {
      if (!currentSeriesMarkets?.length) {
        return currentMarket;
      }

      const currentMarketFromSeries = currentSeriesMarkets.find(
        (seriesMarket) => seriesMarket.id === currentMarket.id,
      );
      const marketToEvaluate = currentMarketFromSeries ?? currentMarket;

      if (hasMarketEnded(marketToEvaluate)) {
        const liveMarket = findLiveMarket(currentSeriesMarkets);
        if (liveMarket && liveMarket.id !== marketToEvaluate.id) {
          return attachSeries(liveMarket);
        }
      }

      return currentMarketFromSeries
        ? attachSeries(currentMarketFromSeries)
        : currentMarket;
    },
    [attachSeries, currentSeriesMarkets],
  );

  useEffect(() => {
    const nextMarket = marketRef.current;
    const propMarketChanged = previousMarketIdRef.current !== nextMarket.id;
    previousMarketIdRef.current = nextMarket.id;

    setSelectedMarket((currentMarket) => {
      if (propMarketChanged || currentMarket.id === nextMarket.id) {
        return nextMarket;
      }

      return currentMarket;
    });
  }, [market.id]);

  // Keep the selected market fresh when the series query updates, and advance
  // expired selections to the live slot when one exists.
  useEffect(() => {
    if (!currentSeriesMarkets?.length) return;

    setSelectedMarket((currentMarket) => getNextSelectedMarket(currentMarket));
  }, [currentSeriesMarkets, getNextSelectedMarket]);

  const advanceExpiredSelection = useCallback(
    (expectedMarketId?: string) => {
      setSelectedMarket((currentMarket) => {
        if (expectedMarketId && currentMarket.id !== expectedMarketId) {
          return currentMarket;
        }

        return getNextSelectedMarket(currentMarket);
      });
    },
    [getNextSelectedMarket],
  );

  useEffect(() => {
    const selectedEndDateTime = getEndDateTime(selectedMarket.endDate);
    if (
      typeof selectedEndDateTime !== 'number' ||
      !currentSeriesMarkets?.length
    ) {
      return undefined;
    }

    const selectedMarketId = selectedMarket.id;
    const nowMs = Date.now();
    if (nowMs >= selectedEndDateTime) {
      advanceExpiredSelection(selectedMarketId);
      return undefined;
    }

    const delayMs = selectedEndDateTime - nowMs + 1000;
    if (delayMs > MARKET_ROLLOVER_TIMEOUT_MAX_MS) {
      return undefined;
    }

    const timeout = setTimeout(
      () => advanceExpiredSelection(selectedMarketId),
      delayMs,
    );

    return () => clearTimeout(timeout);
  }, [
    advanceExpiredSelection,
    currentSeriesMarkets,
    selectedMarket.endDate,
    selectedMarket.id,
  ]);

  const title = selectedMarket.series.title;
  const subtitle = selectedMarket.endDate
    ? formatMarketEndDate(selectedMarket.endDate)
    : undefined;
  const displayedCurrentPrice = isMetalOnBreak ? undefined : currentPrice;
  const currentPriceDelta =
    typeof displayedCurrentPrice === 'number' &&
    typeof validatedTargetPrice === 'number'
      ? displayedCurrentPrice - validatedTargetPrice
      : undefined;
  const currentPriceDeltaColor =
    typeof currentPriceDelta !== 'number'
      ? TextColor.TextAlternative
      : currentPriceDelta >= 0
        ? TextColor.SuccessDefault
        : TextColor.ErrorDefault;
  const targetPriceParts = splitCurrency(
    formatCurrencyValue(validatedTargetPrice),
  );
  const currentPriceParts = splitCurrency(
    formatCurrencyValue(displayedCurrentPrice),
  );
  const currentPriceAccentColor =
    CRYPTO_SYMBOL_TO_ACCENT_COLOR[targetPriceSymbol ?? ''] ??
    DEFAULT_CRYPTO_ACCENT_COLOR;
  const twapWindowSeconds = referenceWindowSeconds;
  const bottomAccessory = twapWindowSeconds ? (
    <Box flexDirection={BoxFlexDirection.Row} className="items-center gap-1">
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
      >
        {subtitle}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings(
          'predict.crypto_up_down.twap_info.accessibility_label',
        )}
        hitSlop={8}
        onPress={twapInfoSheetHandlers.onOpenBottomSheet}
        testID={PredictCryptoUpDownDetailsSelectorsIDs.TWAP_INFO_BUTTON}
      >
        <Icon
          name={IconName.Info}
          size={IconSize.Sm}
          color={IconColor.IconAlternative}
        />
      </Pressable>
    </Box>
  ) : undefined;

  const headerProps = {
    onBack,
    backButtonProps: {
      testID: PredictCryptoUpDownDetailsSelectorsIDs.BACK_BUTTON,
    },
    endButtonIconProps: [
      {
        iconName: IconName.Share,
        onPress: handleSharePress,
        testID: PredictCryptoUpDownDetailsSelectorsIDs.SHARE_BUTTON,
      },
    ],
    testID: PredictCryptoUpDownDetailsSelectorsIDs.HEADER,
  };

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-default')}
      edges={['left', 'right', 'top']}
      testID={PredictCryptoUpDownDetailsSelectorsIDs.SCREEN}
    >
      {isBrandRefresh ? (
        <HeaderStandardGlass isFloating={false} {...headerProps} />
      ) : (
        <HeaderCompactStandard {...headerProps} />
      )}

      <ScrollView
        testID={PredictCryptoUpDownDetailsSelectorsIDs.SCROLL_VIEW}
        style={tw.style('flex-1')}
        contentContainerStyle={tw.style('pb-4')}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary.default}
            colors={[colors.primary.default]}
          />
        }
      >
        <Box testID={PredictCryptoUpDownDetailsSelectorsIDs.TITLE_SECTION}>
          <TitleSubpage
            startAccessory={
              <Box className="size-10 overflow-hidden rounded-lg bg-muted">
                {selectedMarket.image ? (
                  <Image
                    source={{ uri: selectedMarket.image }}
                    style={tw.style('w-full h-full')}
                    contentFit="cover"
                  />
                ) : (
                  <Box className="size-full bg-muted" />
                )}
              </Box>
            }
            title={title}
            bottomLabel={twapWindowSeconds ? undefined : subtitle}
            bottomAccessory={bottomAccessory}
            className="px-4 pb-3 pt-1"
          />
        </Box>

        <TimeSlotPicker
          markets={visibleSlotMarkets}
          selectedMarketId={selectedMarket.id}
          onMarketSelected={handleMarketSelected}
          hideLiveIndicator={isMetalOnBreak}
        />

        <Box
          flexDirection={BoxFlexDirection.Row}
          className="gap-4 px-4 pt-3"
          testID={PredictCryptoUpDownDetailsSelectorsIDs.PRICE_SUMMARY}
        >
          <Box className="flex-1">
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              Price to beat
            </Text>
            {typeof validatedTargetPrice === 'number' ? (
              <Text
                variant={TextVariant.DisplayMd}
                color={TextColor.TextAlternative}
              >
                {targetPriceParts.whole}
                {targetPriceParts.fraction ? (
                  <Text
                    variant={TextVariant.HeadingMd}
                    color={TextColor.TextAlternative}
                  >
                    {targetPriceParts.fraction}
                  </Text>
                ) : null}
              </Text>
            ) : isSelectedMarketLive && isTargetPriceFetching ? (
              <Skeleton
                width="70%"
                height={32}
                style={tw.style('rounded-md mt-1')}
              />
            ) : (
              <Text
                variant={TextVariant.DisplayMd}
                color={TextColor.TextAlternative}
              >
                {targetPriceParts.whole}
              </Text>
            )}
          </Box>
          <Box className="flex-1">
            <Box flexDirection={BoxFlexDirection.Row} className="gap-1">
              <Text
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Medium}
                style={tw.style({ color: currentPriceAccentColor })}
              >
                Current price
              </Text>
              {currentPriceDelta !== undefined && (
                <Text
                  variant={TextVariant.BodySm}
                  fontWeight={FontWeight.Medium}
                  color={currentPriceDeltaColor}
                >
                  {formatCurrencyValue(currentPriceDelta, { showSign: true })}
                </Text>
              )}
            </Box>
            {typeof displayedCurrentPrice === 'number' ? (
              <Text
                variant={TextVariant.DisplayMd}
                style={tw.style({ color: currentPriceAccentColor })}
              >
                {currentPriceParts.whole}
                {currentPriceParts.fraction ? (
                  <Text
                    variant={TextVariant.HeadingMd}
                    style={tw.style({ color: currentPriceAccentColor })}
                  >
                    {currentPriceParts.fraction}
                  </Text>
                ) : null}
              </Text>
            ) : isMetalOnBreak ? (
              <Text
                variant={TextVariant.DisplayMd}
                color={TextColor.TextAlternative}
              >
                {currentPriceParts.whole}
              </Text>
            ) : (
              <Skeleton
                width="70%"
                height={32}
                style={tw.style('rounded-md mt-1')}
              />
            )}
          </Box>
        </Box>

        {shouldRenderChart ? (
          <Box className="px-4 pt-1">
            <PredictCryptoUpDownChart
              market={liveMarketForChart}
              targetPrice={chartTargetPrice}
              onCurrentPriceChange={handleCurrentPriceChange}
              color={currentPriceAccentColor}
              height={chartAreaHeight}
            />
          </Box>
        ) : isMetalOnBreak ? (
          <Box className="px-4 pt-1">
            <Box
              style={{ height: chartAreaHeight }}
              className="gap-2 px-8"
              alignItems={BoxAlignItems.Center}
              justifyContent={BoxJustifyContent.Center}
              testID={PredictCryptoUpDownDetailsSelectorsIDs.MARKET_BREAK}
            >
              <Icon
                name={IconName.Clock}
                size={IconSize.Xl}
                color={IconColor.IconMuted}
              />
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
                className="text-center"
              >
                {metalReopenTime
                  ? strings('predict.crypto_up_down.market_break.reopens_at', {
                      time: metalReopenTime,
                    })
                  : strings('predict.crypto_up_down.market_break.closed')}
              </Text>
            </Box>
          </Box>
        ) : null}

        {hasPositions && (
          <Box className="pt-2">
            <PredictCryptoUpDownPositions rows={seriesPositionRows} />
          </Box>
        )}
      </ScrollView>

      {shouldRenderActions && (
        <Box
          className="px-4"
          style={{ paddingBottom: actionsBottomPadding }}
          testID={PredictCryptoUpDownDetailsSelectorsIDs.ACTIONS_CONTAINER}
        >
          <PredictMarketDetailsActions
            isClaimablePositionsLoading={isClaimablePositionsLoading}
            hasPositivePnl={canClaim}
            marketStatus={selectedMarket.status as PredictMarketStatus}
            singleOutcomeMarket={selectedMarket.outcomes.length === 1}
            isMarketLoading={isMarketLoading}
            market={selectedMarket}
            openOutcomes={selectedOpenOutcomes}
            onClaimPress={onClaimPress ?? NOOP}
            onBuyPress={handleBuyPress}
            isClaimPending={isClaimPending}
          />
        </Box>
      )}
      {isTwapInfoSheetVisible && twapWindowSeconds && targetPriceSymbol ? (
        <Box testID={PredictCryptoUpDownDetailsSelectorsIDs.TWAP_INFO_SHEET}>
          <PredictCryptoTwapInfoSheet
            ref={twapInfoSheetRef}
            windowSeconds={twapWindowSeconds}
            symbol={targetPriceSymbol}
            onClose={handleTwapInfoSheetClosed}
          />
        </Box>
      ) : null}
    </SafeAreaView>
  );
};

export default PredictCryptoUpDownDetails;
