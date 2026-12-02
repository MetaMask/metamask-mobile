import React, { useCallback, useRef, useMemo, useEffect } from 'react';
import { DeviceEventEmitter, type RefreshControlProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList, FlashListRef } from '@shopify/flash-list';
import { useSelector } from 'react-redux';
import { PullToRefresh } from '../../../../component-library/components-temp/PullToRefresh';
import {
  selectIsTokenNetworkFilterEqualCurrentNetwork,
  selectPrivacyMode,
} from '../../../../selectors/preferencesController';

import { TokenI } from '../types';
import { strings } from '../../../../../locales/i18n';
import { TokenListItem } from './TokenListItem/TokenListItem';
import { WalletViewSelectorsIDs } from '../../../Views/Wallet/WalletView.testIds';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Routes from '../../../../constants/navigation/Routes';
import {
  Box,
  Button,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { SCROLL_TO_TOKEN_EVENT } from '../constants';
import { useMoneyTokenListCta } from '../../Money/hooks/useMoneyTokenListCta';
import { SCREEN_NAMES } from '../../Money/constants/moneyEvents';

export interface FlashListAssetKey {
  address: string;
  chainId: string | undefined;
  isStaked: boolean | undefined;
}

interface TokenListProps {
  tokenKeys: FlashListAssetKey[];
  refreshing: boolean;
  onRefresh: () => void;
  showRemoveMenu: (arg: TokenI) => void;
  showPercentageChange?: boolean;
  setShowScamWarningModal: (chainId: string | null) => void;
  maxItems?: number;
  isFullView?: boolean;
  listHeaderComponent?: React.ReactElement;
  listFooterComponent?: React.ReactElement;
  /**
   * Optional external RefreshControl. When provided, overrides the internal
   * one wired via `refreshing` + `onRefresh` so callers can compose their own
   * refresh orchestrator (e.g. Money Hub).
   */
  refreshControl?: React.ReactElement<RefreshControlProps>;
  /**
   * When true, mUSD rows render only the native balance on the secondary row
   * (no token price / 24h change). Used by the Money Hub.
   */
  hideSecondaryPriceRow?: boolean;
}

const wrapEdgeNode = (
  node: React.ReactElement | undefined,
  isFullView: boolean,
) => (isFullView && node ? <Box className="-mx-4">{node}</Box> : node);

const TokenListComponent = ({
  tokenKeys,
  refreshing,
  onRefresh,
  showRemoveMenu,
  showPercentageChange = true,
  setShowScamWarningModal,
  maxItems,
  isFullView = false,
  listHeaderComponent,
  listFooterComponent,
  refreshControl,
  hideSecondaryPriceRow = false,
}: TokenListProps) => {
  const tw = useTailwind();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const privacyMode = useSelector(selectPrivacyMode);
  const isTokenNetworkFilterEqualCurrentNetwork = useSelector(
    selectIsTokenNetworkFilterEqualCurrentNetwork,
  );

  const { tokenListItemCta } = useMoneyTokenListCta(
    isFullView
      ? SCREEN_NAMES.TOKENS_SECTION_FULL_VIEW
      : SCREEN_NAMES.WALLET_HOME,
  );

  const listRef = useRef<FlashListRef<FlashListAssetKey>>(null);

  const navigation = useNavigation<AppNavigationProp>();
  const { trackEvent, createEventBuilder } = useAnalytics();

  // Apply maxItems limit if specified
  const displayTokenKeys = useMemo(
    () => (tokenKeys || []).slice(0, maxItems || undefined),
    [tokenKeys, maxItems],
  );

  // Determine if we should show the "View all tokens" button
  const shouldShowViewAllButton = useMemo(
    () => maxItems !== undefined && tokenKeys && tokenKeys.length > maxItems,
    [maxItems, tokenKeys],
  );

  // Listen for scroll-to-token events (e.g., after claiming mUSD rewards)
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(
      SCROLL_TO_TOKEN_EVENT,
      ({ address, chainId }: { address: string; chainId: string }) => {
        // Find the index of the token in the display list
        const eventAddress = address?.toLowerCase();
        const tokenIndex = displayTokenKeys.findIndex(
          (item) =>
            item.address?.toLowerCase() === eventAddress &&
            item.chainId === chainId,
        );

        if (tokenIndex === -1) {
          return;
        }

        // For FlashList mode, use scrollToIndex
        if (isFullView) {
          if (listRef.current) {
            listRef.current
              .scrollToIndex({
                index: tokenIndex,
                animated: true,
                viewPosition: 0.5, // Center the item in the viewport
              })
              .catch(() => undefined);
          }
        } else {
          // For .map() mode, emit event with index for parent ScrollView to handle
          // Approximate token row height is ~72px
          const TOKEN_ROW_HEIGHT = 72;
          DeviceEventEmitter.emit('scrollToTokenIndex', {
            index: tokenIndex,
            offset: tokenIndex * TOKEN_ROW_HEIGHT,
          });
        }
      },
    );

    return () => {
      subscription.remove();
    };
  }, [displayTokenKeys, isFullView]);

  const handleViewAllTokens = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.VIEW_ALL_ASSETS_CLICKED)
        .addProperties({ asset_type: 'Token' })
        .build(),
    );
    navigation.navigate(Routes.WALLET.TOKENS_FULL_VIEW);
  }, [navigation, trackEvent, createEventBuilder]);

  const getTokenKey = useCallback(
    (item: FlashListAssetKey): string =>
      `${item.address}-${item.chainId}-${item.isStaked ? 'staked' : 'unstaked'}`,
    [],
  );

  const renderTokenListItem = useCallback(
    ({ item, index }: { item: FlashListAssetKey; index: number }) => (
      <TokenListItem
        assetKey={item}
        showRemoveMenu={showRemoveMenu}
        setShowScamWarningModal={setShowScamWarningModal}
        privacyMode={privacyMode}
        showPercentageChange={showPercentageChange}
        isFullView={isFullView}
        tokenListItemCta={tokenListItemCta}
        tokenPositionInList={index + 1}
        tokensInList={displayTokenKeys.length}
        hideSecondaryPriceRow={hideSecondaryPriceRow}
      />
    ),
    [
      showRemoveMenu,
      setShowScamWarningModal,
      privacyMode,
      showPercentageChange,
      isFullView,
      tokenListItemCta,
      displayTokenKeys.length,
      hideSecondaryPriceRow,
    ],
  );

  const tokenList = !isFullView ? (
    <Box
      className={'bg-default'}
      testID={WalletViewSelectorsIDs.TOKENS_CONTAINER_LIST}
      accessible={false}
    >
      {listHeaderComponent}
      {displayTokenKeys.map((item, index) => (
        <TokenListItem
          key={`${getTokenKey(item)}-${index}`}
          assetKey={item}
          showRemoveMenu={showRemoveMenu}
          setShowScamWarningModal={setShowScamWarningModal}
          privacyMode={privacyMode}
          showPercentageChange={showPercentageChange}
          isFullView={isFullView}
          tokenListItemCta={tokenListItemCta}
          tokenPositionInList={index + 1}
          tokensInList={displayTokenKeys.length}
          hideSecondaryPriceRow={hideSecondaryPriceRow}
        />
      ))}
      {shouldShowViewAllButton && (
        <Box className="pb-9 pt-3">
          <Button
            variant={ButtonVariant.Secondary}
            onPress={handleViewAllTokens}
            isFullWidth
            testID={WalletViewSelectorsIDs.VIEW_ALL_TOKENS_BUTTON}
          >
            {strings('wallet.view_all_tokens')}
          </Button>
        </Box>
      )}
      {listFooterComponent}
    </Box>
  ) : refreshControl ? (
    <Box className={'flex-1 bg-default'}>
      <FlashList
        showsVerticalScrollIndicator={false}
        ref={listRef}
        style={tw.style('flex-1')}
        alwaysBounceVertical
        testID={WalletViewSelectorsIDs.TOKENS_CONTAINER_LIST}
        data={displayTokenKeys}
        removeClippedSubviews={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={renderTokenListItem}
        keyExtractor={(item, idx) => `${getTokenKey(item)}-${idx}`}
        refreshControl={refreshControl}
        extraData={{ isTokenNetworkFilterEqualCurrentNetwork }}
        contentContainerStyle={
          isFullView
            ? tw.style('px-4', { paddingBottom: bottomInset })
            : undefined
        }
        ListHeaderComponent={wrapEdgeNode(listHeaderComponent, isFullView)}
        ListFooterComponent={wrapEdgeNode(listFooterComponent, isFullView)}
      />
    </Box>
  ) : (
    <Box className={'flex-1 bg-default'}>
      <PullToRefresh
        refreshing={refreshing}
        onRefresh={onRefresh}
        indicatorTopInset={16}
        refreshControlTopInset={0}
      >
        {({
          scrollProps,
          refreshControl: fallbackRefreshControl,
          renderScrollComponent,
        }) => (
          <FlashList
            showsVerticalScrollIndicator={false}
            ref={listRef}
            style={tw.style('flex-1')}
            alwaysBounceVertical
            testID={WalletViewSelectorsIDs.TOKENS_CONTAINER_LIST}
            data={displayTokenKeys}
            removeClippedSubviews={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            renderItem={renderTokenListItem}
            keyExtractor={(item, idx) => `${getTokenKey(item)}-${idx}`}
            {...scrollProps}
            renderScrollComponent={renderScrollComponent}
            refreshControl={fallbackRefreshControl}
            extraData={{ isTokenNetworkFilterEqualCurrentNetwork }}
            contentContainerStyle={
              isFullView
                ? tw.style('px-4', { paddingBottom: bottomInset })
                : undefined
            }
            ListHeaderComponent={wrapEdgeNode(listHeaderComponent, isFullView)}
            ListFooterComponent={wrapEdgeNode(listFooterComponent, isFullView)}
          />
        )}
      </PullToRefresh>
    </Box>
  );

  return tokenList;
};

export const TokenList = React.memo(TokenListComponent);
TokenList.displayName = 'TokenList';
