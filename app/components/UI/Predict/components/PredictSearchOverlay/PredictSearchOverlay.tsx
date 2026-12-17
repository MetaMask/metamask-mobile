import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, type TextInput } from 'react-native';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  ButtonIconSize,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Input,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { FlashList } from '@shopify/flash-list';
import { usePredictSearchMarketData } from '../../hooks/usePredictSearchMarketData';
import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import { deduplicateSeriesMarkets } from '../../utils/feed';
import { selectPredictUpDownEnabledFlag } from '../../selectors/featureFlags';
import { PredictMarket as PredictMarketType } from '../../types';
import { PredictEventValues } from '../../constants/eventNames';
import PredictMarket from '../PredictMarket';
import PredictMarketSkeleton from '../PredictMarketSkeleton';
import PredictOffline from '../PredictOffline';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import { useTheme } from '../../../../../util/theme';
import ButtonIconGlass from '../../../../../component-library/components-temp/ButtonIconGlass';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';
import HeaderHubGlass from '../../../../../component-library/components-temp/HeaderHubGlass';
import {
  PredictSearchSelectorsIDs,
  getPredictSearchSelector,
  getPredictFeedSelector,
} from '../../Predict.testIds';
import type { TransactionActiveAbTestEntry } from '../../../../../util/transactions/transaction-active-ab-test-attribution-registry';

export interface PredictSearchOverlayProps {
  isVisible: boolean;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onClose: () => void;
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
  /** Active feed tab when search was opened (omitted on the tab-less home). */
  predictFeedTab?: string;
  /** How the user entered the surface where search was opened. */
  entryPoint?: string;
}

const SEARCH_DEBOUNCE_MS = 200;

/**
 * Full-screen Predict search overlay.
 *
 * Shared between the legacy `PredictFeed` and the redesigned `PredictHome`
 * shell so the search UX has a single source of truth (behavior unchanged from
 * the original inline `PredictFeed` implementation).
 */
