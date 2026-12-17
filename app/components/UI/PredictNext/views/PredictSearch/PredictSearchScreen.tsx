import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FlatList, type ListRenderItemInfo } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type RouteProp,
  useIsFocused,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Box,
  Button,
  ButtonIconSize,
  ButtonVariant,
  IconName,
  Text,
  TextColor,
} from '@metamask/design-system-react-native';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import ButtonIconGlass from '../../../../../component-library/components-temp/ButtonIconGlass';
import HeaderHubGlass from '../../../../../component-library/components-temp/HeaderHubGlass';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import {
  SEARCH_QUERY_MAX_LENGTH,
  useSearchEvents,
} from '../../hooks/useSearchEvents';
import { useEventsWithLiveData } from '../../hooks/useEventsWithLiveData';
import { PredictEventCard } from '../../events/cards';
import { PredictNextRoutes } from '../../navigation/routes';
import type { PredictNextStackParamList } from '../../navigation/types';
import type { PredictEvent, PredictMarket, PredictOutcome } from '../../types';
import { usePredictOrderFlow } from '../PredictOrderFlow';
import { strings } from '../../../../../../locales/i18n';
import { PredictSearchScreenTestIds } from './PredictSearchScreen.testIds';
import PrototypeSearchComposer, {
  PROTOTYPE_SEARCH_COMPOSER_HEIGHT,
} from '../../../../Nav/Main/HomeTabs/PrototypeSearchComposer';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { usePredictAnalytics } from '../../analytics';
import type { PredictSearchInteractionType } from '../../analytics/discovery';
import type { PredictEventOwnProperties } from '../../analytics/sharedProperties';

const SEARCH_DEBOUNCE_MS = 300;
const NO_EVENTS: readonly PredictEvent[] = [];

const getEventKey = (event: PredictEvent) => `${event.venueId}-${event.id}`;
const EventSeparator = () => <Box className="h-3" />;

interface SearchEventRowProps {
  event: PredictEvent;
  position: number;
  onOpenEvent: (event: PredictEvent, position: number) => void;
  onOrderStart: (event: PredictEvent, position: number) => void;
}

const SearchEventRow = React.memo(
  ({ event, position, onOpenEvent, onOrderStart }: SearchEventRowProps) => {
    const { openBuyOrder } = usePredictOrderFlow();
    const handleOrder = useCallback(
      (
        orderEvent: PredictEvent,
        market: PredictMarket,
        outcome: PredictOutcome,
      ) => {
        onOrderStart(orderEvent, position);
        openBuyOrder(orderEvent, market, outcome, 'search_result_card');
      },
      [onOrderStart, openBuyOrder, position],
    );

    return (
      <PredictEventCard
        event={event}
        variant="featured"
        onPress={() => onOpenEvent(event, position)}
        onOrder={handleOrder}
      />
    );
  },
);

/**
 * What Search events say about the query: its trimmed length only.
 *
 * PRED-1272 asks for the search text itself (`search_query`, trimmed and
 * lowercased). It is left out until privacy signs that off: a search box is
 * where a user is most likely to type something that identifies them.
 */
export const getSearchQueryProperties = (
  query: string,
): PredictEventOwnProperties => {
  const length = Math.min(query.trim().length, SEARCH_QUERY_MAX_LENGTH);
  return length > 0 ? { query_length: length } : {};
};

const Message = ({ testID, text }: { testID: string; text: string }) => (
  <Box testID={testID} className="items-center px-4 py-8">
    <Text color={TextColor.TextAlternative}>{text}</Text>
  </Box>
);

const SearchLoading = () => (
  <Box testID={PredictSearchScreenTestIds.LOADING} className="gap-3 px-3 pt-2">
    <Box className="h-40 rounded-2xl bg-muted" />
    <Box className="h-40 rounded-2xl bg-muted" />
  </Box>
);

