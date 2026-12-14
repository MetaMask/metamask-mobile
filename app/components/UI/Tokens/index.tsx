import React, {
  useState,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import type { TabRefreshHandle } from '../../Views/Wallet/types';
import { ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { TokenList } from './TokenList/TokenList';
import { WalletViewSelectorsIDs } from '../../Views/Wallet/WalletView.testIds';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  Icon,
  IconColor,
  IconName,
  IconSize,
  TabEmptyState,
  TextFieldSearch,
} from '@metamask/design-system-react-native';
import BaseControlBar from '../shared/BaseControlBar/BaseControlBar';
import { ScamWarningModal } from './TokenList/ScamWarningModal/ScamWarningModal';
import TokenListSkeleton from './TokenList/TokenListSkeleton/TokenListSkeleton';
import { PullToRefreshScrollView } from '../../../component-library/components-temp/PullToRefresh';
import {
  selectAssetsBySelectedAccountGroup,
  selectSortedAssetsBySelectedAccountGroup,
} from '../../../selectors/assets/assets-list';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useRemoveToken } from './hooks/useRemoveToken';
import { useRefreshTokens } from './hooks/useRefreshTokens';
import { useTokenListFilteringEvent } from './hooks/useTokenListFilteringEvent';
import { useFilteredTokenKeys } from './hooks/useFilteredTokenKeys';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { TokensEmptyState } from '../TokensEmptyState';
import { isMusdToken } from '../Earn/constants/musd';
import RemoveTokenBottomSheet from './TokenList/RemoveTokenBottomSheet';
import { strings } from '../../../../locales/i18n';
import { selectMoneyHubEnabledFlag } from '../Money/selectors/featureFlags';
import { useAssetsHaveLoaded } from '../Assets/hooks/useAssetsHaveLoaded';
import { shouldShowAssetsLoadingSkeleton } from '../Assets/utils/shouldShowAssetsLoadingSkeleton';

// Same delay as the Explore search, so typing does not re-filter on every key.
const SEARCH_DEBOUNCE_MS = 200;

interface TokensProps {
  /**
   * Whether this is the full view (with header and safe area) or tab view
   */
  isFullView?: boolean;
  /**
   * When true, show only mUSD token positions (for Cash full view).
   * Hides add-token bar and uses cash-specific empty state when empty.
   */
  showOnlyMusd?: boolean;
  /**
   * When true (and showOnlyMusd), user has mUSD on at least one chain.
   * Used to show a network-aware empty state when the filtered list is empty
   * (e.g. network filter set to a chain without mUSD).
   */
  hasMusdBalanceOnAnyChain?: boolean;
  listHeaderComponent?: React.ReactElement;
  listFooterComponent?: React.ReactElement;
  /**
   * Optional external refresh state. When provided, it overrides the internal
   * token refresh wiring so callers (e.g. the Money Hub) can compose their own
   * refresher. Applied to both the FlashList-backed list and the empty-state
   * ScrollView.
   */
  refreshing?: boolean;
  onRefresh?: () => void;
  /**
   * When true, suppress the internal TokenListSkeleton. Useful when the parent
   * already handles its own loading state (e.g. CashTokensFullView).
   */
  hideLoadingSkeleton?: boolean;
  /**
   * When true, mUSD rows render only the native balance on the secondary row
   * (no token price / 24h change). Used by the Money Hub.
   */
  hideSecondaryPriceRow?: boolean;
}

type TokensEmptyContentProps = Pick<
  TokensProps,
  | 'isFullView'
  | 'showOnlyMusd'
  | 'hasMusdBalanceOnAnyChain'
  | 'listHeaderComponent'
  | 'listFooterComponent'
  | 'refreshing'
  | 'onRefresh'
> & { bottomInset: number };

const TokensEmptyContent = ({
  isFullView,
  showOnlyMusd,
  hasMusdBalanceOnAnyChain,
  listHeaderComponent,
  listFooterComponent,
  refreshing,
  onRefresh,
  bottomInset,
}: TokensEmptyContentProps) => {
  const tw = useTailwind();

  const cashEmptyDescription =
    showOnlyMusd && hasMusdBalanceOnAnyChain
      ? strings('homepage.sections.money_empty_description_network_filter')
      : showOnlyMusd
        ? strings('homepage.sections.money_empty_description')
        : undefined;

  const emptyState = (
    <Box className={isFullView ? 'items-center px-4' : 'items-center'}>
      {cashEmptyDescription !== undefined ? (
        <TokensEmptyState description={cashEmptyDescription} />
      ) : (
        <TokensEmptyState />
      )}
    </Box>
  );

  if (listHeaderComponent || listFooterComponent || onRefresh) {
    if (!onRefresh) {
      return (
        <ScrollView
          style={tw`flex-1`}
          contentContainerStyle={
            isFullView ? { paddingBottom: bottomInset } : undefined
          }
          showsVerticalScrollIndicator={false}
        >
          {listHeaderComponent}
          {emptyState}
          {listFooterComponent}
        </ScrollView>
      );
    }

    return (
      <PullToRefreshScrollView
        refreshing={refreshing ?? false}
        onRefresh={onRefresh}
        scrollViewProps={{
          style: tw`flex-1`,
          contentContainerStyle: isFullView
            ? { paddingBottom: bottomInset }
            : undefined,
          showsVerticalScrollIndicator: false,
        }}
      >
        {listHeaderComponent}
        {emptyState}
        {listFooterComponent}
      </PullToRefreshScrollView>
    );
  }

  return emptyState;
};

