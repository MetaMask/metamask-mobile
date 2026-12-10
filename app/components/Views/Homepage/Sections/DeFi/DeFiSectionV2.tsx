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
import type { HomepageDeFiPositionsV2Lifecycle } from '../../context/DeFiPositionsV2Context';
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

interface DeFiSectionV2Props extends DeFiSectionProps {
  lifecycle: HomepageDeFiPositionsV2Lifecycle;
}

/**
 * DeFiSectionV2 - DeFi positions homepage section backed by the on-demand V2
 * controller.
 *
 * Uses the shared Home fetch and can render cached positions offline.
 */
const DeFiSectionV2 = forwardRef<SectionRefreshHandle, DeFiSectionV2Props>(
  ({ sectionIndex, totalSectionsLoaded, lifecycle }, ref) => {
    const sectionViewRef = useRef<View>(null);
    const navigation = useNavigation<AppNavigationProp>();
    const privacyMode = useSelector(selectPrivacyMode);
    const enabledNetworksByNamespace = useSelector(
      selectEnabledNetworksByNamespace,
    );
    const title = strings('homepage.sections.defi');

    const { isVisible, onLayout: visibilityOnLayout } =
      useSectionViewportVisible(sectionViewRef, { isLoading: false });

    const {
      positions,
      isLoading,
      isError,
      hasFetched,
      hasVerifiedPositions,
      refresh,
      isOffline,
    } = lifecycle;

    const displayedPositions = useMemo(() => {
      const filtered = filterDeFiPositionsByEnabledNetworks(
        positions,
        enabledNetworksByNamespace,
      );

      return (
        hasVerifiedPositions
          ? filtered.sort((a, b) => b.marketValue - a.marketValue)
          : filtered
      ).slice(0, MAX_POSITIONS_DISPLAYED);
    }, [positions, enabledNetworksByNamespace, hasVerifiedPositions]);

    const handleViewAllDeFi = useCallback(() => {
      navigation.navigate(Routes.WALLET.DEFI_FULL_VIEW);
    }, [navigation]);

    useImperativeHandle(ref, () => ({ refresh }), [refresh]);

    const isEmpty =
      displayedPositions.length === 0 && (isOffline || hasVerifiedPositions);
    const showSkeleton = !isOffline && !hasVerifiedPositions && !isError;
    const showError = !isOffline && isError && !hasVerifiedPositions;

    const { onLayout: homeViewedOnLayout } = useHomeViewedEvent({
      sectionRef: isEmpty ? null : sectionViewRef,
      isLoading,
      sectionName: HomeSectionNames.DEFI,
      sectionIndex,
      totalSectionsLoaded,
      isEmpty: isEmpty || showError,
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
      contentReady: isOffline
        ? displayedPositions.length > 0
        : hasFetched && !isLoading,
      // Cached positions can render without a loading transition. Count them
      // only when the section enters the viewport so offscreen cache dwell is
      // not reported as user-demanded time.
      demandStarted:
        hasFetched ||
        isLoading ||
        showError ||
        (isVisible && displayedPositions.length > 0),
      cacheState,
      isEmpty,
      contentStateForTrace: showError ? 'error' : undefined,
      isLoading,
      enabled: true,
    });

    if (isEmpty) {
      return null;
    }

    if (showError) {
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
          {showSkeleton ? (
            <DeFiPositionsSkeleton />
          ) : (
            displayedPositions.map((position) => (
              <DeFiPositionsListItemV2
                key={`${position.chainId}-${position.protocolId}`}
                position={position}
                privacyMode={privacyMode}
                showValue={hasVerifiedPositions}
              />
            ))
          )}
        </SectionRow>
      </View>
    );
  },
);

export default DeFiSectionV2;