const PredictSearchOverlay: React.FC<PredictSearchOverlayProps> = ({
  isVisible,
  searchQuery,
  onSearchChange,
  onClose,
  transactionActiveAbTests,
  predictFeedTab,
  entryPoint,
}) => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const inputRef = useRef<TextInput>(null);
  const popScale = useSharedValue(0.92);

  useEffect(() => {
    if (!isVisible) {
      popScale.value = 0.92;
      return undefined;
    }
    popScale.value = withTiming(1, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [isVisible, popScale]);

  const popContainerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: popScale.value }],
  }));
  const debouncedSearchQuery = useDebouncedValue(
    searchQuery,
    SEARCH_DEBOUNCE_MS,
  );
  const isDebouncing = searchQuery !== debouncedSearchQuery;

  const upDownEnabled = useSelector(selectPredictUpDownEnabledFlag);
  const refine = upDownEnabled ? deduplicateSeriesMarkets : undefined;

  const { marketData, totalResults, isFetching, error, refetch } =
    usePredictSearchMarketData({
      q: debouncedSearchQuery,
      pageSize: 20,
      refine,
      enabled: isVisible,
    });

  const isSearchLoading = isDebouncing || isFetching;
  const hasSearchQuery = debouncedSearchQuery.trim().length > 0;

  // Fire `queried` once per resolved (non-empty) query — i.e. after debounce
  // settles and the fetch completes without error. The ref guards against
  // re-firing for the same query when `marketData` re-renders, but clearing the
  // live input resets the guard immediately so the same term can be tracked if
  // the user searches again without closing the overlay.
  const lastTrackedQueryRef = useRef<string | null>(null);
  useEffect(() => {
    if (!searchQuery.trim()) {
      lastTrackedQueryRef.current = null;
    }
  }, [searchQuery]);

  useEffect(() => {
    if (!isVisible) {
      lastTrackedQueryRef.current = null;
      return;
    }
    const q = debouncedSearchQuery.trim();
    if (!q || isSearchLoading || error || lastTrackedQueryRef.current === q) {
      return;
    }
    lastTrackedQueryRef.current = q;
    Engine.context.PredictController.trackSearchInteracted({
      interactionType: PredictEventValues.SEARCH_INTERACTION.QUERIED,
      predictFeedTab,
      entryPoint,
      searchQuery: q,
      // Report the server's total match count, not the visible page length.
      // `marketData` is capped at `pageSize` and post-dedup, so it undercounts
      // any query matching more results than the first page holds.
      resultsCount: totalResults,
    });
  }, [
    isVisible,
    debouncedSearchQuery,
    isSearchLoading,
    error,
    totalResults,
    predictFeedTab,
    entryPoint,
  ]);

  const handleResultPress = useCallback(
    (market: PredictMarketType) => {
      Engine.context.PredictController.trackSearchInteracted({
        interactionType: PredictEventValues.SEARCH_INTERACTION.RESULT_CLICKED,
        predictFeedTab,
        entryPoint,
        searchQuery: debouncedSearchQuery.trim(),
        marketId: market.id,
        marketTitle: market.title,
      });
    },
    [predictFeedTab, entryPoint, debouncedSearchQuery],
  );

  const renderItem = useCallback(
    (info: { item: PredictMarketType; index: number }) => (
      <PredictMarket
        market={info.item}
        entryPoint={PredictEventValues.ENTRY_POINT.SEARCH}
        testID={getPredictSearchSelector.resultCard(info.index)}
        predictFeedTab={predictFeedTab}
        transactionActiveAbTests={transactionActiveAbTests}
        onCardPress={() => handleResultPress(info.item)}
      />
    ),
    [predictFeedTab, transactionActiveAbTests, handleResultPress],
  );

  const keyExtractor = useCallback((item: PredictMarketType) => item.id, []);

  if (!isVisible) {
    return null;
  }

  return (
    <Reanimated.View
      style={[
        tw.style('absolute inset-0 z-20', {
          backgroundColor: colors.background.default,
        }),
        popContainerStyle,
      ]}
    >
      <HeaderHubGlass
        isFloating={false}
        includesTopInset
        title={strings('wallet.predict')}
        titleMode="always"
        leadingItem="avatar"
        endAccessory={
          <ButtonIconGlass
            isCapsule
            size={ButtonIconSize.Md}
            iconName={IconName.Close}
            onPress={onClose}
            accessibilityLabel={strings('navigation.close')}
          />
        }
      />

      <Box className="w-full px-4 pb-2 pt-1">
        <CapsuleGlass className="h-11 gap-3 px-4">
          <Icon
            name={IconName.Search}
            size={IconSize.Md}
            color={IconColor.IconDefault}
          />
          <Input
            ref={inputRef}
            value={searchQuery}
            onChangeText={onSearchChange}
            placeholder={strings('predict.search_placeholder')}
            accessibilityLabel={strings('predict.search_placeholder')}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            isStateStylesDisabled
            className="flex-1 border-0 bg-transparent px-0"
          />
          {Boolean(searchQuery) && (
            <Pressable
              onPress={() => onSearchChange('')}
              accessibilityRole="button"
              accessibilityLabel={strings('wallet.clear_search')}
              hitSlop={8}
              testID={PredictSearchSelectorsIDs.CLEAR_BUTTON}
            >
              <Icon
                name={IconName.CircleX}
                size={IconSize.Md}
                color={IconColor.IconDefault}
              />
            </Pressable>
          )}
        </CapsuleGlass>
      </Box>

      <Box className="flex-1">
        {isSearchLoading ? (
          <Box className="px-4">
            <PredictMarketSkeleton
              testID={getPredictFeedSelector.searchSkeleton(1)}
            />
            <PredictMarketSkeleton
              testID={getPredictFeedSelector.searchSkeleton(2)}
            />
            <PredictMarketSkeleton
              testID={getPredictFeedSelector.searchSkeleton(3)}
            />
          </Box>
        ) : error && hasSearchQuery ? (
          <PredictOffline onRetry={refetch} />
        ) : !marketData || marketData.length === 0 ? (
          hasSearchQuery ? (
            <Box className="flex-1 items-center justify-center p-8">
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.PrimaryAlternative}
              >
                {strings('predict.search_no_markets_found', {
                  q: searchQuery,
                })}
              </Text>
            </Box>
          ) : null
        ) : (
          <FlashList<PredictMarketType>
            data={marketData}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            contentContainerStyle={tw.style('px-4 pb-4')}
            showsVerticalScrollIndicator={false}
          />
        )}
      </Box>
    </Reanimated.View>
  );
};

export default PredictSearchOverlay;
