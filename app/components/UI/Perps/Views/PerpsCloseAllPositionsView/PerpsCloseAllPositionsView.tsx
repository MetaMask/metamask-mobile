import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { formatPnl } from '../../utils/formatUtils';
import { buildVenueSymbolKey } from '../../providers/venueKeys';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, View, ActivityIndicator } from 'react-native';
import {
  BottomSheet,
  BottomSheetFooter,
  BottomSheetRef,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonSize,
  ButtonsAlignment,
  KeyValueRow,
  KeyValueRowVariant,
  SectionDivider,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import {
  ImpactMoment,
  NotificationMoment,
  useHaptics,
} from '../../../../../util/haptics';
import { strings } from '../../../../../../locales/i18n';
import {
  usePerpsLivePositions,
  usePerpsCloseAllCalculations,
  usePerpsCloseAllPositions,
} from '../../hooks';
import { usePerpsLivePrices } from '../../hooks/stream';
import usePerpsToasts, {
  type PerpsToastOptions,
} from '../../hooks/usePerpsToasts';
import PerpsRebateBanner from '../../components/PerpsRebateBanner';
import PerpsExchangeSelector from '../../components/PerpsExchangeSelector';
import { PERPS_EXCHANGE_LABELS } from '../../utils/perpsExchangeGroups';
import {
  formatCloseSummaryFiat,
  getCloseSummaryPnlColor,
} from '../../components/PerpsCloseSummary/closeSummaryFormat';
import { usePerpsBatchExchange } from '../../hooks/usePerpsBatchExchange';
import { createStyles } from './PerpsCloseAllPositionsView.styles';
import { useTheme } from '../../../../../util/theme';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import {
  PERPS_CONSTANTS,
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  getBatchOperationStatus,
  type ClosePositionsResult,
  type WithBatchOperationStatus,
  type Position,
} from '@metamask/perps-controller';
import { PerpsCloseAllPositionsViewSelectorsIDs } from '../../Perps.testIds';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

interface PerpsCloseAllPositionsViewProps {
  sheetRef?: React.RefObject<BottomSheetRef | null>;
  onClose?: () => void;
  /** When provided, only these positions are shown and closed. */
  positions?: Position[];
  /** Drops "all" from the title, which would misdescribe a filtered subset. */
  isFiltered?: boolean;
  enableHaptics?: boolean;
}

const PerpsCloseAllPositionsView: React.FC<PerpsCloseAllPositionsViewProps> = ({
  sheetRef: externalSheetRef,
  onClose: onExternalClose,
  positions: propPositions,
  isFiltered = false,
  enableHaptics = false,
}) => {
  const isOffline = useNetworkTier() === 'NONE';
  const lightLoading = useMemo(() => getHardwareTier() === 'LOW', []);
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const theme = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<AppNavigationProp>();
  const internalSheetRef = useRef<BottomSheetRef>(null);
  const sheetRef = externalSheetRef || internalSheetRef;
  const { showToast, PerpsToastOptions } = usePerpsToasts();
  const { playImpact } = useHaptics();

  const liveResult = usePerpsLivePositions({
    enabled: !isOffline && !propPositions,
    throttleMs: 1000,
  });
  const positions = propPositions ?? liveResult.positions;
  const isInitialLoading = propPositions ? false : liveResult.isInitialLoading;

  const {
    exchangeGroups,
    selectedProviderId,
    setSelectedExchange,
    scopedRows: scopedPositions,
  } = usePerpsBatchExchange(positions);

  // Fetch current prices for fee calculations (throttled to avoid excessive updates)
  const symbols = useMemo(
    () =>
      scopedPositions.map((pos) =>
        buildVenueSymbolKey(pos.symbol, pos.providerId),
      ),
    [scopedPositions],
  );
  const priceData = usePerpsLivePrices({
    symbols: isOffline ? [] : symbols,
    throttleMs: 1000,
  });

  // Use hook for accurate fee and rewards calculations
  const calculations = usePerpsCloseAllCalculations({
    positions: scopedPositions,
    priceData,
    enabled: !isOffline,
  });

  // Track screen viewed event
  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    conditions: [!isInitialLoading],
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
        PERPS_EVENT_VALUE.SCREEN_TYPE.CLOSE_ALL_POSITIONS,
      [PERPS_EVENT_PROPERTY.OPEN_POSITION]: positions?.length || 0,
      [PERPS_EVENT_PROPERTY.SOURCE]:
        PERPS_EVENT_VALUE.SOURCE.CLOSE_ALL_POSITIONS_BUTTON,
    },
  });

  // Toast helper for success
  const showSuccessToast = useCallback(
    (title: string, message?: string) => {
      const toastConfig: PerpsToastOptions = {
        severity: ToastSeverity.Success,
        hapticsType: NotificationMoment.Success,
        hasNoTimeout: false,
        showCloseButton: false,
        title,
        description: message,
      };
      showToast(toastConfig);
    },
    [showToast],
  );

  // Toast helper for errors
  const showErrorToast = useCallback(
    (title: string, message?: string) => {
      const toastConfig: PerpsToastOptions = {
        severity: ToastSeverity.Danger,
        hapticsType: NotificationMoment.Error,
        hasNoTimeout: false,
        showCloseButton: false,
        title,
        description: message,
      };
      showToast(toastConfig);
    },
    [showToast],
  );

  // Handle success callback from hook
  const handleSuccess = useCallback(
    (
      result:
        | ClosePositionsResult
        | WithBatchOperationStatus<ClosePositionsResult>,
    ) => {
      const status =
        'status' in result ? result.status : getBatchOperationStatus(result);
      if (status === 'all') {
        showSuccessToast(
          strings('perps.close_all_modal.success_title'),
          strings('perps.close_all_modal.success_message', {
            count: result.successCount,
          }),
        );
        // Close sheet after success when using external ref
        if (externalSheetRef && result.successCount > 0) {
          sheetRef.current?.onCloseBottomSheet(() => {
            onExternalClose?.();
          });
        }
      } else if (status === 'partial') {
        showSuccessToast(
          strings('perps.close_all_modal.partial_success', {
            successCount: result.successCount,
            totalCount: result.successCount + result.failureCount,
          }),
        );
      }
    },
    [showSuccessToast, externalSheetRef, sheetRef, onExternalClose],
  );

  // Handle error callback from hook
  const handleError = useCallback(
    (error: Error) => {
      showErrorToast(
        strings('perps.close_all_modal.error_title'),
        error.message || 'Unknown error',
      );
    },
    [showErrorToast],
  );

  // Use close all positions hook for business logic
  const { isClosing, handleCloseAll, handleKeepPositions } =
    usePerpsCloseAllPositions(scopedPositions, {
      onSuccess: handleSuccess,
      onError: handleError,
      onUnconfirmed: () =>
        showToast(
          PerpsToastOptions.orderManagement.shared.batchSubmissionUnconfirmed,
        ),
      navigateBackOnSuccess: !externalSheetRef, // Don't navigate if using external ref
      calculations: {
        totalMargin: String(calculations.totalMargin),
        totalPnl: String(calculations.totalPnl),
        totalFees: String(calculations.totalFees),
        receiveAmount: String(calculations.receiveAmount),
      },
    });

  const quoteFailedMessage = strings('perps.close_all_modal.quote_failed');
  useEffect(() => {
    if (calculations.hasError) {
      AccessibilityInfo.announceForAccessibility(quoteFailedMessage);
    }
  }, [calculations.hasError, quoteFailedMessage]);

  const closeCount = scopedPositions.length;
  // Readiness covers the fee quote and the prices it needs, not the estimated
  // proceeds: a Lighter isolated leg without `allocatedMargin` still closes,
  // with its proceeds shown as unavailable.
  const isCalculating =
    calculations.isLoading ||
    (!calculations.hasError && !calculations.hasAllPrices);
  const cannotSubmit =
    isClosing ||
    isOffline ||
    isCalculating ||
    calculations.hasError ||
    !closeCount;

  const handleCloseAllPress = useCallback(() => {
    if (cannotSubmit) {
      return;
    }
    if (enableHaptics) {
      playImpact(ImpactMoment.PrimaryCTA).catch(() => undefined);
    }
    handleCloseAll();
  }, [enableHaptics, handleCloseAll, cannotSubmit, playImpact]);

  const handleClose = useCallback(() => {
    if (externalSheetRef) {
      sheetRef.current?.onCloseBottomSheet(() => {
        onExternalClose?.();
      });
    } else {
      navigation.goBack();
    }
  }, [navigation, externalSheetRef, sheetRef, onExternalClose]);

  // Wrapper for "Keep Positions" button that properly handles overlay dismissal
  const handleKeepButtonPress = useCallback(() => {
    if (externalSheetRef) {
      // When used as overlay, close the sheet properly to remove overlay
      handleClose();
    } else {
      // When used as standalone screen, use hook's navigation
      handleKeepPositions();
    }
  }, [externalSheetRef, handleClose, handleKeepPositions]);

  const secondaryButtonProps = useMemo(
    () => ({
      children: strings('perps.close_all_modal.keep_positions'),
      onPress: handleKeepButtonPress,
      size: ButtonSize.Lg,
      isDisabled: isClosing,
      testID: PerpsCloseAllPositionsViewSelectorsIDs.KEEP_BUTTON,
    }),
    [handleKeepButtonPress, isClosing],
  );

  const primaryButtonProps = useMemo(
    () => ({
      children: isClosing
        ? strings('perps.close_all_modal.closing')
        : strings('perps.close_all_modal.close_count', { count: closeCount }),
      onPress: handleCloseAllPress,
      size: ButtonSize.Lg,
      isDisabled: cannotSubmit,
      isLoading: isCalculating && !isClosing && !lightLoading,
      isDanger: true,
      testID: PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
    }),
    [
      closeCount,
      handleCloseAllPress,
      isClosing,
      isCalculating,
      cannotSubmit,
      lightLoading,
    ],
  );

  const title = isFiltered
    ? strings('perps.close_all_modal.title_filtered')
    : strings('perps.close_all_modal.title');
  const hasSeveralExchanges = exchangeGroups.length > 1;
  const selectedExchangeLabel = selectedProviderId
    ? PERPS_EXCHANGE_LABELS[selectedProviderId]
    : undefined;
  const description = hasSeveralExchanges
    ? strings('perps.close_all_modal.description_all_exchanges')
    : selectedExchangeLabel
      ? strings('perps.close_all_modal.description_exchange', {
          count: closeCount,
          exchange: selectedExchangeLabel,
        })
      : strings('perps.close_all_modal.description', { count: closeCount });

  const exchangeOptions = exchangeGroups.map((group) => ({
    providerId: group.providerId,
    count: group.items.length,
  }));

  const goBack = externalSheetRef ? undefined : navigation.goBack;
  const onClose = externalSheetRef ? onExternalClose : undefined;

  // Show loading state while fetching positions
  if (isInitialLoading && !isOffline) {
    return (
      <BottomSheet
        ref={sheetRef}
        goBack={goBack}
        onClose={onClose}
        testID={PerpsCloseAllPositionsViewSelectorsIDs.SHEET}
      >
        <BottomSheetHeaderGlass
          isGlass={isGlassHeader}
          onClose={handleClose}
          testID={PerpsCloseAllPositionsViewSelectorsIDs.TITLE}
        >
          {title}
        </BottomSheetHeaderGlass>
        <Box paddingHorizontal={4}>
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color={theme.colors.primary.default}
            />
          </View>
        </Box>
      </BottomSheet>
    );
  }

  // Show empty state if no positions
  if (isOffline || !scopedPositions.length) {
    return (
      <BottomSheet
        ref={sheetRef}
        goBack={goBack}
        onClose={onClose}
        testID={PerpsCloseAllPositionsViewSelectorsIDs.SHEET}
      >
        <BottomSheetHeaderGlass
          isGlass={isGlassHeader}
          onClose={handleClose}
          testID={PerpsCloseAllPositionsViewSelectorsIDs.TITLE}
        >
          {title}
        </BottomSheetHeaderGlass>
        <Box paddingHorizontal={4}>
          <View style={styles.emptyContainer}>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              testID={PerpsCloseAllPositionsViewSelectorsIDs.EMPTY_STATE}
            >
              {isOffline
                ? strings('perps.close_all_modal.offline')
                : selectedExchangeLabel && positions.length
                  ? strings('perps.close_all_modal.exchange_empty', {
                      exchange: selectedExchangeLabel,
                    })
                  : strings('perps.position.no_positions')}
            </Text>
          </View>
        </Box>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={goBack}
      onClose={onClose}
      testID={PerpsCloseAllPositionsViewSelectorsIDs.SHEET}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        testID={PerpsCloseAllPositionsViewSelectorsIDs.TITLE}
      >
        {title}
      </BottomSheetHeaderGlass>

      <Box className="py-2">
        <Box paddingHorizontal={4}>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            style={styles.description}
            testID={PerpsCloseAllPositionsViewSelectorsIDs.DESCRIPTION}
          >
            {description}
          </Text>
        </Box>

        {hasSeveralExchanges && selectedProviderId ? (
          <Box paddingHorizontal={4} className="mt-4">
            <PerpsExchangeSelector
              options={exchangeOptions}
              value={selectedProviderId}
              onChange={setSelectedExchange}
              testID={PerpsCloseAllPositionsViewSelectorsIDs.EXCHANGE_SELECTOR}
            />
          </Box>
        ) : null}

        {isClosing ? (
          <Box paddingHorizontal={4}>
            <View
              style={styles.loadingContainer}
              testID={PerpsCloseAllPositionsViewSelectorsIDs.CLOSING_STATE}
            >
              <ActivityIndicator
                size="large"
                color={theme.colors.primary.default}
              />
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
                style={styles.loadingText}
              >
                {strings('perps.close_all_modal.closing')}
              </Text>
            </View>
          </Box>
        ) : isCalculating && lightLoading ? (
          <Text className="px-4">
            {strings('perps.close_all_modal.loading_quote')}
          </Text>
        ) : isCalculating ? (
          <Box
            paddingHorizontal={4}
            className="mt-4 gap-2"
            testID={PerpsCloseAllPositionsViewSelectorsIDs.LOADING_SKELETON}
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              justifyContent={BoxJustifyContent.Between}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('perps.close_all_modal.margin')}
              </Text>
              <Skeleton height={16} width={72} />
            </Box>
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              justifyContent={BoxJustifyContent.End}
            >
              <Skeleton height={14} width={132} />
            </Box>
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              justifyContent={BoxJustifyContent.Between}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('perps.close_all_modal.fees')}
              </Text>
              <Skeleton height={16} width={56} />
            </Box>
            <SectionDivider />
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              justifyContent={BoxJustifyContent.Between}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('perps.close_all_modal.you_will_receive')}
              </Text>
              <Skeleton height={16} width={88} />
            </Box>
          </Box>
        ) : (
          <>
            {calculations.hasError && (
              <Text className="px-4" accessibilityRole="alert">
                {quoteFailedMessage}
              </Text>
            )}
            <Box paddingHorizontal={4} className="mt-4 gap-2">
              <KeyValueRow
                variant={KeyValueRowVariant.Summary}
                keyLabel={strings('perps.close_all_modal.margin')}
                value={formatCloseSummaryFiat(calculations.totalMargin)}
                valueTextProps={{
                  testID: PerpsCloseAllPositionsViewSelectorsIDs.MARGIN_VALUE,
                }}
              />
              <Box
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
                justifyContent={BoxJustifyContent.End}
                gap={1}
                testID={PerpsCloseAllPositionsViewSelectorsIDs.PNL_ROW}
              >
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {strings(
                    // Cross margin never holds the P&L, so it is not "included".
                    calculations.summaryMarginMode === 'cross'
                      ? 'perps.close_position.pnl'
                      : 'perps.close_all_modal.includes_pnl_label',
                  )}
                </Text>
                <Text
                  variant={TextVariant.BodySm}
                  color={getCloseSummaryPnlColor(calculations.totalPnl)}
                  testID={PerpsCloseAllPositionsViewSelectorsIDs.PNL_VALUE}
                >
                  {calculations.totalPnl === undefined
                    ? PERPS_CONSTANTS.FallbackDataDisplay
                    : formatPnl(calculations.totalPnl)}
                </Text>
              </Box>
              <KeyValueRow
                variant={KeyValueRowVariant.Summary}
                keyLabel={strings('perps.close_all_modal.fees')}
                value={formatCloseSummaryFiat(calculations.totalFees)}
                valueTextProps={{
                  testID: PerpsCloseAllPositionsViewSelectorsIDs.FEES_VALUE,
                }}
              />
              <SectionDivider />
              <KeyValueRow
                variant={KeyValueRowVariant.Summary}
                keyLabel={strings('perps.close_all_modal.you_will_receive')}
                value={formatCloseSummaryFiat(calculations.receiveAmount)}
                valueTextProps={{
                  testID: PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE,
                }}
              />
            </Box>
            <PerpsRebateBanner containerClassName="px-4 mb-3" />
          </>
        )}
      </Box>

      <BottomSheetFooter
        buttonsAlignment={ButtonsAlignment.Horizontal}
        secondaryButtonProps={secondaryButtonProps}
        primaryButtonProps={primaryButtonProps}
      />
    </BottomSheet>
  );
};

export default PerpsCloseAllPositionsView;
