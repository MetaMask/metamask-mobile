import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { useSelector } from 'react-redux';
import {
  BottomSheet,
  BottomSheetFooter,
  BottomSheetRef,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonsAlignment,
  FontFamily,
  FontWeight,
  IconName,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
  TitleHub,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import { PROVIDER_CONFIG } from '../../constants/perpsConfig';
import { isPerpsVenueId } from '../../constants/venueIds';
import { usePerpsProvider } from '../../hooks/usePerpsProvider';
import {
  usePerpsLiveAccount,
  usePerpsVenueBalances,
  type PerpsVenueBalance,
} from '../../hooks/stream';
import { selectPerpsCrossMarginEnabledFlag } from '../../selectors/featureFlags';
import { selectPerpsDefaultProvider } from '../../selectors/perpsController';
import { usePerpsHomeActions } from '../../hooks/usePerpsHomeActions';
import { usePerpsCrossMarginSummary } from '../../hooks/usePerpsCrossMarginSummary';
import {
  formatPercentage,
  formatPerpsBalance,
  formatPnl,
} from '../../utils/formatUtils';
import PerpsBottomSheetTooltip from '../PerpsBottomSheetTooltip';
import { PerpsInlineInfoScreen } from '../PerpsInlineInfoScreen/PerpsInlineInfoScreen';
import { PerpsBalanceBottomSheetSelectorsIDs } from '../../Perps.testIds';
import { PerpsBalanceBottomSheetProps } from './PerpsBalanceBottomSheet.types';
import ModalSafeAreaProvider from '../../../../../component-library/components-temp/ModalSafeAreaProvider';
import PerpsCrossMarginSummary, {
  type PerpsCrossMarginSummaryTooltipKey,
} from './PerpsCrossMarginSummary';
import PerpsVenueBalanceCard, {
  formatVenuePercentage,
  isFundedPerpsVenue,
  VENUE_NO_VALUE,
} from './PerpsVenueBalanceCard';

/**
 * Perps account balance bottom sheet.
 *
 * With one exchange, or the Lighter flag off, it shows total balance,
 * available balance, unrealized P&L and the cross margin metrics, with
 * Withdraw / Add funds. With two exchanges reporting it is the per-exchange
 * breakdown: a total, and a card per exchange with its own figures. Opened
 * from the wallet icon in the Pro market header and from the Perps home
 * balance.
 */
const PerpsBalanceBottomSheet: React.FC<PerpsBalanceBottomSheetProps> = ({
  isVisible,
  onClose,
  buttonLocation,
  providerId,
  testID = PerpsBalanceBottomSheetSelectorsIDs.CONTAINER,
}) => {
  const bottomSheetRef = useRef<BottomSheetRef>(null);
  const privacyMode = useSelector(selectPrivacyMode);
  const { account: perpsAccount, aggregate } = usePerpsLiveAccount({
    throttleMs: 1000,
  });
  const { isMultiProviderEnabled } = usePerpsProvider();
  const { venues } = usePerpsVenueBalances({ throttleMs: 1000 });
  const isCrossMarginEnabled = useSelector(selectPerpsCrossMarginEnabledFlag);
  const defaultProvider =
    useSelector(selectPerpsDefaultProvider) ?? PROVIDER_CONFIG.DefaultProvider;
  const orderedVenues = useMemo(
    () =>
      venues
        .filter((venue): venue is PerpsVenueBalance =>
          isPerpsVenueId(venue.providerId),
        )
        .sort((a, b) => {
          if (a.providerId === defaultProvider) return -1;
          if (b.providerId === defaultProvider) return 1;
          return a.providerId.localeCompare(b.providerId);
        }),
    [defaultProvider, venues],
  );
  // With two or more venues reporting, the sheet is the per-exchange breakdown:
  // each exchange card carries its own figures, and the cross
  // margin metrics are shown per exchange, never summed. One venue, or Lighter
  // off, keeps the full single-pool sheet below, where the cross margin
  // summary follows `providerId` (else the order venue).
  const showVenueBreakdown = isMultiProviderEnabled && orderedVenues.length > 1;
  // The header total is a sum of the venues that reported. When a venue is
  // unavailable or pending, that sum is partial, so it is not shown as the
  // full total. Before the stream connects there is no aggregate metadata, so
  // the venue statuses decide as well.
  const isPartialTotal =
    showVenueBreakdown &&
    (aggregate?.status === 'partial' ||
      orderedVenues.some((venue) => venue.status !== 'available'));
  // Nothing funded and every venue has reported: offer the top-up.
  const showAddFundsFooter =
    showVenueBreakdown &&
    orderedVenues.every((venue) => venue.status === 'available') &&
    !orderedVenues.some(isFundedPerpsVenue);
  const {
    hasCrossExposure,
    accountRatio,
    maintenanceMargin,
    accountLeverage,
    crossMarginUsage,
    tone,
  } = usePerpsCrossMarginSummary({
    enabled: isVisible && !showVenueBreakdown,
    providerId,
  });
  const [activeTooltip, setActiveTooltip] =
    useState<PerpsCrossMarginSummaryTooltipKey | null>(null);
  const closeTooltip = useCallback(() => setActiveTooltip(null), []);
  const handleInfoPress = useCallback(
    (key: PerpsCrossMarginSummaryTooltipKey) => {
      setActiveTooltip(key);
    },
    [],
  );

  const {
    handleAddFunds,
    handleWithdraw,
    isEligible,
    isEligibilityModalVisible,
    closeEligibilityModal,
  } = usePerpsHomeActions({ buttonLocation });

  const totalBalance = perpsAccount?.totalBalance || '0';
  const spendableBalance = perpsAccount?.spendableBalance || '0';
  const unrealizedPnl = parseFloat(perpsAccount?.unrealizedPnl || '0');
  const roe = parseFloat(perpsAccount?.returnOnEquity || '0');

  const pnlColor = privacyMode
    ? TextColor.TextDefault
    : unrealizedPnl > 0
      ? TextColor.SuccessDefault
      : unrealizedPnl < 0
        ? TextColor.ErrorDefault
        : TextColor.TextDefault;

  const handleClose = useCallback(() => {
    bottomSheetRef.current?.onCloseBottomSheet();
  }, []);

  // Every dismissal (close button, swipe, backdrop, hardware back, and the
  // Withdraw / Add funds actions) ends here. Pro market keeps this component
  // mounted, so clear the explanation or the next open would show it instead
  // of the account summary.
  const handleSheetClose = useCallback(() => {
    setActiveTooltip(null);
    onClose();
  }, [onClose]);

  // Withdraw always navigates away (to the withdraw screen or into a
  // confirmation flow), so close the sheet first instead of leaving it
  // mounted underneath the next screen.
  const handleWithdrawPress = useCallback(() => {
    bottomSheetRef.current?.onCloseBottomSheet(() => {
      void handleWithdraw();
    });
  }, [handleWithdraw]);

  const handleAddFundsPress = useCallback(() => {
    if (!isEligible) {
      // Geo-blocked users never navigate — handleAddFunds only shows the
      // eligibility tooltip below, in place. That tooltip's visibility is
      // gated behind `isVisible` (see the early return below), so closing
      // the sheet first would set `isVisible` to false before the tooltip
      // ever gets a chance to render.
      void handleAddFunds();
      return;
    }

    bottomSheetRef.current?.onCloseBottomSheet(() => {
      void handleAddFunds();
    });
  }, [isEligible, handleAddFunds]);

  if (!isVisible) return null;

  return (
    <>
      <BottomSheet
        ref={bottomSheetRef}
        onClose={handleSheetClose}
        testID={testID}
      >
        {activeTooltip ? (
          <PerpsInlineInfoScreen
            contentKey={activeTooltip}
            onBack={closeTooltip}
            buttonLocation={buttonLocation}
          />
        ) : (
          <>
            {showVenueBreakdown ? (
              <Box className="w-full gap-4 px-4 pb-4 pt-2">
                <Box alignItems={BoxAlignItems.Center}>
                  <Text variant={TextVariant.HeadingSm}>
                    {strings('perps.balance_bottom_sheet.title')}
                  </Text>
                </Box>
                <Box>
                  <SensitiveText
                    variant={TextVariant.AmountDisplayLg}
                    fontFamily={FontFamily.Hero}
                    color={TextColor.TextDefault}
                    isHidden={privacyMode}
                    length={SensitiveTextLength.Medium}
                    testID={PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE}
                  >
                    {isPartialTotal
                      ? VENUE_NO_VALUE
                      : formatPerpsBalance(totalBalance)}
                  </SensitiveText>
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    gap={2}
                  >
                    <SensitiveText
                      variant={TextVariant.BodySm}
                      fontWeight={FontWeight.Medium}
                      color={isPartialTotal ? TextColor.TextDefault : pnlColor}
                      isHidden={privacyMode}
                      length={SensitiveTextLength.Short}
                      testID={PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE}
                    >
                      {isPartialTotal
                        ? VENUE_NO_VALUE
                        : `${formatPnl(unrealizedPnl)} (${formatVenuePercentage(roe)})`}
                    </SensitiveText>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {strings('perps.unrealized_pnl')}
                    </Text>
                  </Box>
                </Box>
              </Box>
            ) : (
              <Box className="w-full pb-3 pt-2">
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Start}
                  gap={3}
                  className="w-full px-4"
                >
                  <TitleHub
                    className="flex-1 py-2"
                    title={strings('perps.title')}
                    amount={
                      <SensitiveText
                        variant={TextVariant.AmountDisplayLg}
                        fontFamily={FontFamily.Hero}
                        color={TextColor.TextDefault}
                        isHidden={privacyMode}
                        length={SensitiveTextLength.Medium}
                        testID={
                          PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE
                        }
                      >
                        {formatPerpsBalance(totalBalance)}
                      </SensitiveText>
                    }
                    amountWrapperProps={{ className: 'w-full' }}
                    bottomLabel={
                      <Box
                        flexDirection={BoxFlexDirection.Row}
                        alignItems={BoxAlignItems.Center}
                        gap={6}
                      >
                        <Box>
                          <Text
                            variant={TextVariant.BodySm}
                            color={TextColor.TextAlternative}
                          >
                            {strings('perps.balance_bottom_sheet.available')}
                          </Text>
                          <SensitiveText
                            variant={TextVariant.BodySm}
                            fontWeight={FontWeight.Medium}
                            color={TextColor.TextDefault}
                            isHidden={privacyMode}
                            length={SensitiveTextLength.Short}
                            testID={
                              PerpsBalanceBottomSheetSelectorsIDs.AVAILABLE_VALUE
                            }
                          >
                            {formatPerpsBalance(spendableBalance)}
                          </SensitiveText>
                        </Box>

                        <Box>
                          <Text
                            variant={TextVariant.BodySm}
                            color={TextColor.TextAlternative}
                          >
                            {strings('perps.unrealized_pnl')}
                          </Text>
                          <SensitiveText
                            variant={TextVariant.BodySm}
                            fontWeight={FontWeight.Medium}
                            color={pnlColor}
                            isHidden={privacyMode}
                            length={SensitiveTextLength.Short}
                            testID={
                              PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE
                            }
                          >
                            {`${formatPnl(unrealizedPnl)} (${formatPercentage(roe, 1)})`}
                          </SensitiveText>
                        </Box>
                      </Box>
                    }
                    bottomLabelWrapperProps={{ className: 'w-full' }}
                  />

                  <Box alignItems={BoxAlignItems.Center}>
                    <ButtonIcon
                      size={ButtonIconSize.Md}
                      iconName={IconName.Close}
                      onPress={handleClose}
                      accessibilityLabel={strings(
                        'perps.balance_bottom_sheet.close_button',
                      )}
                      testID={PerpsBalanceBottomSheetSelectorsIDs.CLOSE_BUTTON}
                    />
                  </Box>
                </Box>
              </Box>
            )}

            {showVenueBreakdown ? (
              <Box className="w-full gap-2 px-4 pb-4">
                {orderedVenues.map((venue) => (
                  <PerpsVenueBalanceCard
                    key={venue.providerId}
                    venue={venue}
                    isDefault={venue.providerId === defaultProvider}
                    privacyMode={privacyMode}
                    showCrossMargin={isCrossMarginEnabled}
                    onInfoPress={handleInfoPress}
                  />
                ))}
              </Box>
            ) : null}

            {!showVenueBreakdown && hasCrossExposure && (
              <PerpsCrossMarginSummary
                accountRatio={accountRatio}
                maintenanceMargin={maintenanceMargin}
                accountLeverage={accountLeverage}
                crossMarginUsage={crossMarginUsage}
                accountRatioTone={tone}
                privacyMode={privacyMode}
                onInfoPress={handleInfoPress}
              />
            )}

            {showVenueBreakdown ? (
              showAddFundsFooter ? (
                <BottomSheetFooter
                  buttonsAlignment={ButtonsAlignment.Vertical}
                  primaryButtonProps={{
                    children: strings('perps.add_funds'),
                    onPress: handleAddFundsPress,
                    size: ButtonSize.Lg,
                    testID:
                      PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON,
                  }}
                />
              ) : null
            ) : (
              <BottomSheetFooter
                buttonsAlignment={ButtonsAlignment.Horizontal}
                secondaryButtonProps={{
                  children: strings('perps.withdraw'),
                  onPress: handleWithdrawPress,
                  size: ButtonSize.Lg,
                  testID: PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON,
                }}
                primaryButtonProps={{
                  children: strings('perps.add_funds'),
                  onPress: handleAddFundsPress,
                  size: ButtonSize.Lg,
                  testID: PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON,
                }}
              />
            )}
          </>
        )}
      </BottomSheet>

      {isEligibilityModalVisible && (
        // Android Compatibility: Wrap the <Modal> in a plain <View> component to prevent rendering issues and freezing.
        <View>
          <Modal visible transparent animationType="none" statusBarTranslucent>
            <ModalSafeAreaProvider>
              <PerpsBottomSheetTooltip
                isVisible
                onClose={closeEligibilityModal}
                contentKey="geo_block"
                testID={
                  PerpsBalanceBottomSheetSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP
                }
              />
            </ModalSafeAreaProvider>
          </Modal>
        </View>
      )}
    </>
  );
};

export default React.memo(PerpsBalanceBottomSheet);
