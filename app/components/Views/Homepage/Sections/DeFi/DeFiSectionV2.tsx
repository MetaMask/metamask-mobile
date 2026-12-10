import React, {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  SectionDivider,
  SectionHeader,
} from '@metamask/design-system-react-native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import SectionRow from '../../components/SectionRow';
import ErrorState from '../../components/ErrorState';
import { SectionRefreshHandle } from '../../types';
import { useDeFiPositionsV2 } from './hooks';
import { useDeFiPositionsV2Lifecycle } from '../../context/DeFiPositionsV2Context';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import { selectEnabledNetworksByNamespace } from '../../../../../selectors/networkEnablementController';
import DeFiPositionsListItemV2 from '../../../../UI/Assets/DeFiPositions/components/DeFiPositionsListItemV2';
import { filterDeFiPositionsByEnabledNetworks } from '../../../../UI/Assets/DeFiPositions/utils/filter-defi-positions-by-enabled-networks';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import useHomeViewedEvent, {
  HomeSectionNames,
} from '../../hooks/useHomeViewedEvent';
import useSectionViewportVisible from '../../hooks/useSectionViewportVisible';
import { useSectionPerformance } from '../../hooks/useSectionPerformance';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { WalletViewSelectorsIDs } from '../../../Wallet/WalletView.testIds';
import {
  DeFiPositionsSkeleton,
  DeFiSectionProps,
  MAX_POSITIONS_DISPLAYED,
} from './DeFiSection.shared';

/**
 * DeFiSectionV2 - DeFi positions homepage section backed by the on-demand V2
 * controller.
 *
 * Always mounted while enabled (measurable placeholder while idle); fetches
 * only when scrolled into the viewport; collapses after a confirmed empty
 * fetch. Rendered by {@link DeFiSection} when the V2 flag is enabled.
 */
const DeFiSectionV2 = forwardRef<SectionRefreshHandle, DeFiSectionProps>(
  ({ sectionIndex, totalSectionsLoaded }, ref) => {
    const sectionViewRef = useRef<View>(null);
    const navigation = useNavigation<AppNavigationProp>();
    const privacyMode = useSelector(selectPrivacyMode);
    const enabledNetworksByNamespace = useSelector(
      selectEnabledNetworksByNamespace,
    );
    const title = strings('homepage.sections.defi');

    const { isVisible, onLayout: visibilityOnLayout } =
      useSectionViewportVisible(sectionViewRef, { isLoading: false });

    // Prefer the homepage-wide lifecycle so the balance aggregate and this
    // section share one request and one set of states. Standalone renders
    // (no provider) keep the viewport-gated request.
    const sharedLifecycle = useDeFiPositionsV2Lifecycle();
    const fallbackLifecycle = useDeFiPositionsV2({
      enabled: sharedLifecycle === null,
      isVisible,
    });
    const { positions, isLoading, isError, hasFetched, refresh } =
      sharedLifecycle ?? fallbackLifecycle;
    const isOffline = sharedLifecycle?.isOffline ?? false;

    const displayedPositions = useMemo(() => {
      const filtered = filterDeFiPositionsByEnabledNetworks(
        positions,
        enabledNetworksByNamespace,
      );

      return [...filtered]
        .sort((a, b) => b.marketValue - a.marketValue)
        .slice(0, MAX_POSITIONS_DISPLAYED);
    }, [positions, enabledNetworksByNamespace]);

    const handleViewAllDeFi = useCallback(() => {
      navigation.navigate(Routes.WALLET.DEFI_FULL_VIEW);
    }, [navigation]);

    useImperativeHandle(ref, () => ({ refresh }), [refresh]);

    const isEmpty =
      hasFetched && !isLoading && !isError && displayedPositions.length === 0;

    // Offline nothing will be fetched; hide the section instead of leaving a
    // skeleton that can never resolve. Cached positions still render.
    const isOfflineWithoutData =
      isOffline &&
      !hasFetched &&
      !isError &&
      !isLoading &&
      positions.length === 0;

    // Stays mounted while enabled until a completed fetch confirms empty.
    const sectionMountsVisibleRoot = !isEmpty;

    const { onLayout: homeViewedOnLayout } = useHomeViewedEvent({
      sectionRef: sectionMountsVisibleRoot ? sectionViewRef : null,
      isLoading,
      sectionName: HomeSectionNames.DEFI,
      sectionIndex,
      totalSectionsLoaded,
      isEmpty: isEmpty || isError,
      itemCount: isEmpty ? 0 : displayedPositions.length,
      fireImmediateWhenNoView: false,
    });

    const handleLayout = useCallback(() => {
      homeViewedOnLayout();
      visibilityOnLayout();
    }, [homeViewedOnLayout, visibilityOnLayout]);

    let cacheState: 'cold' | 'unknown' | 'warm' = 'unknown';
    if (isLoading) {
      cacheState = 'cold';
    } else if (displayedPositions.length > 0) {
      cacheState = 'warm';
    }

    useSectionPerformance({
      sectionId: HomeSectionNames.DEFI,
      // The idle placeholder is mounted before the viewport-gated request.
      // Only a settled fetch represents resolved DeFi content.
      contentReady: hasFetched && !isLoading,
      // Cached positions can render without a loading transition. Count them
      // only when the section enters the viewport so offscreen cache dwell is
      // not reported as user-demanded time.
      demandStarted:
        hasFetched ||
        isLoading ||
        isError ||
        (isVisible && displayedPositions.length > 0),
      cacheState,
      isEmpty: isEmpty && !isError,
      contentStateForTrace: isError ? 'error' : undefined,
      isLoading,
      enabled: true,
    });

    // Collapse only after a completed empty fetch (or when offline with
    // nothing cached, where no fetch can run).
    if (!isLoading && (isEmpty || isOfflineWithoutData)) {
      return null;
    }

    if (!isLoading && isError) {
      return (
        <View ref={sectionViewRef} onLayout={handleLayout}>
          <SectionDivider />
          <SectionHeader
            title={title}
            isInteractive
            onPress={handleViewAllDeFi}
            testID={WalletViewSelectorsIDs.HOMEPAGE_SECTION_TITLE('defi')}
          />
          <ErrorState
            title={strings('homepage.error.unable_to_load', {
              section: title,
            })}
            onRetry={refresh}
          />
        </View>
      );
    }

    // V2 fetches only when scrolled into view, so before the first fetch we are
    // idle (not loading). Keep a measurable skeleton so layout/viewport
    // detection still works; collapse to null only after a confirmed empty fetch.
    const showIdlePlaceholder = !hasFetched && !isLoading && !isError;

    return (
      <View ref={sectionViewRef} onLayout={handleLayout}>
        <SectionDivider />
        <SectionHeader
          title={title}
          isInteractive
          onPress={handleViewAllDeFi}
          testID={WalletViewSelectorsIDs.HOMEPAGE_SECTION_TITLE('defi')}
        />
        <SectionRow>
          {isLoading || showIdlePlaceholder ? (
            <DeFiPositionsSkeleton />
          ) : (
            displayedPositions.map((position) => (
              <DeFiPositionsListItemV2
                key={`${position.chainId}-${position.protocolId}`}
                position={position}
                privacyMode={privacyMode}
              />
            ))
          )}
        </SectionRow>
      </View>
    );
  },
);

export default DeFiSectionV2;