const Tokens = forwardRef<TabRefreshHandle, TokensProps>(
  (
    {
      isFullView = false,
      showOnlyMusd = false,
      hasMusdBalanceOnAnyChain: hasMusdBalanceOnAnyChainProp,
      listHeaderComponent,
      listFooterComponent,
      refreshing: externalRefreshing,
      onRefresh: externalOnRefresh,
      hideLoadingSkeleton = false,
      hideSecondaryPriceRow = false,
    },
    ref,
  ) => {
    const { bottom: bottomInset } = useSafeAreaInsets();
    const { trackEvent, createEventBuilder } = useAnalytics();
    const tw = useTailwind();

    const [internalRefreshing, setInternalRefreshing] = useState(false);
    const { refresh: refreshTokensForGroup } = useRefreshTokens();

    const shouldExcludeMusdFromMainList = useSelector(
      selectMoneyHubEnabledFlag,
    );

    const assetsHaveLoaded = useAssetsHaveLoaded();
    const assetsByChain = useSelector(selectAssetsBySelectedAccountGroup);
    const hasTrackedScreenViewRef = useRef(false);

    // Memoize selector computation for better performance
    const sortedTokenKeys = useSelector(
      selectSortedAssetsBySelectedAccountGroup,
    );
    const isTokenListLoading = shouldShowAssetsLoadingSkeleton({
      assetsHaveLoaded,
      assetsByChain,
      musdOnly: showOnlyMusd,
    });

    // When showOnlyMusd: only mUSD. Otherwise, exclude mUSD while it is surfaced
    // in the Money hub.
    const tokenKeysForList = useMemo(
      () =>
        showOnlyMusd
          ? sortedTokenKeys.filter((key) => isMusdToken(key.address))
          : shouldExcludeMusdFromMainList
            ? sortedTokenKeys.filter((key) => !isMusdToken(key.address))
            : sortedTokenKeys,
      [sortedTokenKeys, showOnlyMusd, shouldExcludeMusdFromMainList],
    );

    const [searchQuery, setSearchQuery] = useState('');
    const debouncedQuery = useDebouncedValue(searchQuery, SEARCH_DEBOUNCE_MS);
    const isDebouncing = searchQuery.trim() !== debouncedQuery.trim();
    const searchedTokenKeys = useFilteredTokenKeys(
      tokenKeysForList,
      debouncedQuery,
    );
    const clearSearch = useCallback(() => setSearchQuery(''), []);

    const [, forceUpdate] = useState(0);

    // Force re-render when coming back into focus to ensure the component
    // picks up any network changes that happened while navigated away
    // (e.g., when returning from trending flow after network switch)
    useFocusEffect(
      useCallback(() => {
        forceUpdate((n) => n + 1);
      }, [forceUpdate]),
    );

    useEffect(() => {
      if (!isFullView || !assetsHaveLoaded || hasTrackedScreenViewRef.current)
        return;
      hasTrackedScreenViewRef.current = true;
      trackEvent(
        createEventBuilder(MetaMetricsEvents.POSITION_SCREEN_VIEWED)
          .addProperties({
            item_count: tokenKeysForList.length,
            location: 'homepage',
            is_empty: tokenKeysForList.length === 0,
            screen_type: showOnlyMusd ? 'cash' : 'tokens',
          })
          .build(),
      );
    }, [
      isFullView,
      assetsHaveLoaded,
      tokenKeysForList.length,
      showOnlyMusd,
      trackEvent,
      createEventBuilder,
    ]);

    const {
      removeTokenState,
      showRemoveMenu,
      removeToken,
      handleClose: handleCloseRemoveTokenBottomSheet,
      showScamWarningModal,
      setShowScamWarningModal,
    } = useRemoveToken();

    const internalOnRefresh = useCallback(async () => {
      setInternalRefreshing(true);
      await refreshTokensForGroup().finally(() => {
        setInternalRefreshing(false);
      });
    }, [refreshTokensForGroup]);

    const refreshing = externalRefreshing ?? internalRefreshing;
    const onRefresh = externalOnRefresh ?? internalOnRefresh;

    // One event per settled, non-empty query (never per keystroke).
    const lastTrackedQueryRef = useRef('');
    const trackFiltering = useTokenListFilteringEvent();
    const resultCount = searchedTokenKeys.length;
    useEffect(() => {
      const query = debouncedQuery.trim().toLowerCase();
      if (!isFullView || !assetsHaveLoaded || !query) {
        lastTrackedQueryRef.current = '';
        return;
      }
      if (query === lastTrackedQueryRef.current) return;
      lastTrackedQueryRef.current = query;
      trackFiltering('searched', {
        searchQuery: query,
        extra: { query_length: query.length, result_count: resultCount },
      });
    }, [
      debouncedQuery,
      isFullView,
      assetsHaveLoaded,
      resultCount,
      trackFiltering,
    ]);

    useImperativeHandle(ref, () => ({
      refresh: onRefresh,
    }));

    const handleScamWarningModal = useCallback(
      (chainId: string | null) => {
        setShowScamWarningModal(chainId);
      },
      [setShowScamWarningModal],
    );

    const maxItems = useMemo(() => {
      if (isFullView) {
        return undefined;
      }
      return 10;
    }, [isFullView]);

    // Determine which content to render based on loading and token state
    const tokenContent = useMemo(() => {
      // Soft-gate like extension: unsettled loads with real balances skip the
      // skeleton. When there is still nothing to show, always render a skeleton
      // (including Cash's hideLoadingSkeleton path) so the list does not go
      // blank after CashTokensFullView drops its one-tick placeholder.
      if (isTokenListLoading) {
        return (
          <Box className={isFullView ? 'px-4' : undefined}>
            <TokenListSkeleton />
          </Box>
        );
      }

      if (isDebouncing) {
        if (hideLoadingSkeleton) {
          return null;
        }
        return (
          <Box className={isFullView ? 'px-4' : undefined}>
            <TokenListSkeleton />
          </Box>
        );
      }

      if (tokenKeysForList.length > 0 && searchedTokenKeys.length === 0) {
        return (
          <Box className="flex-1 items-center justify-center px-6 py-12">
            <TabEmptyState
              icon={
                <Icon
                  name={IconName.Search}
                  size={IconSize.Xl}
                  color={IconColor.IconMuted}
                />
              }
              description={strings('wallet.no_tokens_match_search')}
              actionButtonText={strings('wallet.clear_search')}
              onAction={clearSearch}
            />
          </Box>
        );
      }

      if (tokenKeysForList.length > 0) {
        return (
          <TokenList
            tokenKeys={searchedTokenKeys}
            refreshing={refreshing}
            onRefresh={onRefresh}
            showRemoveMenu={showRemoveMenu}
            setShowScamWarningModal={handleScamWarningModal}
            maxItems={maxItems}
            isFullView={isFullView}
            listHeaderComponent={listHeaderComponent}
            listFooterComponent={listFooterComponent}
            hideSecondaryPriceRow={hideSecondaryPriceRow}
          />
        );
      }

      return (
        <TokensEmptyContent
          isFullView={isFullView}
          showOnlyMusd={showOnlyMusd}
          hasMusdBalanceOnAnyChain={hasMusdBalanceOnAnyChainProp}
          listHeaderComponent={listHeaderComponent}
          listFooterComponent={listFooterComponent}
          refreshing={refreshing}
          onRefresh={onRefresh}
          bottomInset={bottomInset}
        />
      );
    }, [
      isTokenListLoading,
      isDebouncing,
      hideLoadingSkeleton,
      isFullView,
      tokenKeysForList,
      searchedTokenKeys,
      clearSearch,
      showOnlyMusd,
      hasMusdBalanceOnAnyChainProp,
      refreshing,
      onRefresh,
      showRemoveMenu,
      handleScamWarningModal,
      maxItems,
      listHeaderComponent,
      listFooterComponent,
      hideSecondaryPriceRow,
      bottomInset,
    ]);

    return (
      <Box
        className={!isFullView ? 'bg-default' : 'flex-1 bg-default'}
        testID={WalletViewSelectorsIDs.TOKENS_CONTAINER}
      >
        {isFullView && !showOnlyMusd && (
          <Box className="px-4 pb-2 pt-1">
            <TextFieldSearch
              value={searchQuery}
              onChangeText={setSearchQuery}
              onPressClearButton={clearSearch}
              placeholder={strings('wallet.search_tokens')}
              inputAccessibilityLabel={strings('wallet.search_tokens')}
              inputProps={{
                autoComplete: 'off',
                autoCorrect: false,
                autoCapitalize: 'none',
                testID: WalletViewSelectorsIDs.TOKENS_SEARCH_INPUT,
              }}
            />
          </Box>
        )}
        {!showOnlyMusd && (
          <BaseControlBar
            networkFilterTestId={WalletViewSelectorsIDs.TOKEN_NETWORK_FILTER}
            searchQuery={searchQuery}
            style={isFullView ? tw`px-4 pb-3 pt-2` : undefined}
          />
        )}
        {tokenContent}
        <ScamWarningModal
          showScamWarningModal={showScamWarningModal}
          setShowScamWarningModal={setShowScamWarningModal}
        />
        <RemoveTokenBottomSheet
          isVisible={removeTokenState.isVisible}
          onClose={handleCloseRemoveTokenBottomSheet}
          onRemove={removeToken}
        />
      </Box>
    );
  },
);

Tokens.displayName = 'Tokens';

export default Tokens;