const SearchError = ({ onRetry }: { onRetry: () => void }) => (
  <Box
    testID={PredictSearchScreenTestIds.ERROR}
    className="items-start gap-2 px-4 py-6"
  >
    <Text>{strings('predict_next.search.error')}</Text>
    <Button
      testID={PredictSearchScreenTestIds.RETRY}
      variant={ButtonVariant.Tertiary}
      onPress={onRetry}
    >
      {strings('predict_next.search.retry')}
    </Button>
  </Box>
);

export const PredictSearchScreen = () => {
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const isFocused = useIsFocused();
  const { venueId } =
    useRoute<RouteProp<PredictNextStackParamList, 'PredictNextSearch'>>()
      .params;
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const hasInput = query.trim().length > 0;
  const hasQuery = debouncedQuery.trim().length > 0;
  const isDebouncing = query.trim() !== debouncedQuery.trim();
  const { data, isError, isLoading, refetch } = useSearchEvents(
    venueId,
    debouncedQuery,
  );
  // `isLoading` is `isPending && isFetching`; a fresh query key commits one
  // frame as pending-but-not-fetching before the observer starts the request.
  // Treat any enabled query without results as pending so that frame cannot
  // fall through to the empty state. `isFetching` is deliberately excluded so
  // cached results stay visible during background refetches.
  const isPendingResults = hasQuery && !isError && data === undefined;
  const resultEvents = data?.events ?? NO_EVENTS;
  const events = useEventsWithLiveData(venueId, resultEvents, {
    isVisible: isFocused,
    marketScope: 'card',
  });
  // Predict Search Interacted.
  const { trackEvent } = usePredictAnalytics();
  const trackSearch = useCallback(
    (
      interactionType: PredictSearchInteractionType,
      properties: PredictEventOwnProperties = {},
    ) =>
      trackEvent(MetaMetricsEvents.PREDICT_SEARCH_INTERACTED, {
        interaction_type: interactionType,
        ...properties,
      }),
    [trackEvent],
  );
  // The last finished search, and whether a result was tapped since:
  // leaving without a tap after it is `abandoned`.
  const lastQueriedRef = useRef<string | undefined>(undefined);
  const hasTappedSinceSearchRef = useRef(false);
  useEffect(() => {
    trackSearch('opened');
  }, [trackSearch]);
  const settledQuery = debouncedQuery.trim();
  const isSearchSettled =
    hasQuery && !isDebouncing && !isLoading && !isPendingResults;
  const resultCount = resultEvents.length;
  useEffect(() => {
    if (!isSearchSettled || lastQueriedRef.current === settledQuery) {
      return;
    }
    lastQueriedRef.current = settledQuery;
    hasTappedSinceSearchRef.current = false;
    let searchStatus = 'results';
    if (isError) {
      searchStatus = 'error';
    } else if (resultCount === 0) {
      searchStatus = 'empty';
    }
    trackSearch('queried', {
      ...getSearchQueryProperties(settledQuery),
      results_count: isError ? undefined : resultCount,
      search_status: searchStatus,
    });
  }, [isError, isSearchSettled, resultCount, settledQuery, trackSearch]);
  const trackResult = useCallback(
    (
      interactionType: 'result_clicked' | 'result_order_clicked',
      event: PredictEvent,
      position: number,
    ) => {
      hasTappedSinceSearchRef.current = true;
      trackSearch(interactionType, {
        ...getSearchQueryProperties(lastQueriedRef.current ?? ''),
        item_position: position,
        event_id: event.id,
      });
    },
    [trackSearch],
  );
  const handleOrderStart = useCallback(
    (event: PredictEvent, position: number) =>
      trackResult('result_order_clicked', event, position),
    [trackResult],
  );
  // Cancel and Back both leave through here. Abandoned needs a finished
  // search to abandon: leaving before searching sends nothing.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', () => {
        if (
          lastQueriedRef.current === undefined ||
          hasTappedSinceSearchRef.current
        ) {
          return;
        }
        trackSearch(
          'abandoned',
          getSearchQueryProperties(lastQueriedRef.current ?? ''),
        );
      }),
    [navigation, trackSearch],
  );
  // TMCU-1969 prototype: results scroll clear of the bottom search field.
  const listContentContainerStyle = useMemo(
    () =>
      tw.style('px-3', {
        paddingBottom: insets.bottom + PROTOTYPE_SEARCH_COMPOSER_HEIGHT + 24,
      }),
    [tw, insets.bottom],
  );

  const handleClose = useCallback(
    () =>
      navigation.canGoBack()
        ? navigation.goBack()
        : navigation.navigate(PredictNextRoutes.HOME),
    [navigation],
  );
  const handleOpenEvent = useCallback(
    (event: PredictEvent, position: number) => {
      trackResult('result_clicked', event, position);
      navigation.navigate(PredictNextRoutes.EVENT, {
        venueId: event.venueId,
        eventId: event.id,
        titleSnapshot: event.title,
      });
    },
    [navigation, trackResult],
  );
  const handleRetry = useCallback(() => {
    refetch().catch(() => undefined);
  }, [refetch]);
  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<PredictEvent>) => (
      <SearchEventRow
        event={item}
        position={index}
        onOpenEvent={handleOpenEvent}
        onOrderStart={handleOrderStart}
      />
    ),
    [handleOpenEvent, handleOrderStart],
  );

  let content: React.ReactNode;
  if (!hasInput) {
    // Idle follows the live input, not the debounced value, so clearing the
    // field returns to idle immediately instead of showing a skeleton for the
    // remainder of the debounce window.
    content = (
      <Message
        testID={PredictSearchScreenTestIds.IDLE}
        text={strings('predict_next.search.idle')}
      />
    );
  } else if (isDebouncing || isLoading || isPendingResults) {
    content = <SearchLoading />;
  } else if (isError) {
    content = <SearchError onRetry={handleRetry} />;
  } else if (events.length === 0) {
    content = (
      <Message
        testID={PredictSearchScreenTestIds.EMPTY}
        text={strings('predict_next.search.empty', {
          query: debouncedQuery.trim(),
        })}
      />
    );
  } else {
    content = (
      <FlatList
        testID={PredictSearchScreenTestIds.LIST}
        data={events}
        renderItem={renderItem}
        keyExtractor={getEventKey}
        ItemSeparatorComponent={EventSeparator}
        contentContainerStyle={listContentContainerStyle}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      />
    );
  }

  const popScale = useSharedValue(0.9);
  const popOpacity = useSharedValue(0);

  useEffect(() => {
    popScale.value = withTiming(1, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
    popOpacity.value = withTiming(1, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [popOpacity, popScale]);

  const popContainerStyle = useAnimatedStyle(() => ({
    opacity: popOpacity.value,
    transform: [{ scale: popScale.value }],
  }));

  return (
    <Reanimated.View
      testID={PredictSearchScreenTestIds.VIEW}
      style={[tw.style('flex-1 bg-default'), popContainerStyle]}
    >
      <HeaderHubGlass
        isFloating={false}
        includesTopInset
        title={strings('predict_next.home.title')}
        titleMode="always"
        leadingItem="avatar"
        endAccessory={
          <ButtonIconGlass
            isCapsule
            size={ButtonIconSize.Md}
            iconName={IconName.Close}
            onPress={handleClose}
            accessibilityLabel={strings('navigation.close')}
          />
        }
      />
      <Box className="flex-1 pt-2">{content}</Box>
      {/* TMCU-1969 prototype: the field sits above the keyboard, like Home search. */}
      <PrototypeSearchComposer
        value={query}
        onChangeText={setQuery}
        onClose={handleClose}
        autoFocus
        placeholder={strings('predict_next.search.placeholder')}
        maxLength={SEARCH_QUERY_MAX_LENGTH}
        inputTestID={PredictSearchScreenTestIds.INPUT}
        closeTestID={PredictSearchScreenTestIds.CANCEL}
      />
    </Reanimated.View>
  );
};
