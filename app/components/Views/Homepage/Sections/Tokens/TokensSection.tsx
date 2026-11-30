import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import {
  SectionDivider,
  Box,
  SectionHeader,
} from '@metamask/design-system-react-native';
import ErrorState from '../../components/ErrorState';
import Routes from '../../../../../constants/navigation/Routes';
import SectionRow from '../../components/SectionRow';
import { useIsZeroBalanceAccount } from './hooks';
import {
  makeSelectSortedAssetsBySelectedAccountGroupForChainIdsByBalance,
  selectAssetsBySelectedAccountGroup,
} from '../../../../../selectors/assets/assets-list';
import { useNetworkEnablement } from '../../../../hooks/useNetworkEnablement/useNetworkEnablement';
import { TokenListItem } from '../../../../UI/Tokens/TokenList/TokenListItem/TokenListItem';
import RemoveTokenBottomSheet from '../../../../UI/Tokens/TokenList/RemoveTokenBottomSheet';
import { ScamWarningModal } from '../../../../UI/Tokens/TokenList/ScamWarningModal/ScamWarningModal';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import {
  SectionRefreshHandle,
  type HomepageDeviceCapability,
} from '../../types';
import { strings } from '../../../../../../locales/i18n';
import { PopularTokensList } from './components';
import { selectSelectedInternalAccountId } from '../../../../../selectors/accountsController';
import TokenListSkeleton from '../../../../UI/Tokens/TokenList/TokenListSkeleton/TokenListSkeleton';
import { useRemoveToken } from '../../../../UI/Tokens/hooks/useRemoveToken';
import { useRefreshTokens } from '../../../../UI/Tokens/hooks/useRefreshTokens';
import useHomeViewedEvent, {
  HomeSectionNames,
} from '../../hooks/useHomeViewedEvent';
import { useSectionPerformance } from '../../hooks/useSectionPerformance';
import { useHomepageReady } from '../../hooks/useHomepageReady';
import type { HomepageReadyContentState } from '../../../../../core/Performance/HomepageReady';
import { isMusdToken } from '../../../../UI/Earn/constants/musd';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { WalletViewSelectorsIDs } from '../../../Wallet/WalletView.testIds';
import { selectMoneyHubEnabledFlag } from '../../../../UI/Money/selectors/featureFlags';
import { useMoneyTokenListCta } from '../../../../UI/Money/hooks/useMoneyTokenListCta';
import { SCREEN_NAMES } from '../../../../UI/Money/constants/moneyEvents';
import {
  ASSETS_LOADING_TIMEOUT_MS,
  useAssetsHaveLoaded,
} from '../../../../UI/Assets/hooks/useAssetsHaveLoaded';
import { shouldShowAssetsLoadingSkeleton } from '../../../../UI/Assets/utils/shouldShowAssetsLoadingSkeleton';

interface TokensSectionProps {
  sectionIndex: number;
  totalSectionsLoaded: number;
  deviceCapability?: HomepageDeviceCapability;
  onContentReadyChange?: (contentReady: boolean) => void;
}

const MAX_TOKENS_DISPLAYED = 5;

/**
 * Gets the homepage-ready state from the token section's terminal states.
 */
const getHomepageReadyContentState = (
  showTokensError: boolean,
  isZeroBalanceAccount: boolean,
): HomepageReadyContentState => {
  if (showTokensError) {
    return 'error';
  }

  if (isZeroBalanceAccount) {
    return 'empty';
  }

  return 'filled';
};

/**
 * TokensSection - Displays user's token balances on the homepage
 * For zero balance accounts, shows popular tokens with buy buttons
 * For accounts with balance, shows the user's token holdings
 */
