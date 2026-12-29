import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { SectionList, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  IconSize,
  Spinner,
  Text,
  TextColor,
  TextVariant,
  FontWeight,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { CardTransaction } from '../../../../../core/Engine/controllers/card-controller/provider-types';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import { useCardHeaderHandlers } from '../../hooks/useCardHeaderHandlers';
import { useCardTransactions } from '../../hooks/useCardTransactions';
import type { CardScreensStackParamList } from '../../types/navigation';
import { formatCardTransactionDate } from '../../utils/cardTransactionDisplayInfo';
import CardTransactionRow from '../../components/CardTransactionRow/CardTransactionRow';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { PullToRefresh } from '../../../../../component-library/components-temp/PullToRefresh';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

interface TransactionSection {
  title: string;
  data: CardTransaction[];
}

function dateKeyLocal(time: number): string {
  const date = new Date(time);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function groupTransactionsByDate(
  transactions: CardTransaction[],
): TransactionSection[] {
  const groups = new Map<string, CardTransaction[]>();

  for (const transaction of transactions) {
    const key = dateKeyLocal(transaction.timestamp);
    const existing = groups.get(key);
    if (existing) {
      existing.push(transaction);
    } else {
      groups.set(key, [transaction]);
    }
  }

  return Array.from(groups.entries()).map(([, data]) => ({
    title: formatCardTransactionDate(data[0]?.timestamp ?? Date.now()),
    data,
  }));
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
});

const CardTransactionHistory = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<CardScreensStackParamList>>();
  const insets = useSafeAreaInsets();
  const tw = useTailwind();
  const privacyMode = useSelector(selectPrivacyMode);
  const headerHandlers = useCardHeaderHandlers('back');
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { trackEvent, createEventBuilder } = useAnalytics();
  const hasTrackedOpen = useRef(false);

  const {
    items,
    hasMore,
    loadMore,
    isLoadingMore,
    isLoading,
    error,
    isLoadMoreError,
    refetch,
    isFetching,
  } = useCardTransactions();

  const [isRefreshing, setIsRefreshing] = useState(false);

  const sections = useMemo(() => groupTransactionsByDate(items), [items]);

  useEffect(() => {
    if (hasTrackedOpen.current) {
      return;
    }
    hasTrackedOpen.current = true;
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.CARD_TRANSACTION_HISTORY_OPENED,
      ).build(),
    );
  }, [createEventBuilder, trackEvent]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refetch();
    } finally {
      setIsRefreshing(false);
    }
  }, [refetch]);

  const handleRetry = useCallback(() => {
    refetch();
  }, [refetch]);

  const handleTransactionPress = useCallback(
    (transaction: CardTransaction) => {
      navigation.navigate(Routes.CARD.TRANSACTION_DETAILS, {
        transactionId: transaction.id,
        transaction,
      });
    },
    [navigation],
  );

  const handleEndReached = useCallback(() => {
    if (hasMore && !isLoadingMore && !error) {
      loadMore();
    }
  }, [error, hasMore, isLoadingMore, loadMore]);

  const listFooter = isLoadingMore ? (
    <Box className="items-center py-4">
      <Spinner spinnerIconProps={{ size: IconSize.Lg }} />
    </Box>
  ) : error && items.length > 0 && isLoadMoreError ? (
    <Box className="items-center gap-2 py-4">
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {strings('card.transactions.load_error_more')}
      </Text>
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Md}
        onPress={loadMore}
        className="self-center"
        testID="card-transaction-history-load-more-retry"
      >
        {strings('card.transactions.retry')}
      </Button>
    </Box>
  ) : error && items.length > 0 ? (
    <Box className="items-center gap-2 py-4">
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {strings('card.transactions.load_error')}
      </Text>
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Md}
        onPress={handleRetry}
        className="self-center"
        testID="card-transaction-history-retry"
      >
        {strings('card.transactions.retry')}
      </Button>
    </Box>
  ) : !hasMore && items.length > 0 ? (
    <Box className="items-center py-4">
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {strings('card.transactions.end_of_list')}
      </Text>
    </Box>
  ) : null;

  const showEmptyLoading =
    isLoading || (isFetching && items.length === 0 && !isRefreshing);

  const renderEmpty = () => {
    if (showEmptyLoading) {
      return (
        <Box className="flex-1 items-center justify-center py-12">
          <Spinner spinnerIconProps={{ size: IconSize.Xl }} />
        </Box>
      );
    }

    if (error) {
      return (
        <Box className="flex-1 items-center justify-center gap-3 px-8 py-12">
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('card.transactions.load_error')}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Md}
            onPress={handleRetry}
            className="self-center"
            testID="card-transaction-history-retry"
          >
            {strings('card.transactions.retry')}
          </Button>
        </Box>
      );
    }

    return (
      <Box className="flex-1 items-center justify-center px-8 py-12">
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="text-center"
        >
          {strings('card.transactions.empty')}
        </Text>
      </Box>
    );
  };

  return (
    <Box
      style={[styles.safeArea, { paddingTop: insets.top }]}
      className="flex-1 bg-background-default"
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={strings('card.transactions.title')}
        includesTopInset={false}
        className="bg-background-default"
        onBack={headerHandlers.onBack}
      />

      <PullToRefresh refreshing={isRefreshing} onRefresh={handleRefresh}>
        {({ scrollProps, refreshControl, renderScrollComponent }) => (
          <SectionList
            sections={sections}
            keyExtractor={(item) => item.id}
            renderSectionHeader={({ section }) => (
              <Box className="bg-background-default px-4 pb-1 pt-2">
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextAlternative}
                >
                  {section.title}
                </Text>
              </Box>
            )}
            renderItem={({ item }) => (
              <CardTransactionRow
                transaction={item}
                onPress={handleTransactionPress}
                privacyMode={privacyMode}
              />
            )}
            ListEmptyComponent={renderEmpty}
            ListFooterComponent={listFooter}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.3}
            {...scrollProps}
            renderScrollComponent={renderScrollComponent}
            refreshControl={refreshControl}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={tw.style(
              items.length === 0 ? 'flex-grow' : undefined,
            )}
          />
        )}
      </PullToRefresh>
    </Box>
  );
};

export default CardTransactionHistory;