const TokensSection = forwardRef<SectionRefreshHandle, TokensSectionProps>(
  (
    {
      sectionIndex,
      totalSectionsLoaded,
      deviceCapability,
      onContentReadyChange,
    },
    ref,
  ) => {
    const sectionViewRef = useRef<View>(null);
    const navigation = useNavigation<AppNavigationProp>();
    // Don't block the initial homepage skeleton on slow background Snap/RPC
    // fetches, and cap unsettled loads so hung fetches cannot pin empty wallets
    // on TokenListSkeleton or stall Homepage Ready.
    const assetsHaveLoaded = useAssetsHaveLoaded({
      waitForBackground: false,
      timeoutMs: ASSETS_LOADING_TIMEOUT_MS,
    });
    const hasZeroBalance = useIsZeroBalanceAccount();
    const isZeroBalanceAccount = assetsHaveLoaded && hasZeroBalance;
    const { popularNetworks } = useNetworkEnablement();
    const popularChainIdsKey = (popularNetworks ?? []).join(',');
    const popularChainIds = useMemo(
      () => (popularChainIdsKey ? popularChainIdsKey.split(',') : []),
      [popularChainIdsKey],
    );
    const selectSortedTokenKeys = useMemo(
      () =>
        makeSelectSortedAssetsBySelectedAccountGroupForChainIdsByBalance(
          popularChainIds,
        ),
      [popularChainIds],
    );
    const sortedTokenKeys = useSelector(selectSortedTokenKeys);
    const assetsByChain = useSelector(selectAssetsBySelectedAccountGroup);
    const privacyMode = useSelector(selectPrivacyMode);
    const { tokenListItemCta } = useMoneyTokenListCta(SCREEN_NAMES.WALLET_HOME);
    const popularTokensListRef = useRef<SectionRefreshHandle>(null);
    const [hasTokensError, setHasTokensError] = useState(false);

    const {
      removeTokenState,
      showRemoveMenu,
      removeToken,
      handleClose: handleCloseRemoveTokenBottomSheet,
      showScamWarningModal,
      setShowScamWarningModal,
    } = useRemoveToken();

    const selectedAccountId = useSelector(selectSelectedInternalAccountId);

    const { refresh: refreshTokensForGroup } = useRefreshTokens();

    const prevAccountIdRef = useRef(selectedAccountId);
    // Reset section error when account changes (not on initial mount) so the new account gets a fresh state
    useEffect(() => {
      if (prevAccountIdRef.current !== selectedAccountId) {
        prevAccountIdRef.current = selectedAccountId;
        setHasTokensError(false);
      }
    }, [selectedAccountId]);

    const shouldExcludeMusd = useSelector(selectMoneyHubEnabledFlag);

    const title = strings('homepage.sections.tokens');
    // Exclude mUSD while it is surfaced in the Money hub; otherwise include all tokens.
    const displayTokenKeys = useMemo(
      () =>
        sortedTokenKeys
          .filter((key) =>
            shouldExcludeMusd ? !isMusdToken(key.address) : true,
          )
          .slice(0, MAX_TOKENS_DISPLAYED),
      [sortedTokenKeys, shouldExcludeMusd],
    );

    const showTokensError = hasTokensError;
    // Soft-gate like extension: keep skeletons for unsettled loads only when
    // the list is empty or still just zero native / mUSD placeholders. Real
    // balances render during background Snap/RPC work.
    const isTokenListLoading =
      !showTokensError &&
      shouldShowAssetsLoadingSkeleton({
        assetsHaveLoaded,
        assetsByChain,
        allowedChainIds: popularChainIds,
      });

    const refresh = useCallback(async () => {
      if (isZeroBalanceAccount) {
        await popularTokensListRef.current?.refresh();
      } else {
        try {
          await refreshTokensForGroup();
        } catch {
          setHasTokensError(true);
        }
      }
    }, [isZeroBalanceAccount, refreshTokensForGroup]);

    useImperativeHandle(ref, () => ({ refresh }), [refresh]);

    const itemCount = isZeroBalanceAccount ? 0 : displayTokenKeys.length;
    const sectionIsEmpty = isZeroBalanceAccount || showTokensError;
    const contentReady =
      showTokensError || isZeroBalanceAccount || !isTokenListLoading;
    const contentState = getHomepageReadyContentState(
      showTokensError,
      isZeroBalanceAccount,
    );

    useEffect(() => {
      if (contentReady) {
        onContentReadyChange?.(true);
      }
    }, [contentReady, onContentReadyChange]);

    const { onLayout } = useHomeViewedEvent({
      sectionRef: sectionViewRef,
      isLoading: false,
      sectionName: HomeSectionNames.TOKENS,
      sectionIndex,
      totalSectionsLoaded,
      isEmpty: sectionIsEmpty,
      itemCount,
    });

    let cacheState: 'cold' | 'unknown' | 'warm' = 'warm';
    if (isTokenListLoading) {
      cacheState = 'cold';
    } else if (isZeroBalanceAccount || showTokensError) {
      cacheState = 'unknown';
    }

    useSectionPerformance({
      sectionId: HomeSectionNames.TOKENS,
      contentReady,
      isEmpty: isZeroBalanceAccount || showTokensError,
      contentStateForTrace: showTokensError ? 'error' : undefined,
      demandStarted: true,
      cacheState,
      isLoading: isTokenListLoading,
    });
    useHomepageReady({
      contentReady,
      contentState,
      ...deviceCapability,
    });

    const handleViewAllTokens = useCallback(() => {
      navigation.navigate(Routes.WALLET.TOKENS_FULL_VIEW);
    }, [navigation]);

    const handleTokensRetry = useCallback(async () => {
      setHasTokensError(false);
      await refresh();
    }, [refresh]);

    return (
      <View ref={sectionViewRef} onLayout={onLayout}>
        <SectionDivider />
        <SectionHeader
          title={title}
          isInteractive
          onPress={handleViewAllTokens}
          testID={WalletViewSelectorsIDs.HOMEPAGE_SECTION_TITLE('tokens')}
        />
        <Box gap={3}>
          {showTokensError ? (
            <ErrorState
              title={strings('homepage.error.unable_to_load', {
                section: title.toLowerCase(),
              })}
              onRetry={handleTokensRetry}
            />
          ) : isZeroBalanceAccount ? (
            <SectionRow>
              <PopularTokensList
                ref={popularTokensListRef}
                onError={setHasTokensError}
              />
            </SectionRow>
          ) : (
            <SectionRow>
              {isTokenListLoading ? (
                <TokenListSkeleton count={MAX_TOKENS_DISPLAYED} />
              ) : (
                displayTokenKeys.map((tokenKey, index) => (
                  <TokenListItem
                    key={`${tokenKey.chainId}-${tokenKey.address}-${tokenKey.isStaked ? 'staked' : 'unstaked'}-${index}`}
                    assetKey={tokenKey}
                    showRemoveMenu={showRemoveMenu}
                    setShowScamWarningModal={setShowScamWarningModal}
                    privacyMode={privacyMode}
                    showPercentageChange
                    tokenListItemCta={tokenListItemCta}
                    tokenPositionInList={index + 1}
                    tokensInList={displayTokenKeys.length}
                  />
                ))
              )}
            </SectionRow>
          )}
        </Box>
        <ScamWarningModal
          showScamWarningModal={showScamWarningModal}
          setShowScamWarningModal={setShowScamWarningModal}
        />
        <RemoveTokenBottomSheet
          isVisible={removeTokenState.isVisible}
          onClose={handleCloseRemoveTokenBottomSheet}
          onRemove={removeToken}
        />
      </View>
    );
  },
);

export default TokensSection;
