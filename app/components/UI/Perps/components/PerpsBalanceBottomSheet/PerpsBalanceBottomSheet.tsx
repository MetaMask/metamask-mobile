import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { useSelector } from 'react-redux';
import type { PerpsProviderType } from '@metamask/perps-controller';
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
  Tag,
  Text,
  TextColor,
  TextVariant,
  TitleHub,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import { PROVIDER_CONFIG } from '../../constants/perpsConfig';
import { PERPS_AVAILABLE_BALANCE_LOGO_SIZE } from '../../constants/perpsUIConfig';
import { isPerpsVenueId } from '../../constants/venueIds';
import { usePerpsProvider } from '../../hooks/usePerpsProvider';
import {
  usePerpsLiveAccount,
  usePerpsVenueBalances,
  type PerpsVenueBalance,
} from '../../hooks/stream';
import { selectPerpsDefaultProvider } from '../../selectors/perpsController';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';
import PerpsProviderLogos from '../PerpsProviderLogos';
import { usePerpsHomeActions } from '../../hooks/usePerpsHomeActions';
import { usePerpsCrossMarginSummary } from '../../hooks/usePerpsCrossMarginSummary';
import { formatPerpsBalance } from '../../utils/formatUtils';
import { formatAccountPnl } from '../../utils/positionDisplay';
import PerpsBottomSheetTooltip from '../PerpsBottomSheetTooltip';
import { PerpsInlineInfoScreen } from '../PerpsInlineInfoScreen/PerpsInlineInfoScreen';
import {
  PerpsBalanceBottomSheetSelectorsIDs,
  getPerpsBalanceVenueSelector,
} from '../../Perps.testIds';
import { PerpsBalanceBottomSheetProps } from './PerpsBalanceBottomSheet.types';
import ModalSafeAreaProvider from '../../../../../component-library/components-temp/ModalSafeAreaProvider';
import PerpsCrossMarginSummary, {
  type PerpsCrossMarginSummaryTooltipKey,
} from './PerpsCrossMarginSummary';

const VENUE_ROW_LOGO_SIZE = PERPS_AVAILABLE_BALANCE_LOGO_SIZE * 2;

const PerpsVenueBalanceRow: React.FC<{
  venue: PerpsVenueBalance;
  isDefault: boolean;
  isHidden: boolean;
  onDeposit: (providerId: PerpsProviderType) => void;
  onWithdraw: (providerId: PerpsProviderType) => void;
}> = ({ venue, isDefault, isHidden, onDeposit, onWithdraw }) => {
  const { providerId } = venue;
  if (!isPerpsVenueId(providerId)) {
    return null;
  }
  const name = PROVIDER_DISPLAY_INFO[providerId].name;
  const rowTestId = getPerpsBalanceVenueSelector.row(providerId);
  const canMoveFunds = venue.status === 'available';

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={3}
      className="w-full"
      testID={rowTestId}
    >
      <PerpsProviderLogos
        providerIds={[providerId]}
        size={VENUE_ROW_LOGO_SIZE}
        isDecorative
      />
      <Box className="flex-1">
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
        >
          <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
            {name}
          </Text>
          {isDefault ? (
            <Tag testID={getPerpsBalanceVenueSelector.defaultTag(providerId)}>
              {strings('perps.trade_on.default_tag')}
            </Tag>
          ) : null}
        </Box>
        {venue.status === 'available' ? (
          <SensitiveText
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            isHidden={isHidden}
            length={SensitiveTextLength.Short}
            testID={getPerpsBalanceVenueSelector.balance(providerId)}
          >
            {formatPerpsBalance(venue.state.spendableBalance)}
          </SensitiveText>
        ) : null}
        {venue.status === 'pending' ? (
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {strings('perps.balance_bottom_sheet.venue_pending')}
          </Text>
        ) : null}
        {venue.status === 'unavailable' ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            testID={getPerpsBalanceVenueSelector.error(providerId)}
          >
            {strings('perps.balance_bottom_sheet.venue_unavailable')}
          </Text>
        ) : null}
      </Box>
      {canMoveFunds ? (
        <Box flexDirection={BoxFlexDirection.Row} gap={2}>
          <ButtonIcon
            size={ButtonIconSize.Md}
            iconName={IconName.Minus}
            onPress={() => onWithdraw(providerId)}
            accessibilityLabel={`${strings('perps.withdraw')} ${name}`}
            testID={getPerpsBalanceVenueSelector.withdraw(providerId)}
          />
          <ButtonIcon
            size={ButtonIconSize.Md}
            iconName={IconName.Add}
            onPress={() => onDeposit(providerId)}
            accessibilityLabel={`${strings('perps.add_funds')} ${name}`}
            testID={getPerpsBalanceVenueSelector.deposit(providerId)}
          />
        </Box>
      ) : null}
    </Box>
  );
};

/**
 * Perps account balance bottom sheet.
 *
 * Shows total balance, available balance, and unrealized P&L, with quick
 * access to Withdraw / Add funds. When the account holds cross margin
 * exposure it also shows the cross margin metrics. Opened from the wallet
 * icon in the Pro market header and from the Perps home balance.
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
  const { account: perpsAccount } = usePerpsLiveAccount({ throttleMs: 1000 });
  const { isMultiProviderEnabled } = usePerpsProvider();
  const { venues } = usePerpsVenueBalances({ throttleMs: 1000 });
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
  // each row carries its own deposit and withdraw, so the combined available,
  // unrealized P&L and the Add funds / Withdraw footer are intentionally not
  // drawn. Margin is per venue, so the cross margin summary shows one venue's
  // metrics (`providerId`, else the order venue) under that venue's name, never
  // a combined ratio. One venue, or Lighter off, keeps the full single-pool
  // sheet below.
  const showVenueBreakdown = isMultiProviderEnabled && orderedVenues.length > 1;
  const {
    hasCrossExposure,
    accountRatio,
    maintenanceMargin,
    accountLeverage,
    crossMarginUsage,
    tone,
    providerId: summaryProviderId,
  } = usePerpsCrossMarginSummary({ enabled: isVisible, providerId });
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
    handleDepositToProvider,
    handleWithdrawFromProvider,
    isEligible,
    isEligibilityModalVisible,
    closeEligibilityModal,
  } = usePerpsHomeActions({ buttonLocation });

  // Unknown until the account loads: the formatters render the placeholder.
  const totalBalance = perpsAccount?.totalBalance;
  const spendableBalance = perpsAccount?.spendableBalance;
  const unrealizedPnl = perpsAccount?.unrealizedPnl;
  const pnlValue =
    unrealizedPnl === undefined ? undefined : parseFloat(unrealizedPnl);

  const pnlColor =
    privacyMode || pnlValue === undefined
      ? TextColor.TextDefault
      : pnlValue > 0
        ? TextColor.SuccessDefault
        : pnlValue < 0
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

  const handleVenueDeposit = useCallback(
    (providerId: PerpsProviderType) => {
      if (!isEligible) {
        void handleAddFunds();
        return;
      }
      bottomSheetRef.current?.onCloseBottomSheet(() => {
        void handleDepositToProvider(providerId);
      });
    },
    [handleAddFunds, handleDepositToProvider, isEligible],
  );

  const handleVenueWithdraw = useCallback(
    (providerId: PerpsProviderType) => {
      bottomSheetRef.current?.onCloseBottomSheet(() => {
        void handleWithdrawFromProvider(providerId);
      });
    },
    [handleWithdrawFromProvider],
  );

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
                      testID={PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE}
                    >
                      {formatPerpsBalance(totalBalance)}
                    </SensitiveText>
                  }
                  amountWrapperProps={{ className: 'w-full' }}
                  bottomLabel={
                    showVenueBreakdown ? undefined : (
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
                            {formatAccountPnl(perpsAccount)}
                          </SensitiveText>
                        </Box>
                      </Box>
                    )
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

            {showVenueBreakdown ? (
              <Box className="w-full gap-2 px-4 pb-4">
                {orderedVenues.map((venue) => (
                  <PerpsVenueBalanceRow
                    key={venue.providerId}
                    venue={venue}
                    isDefault={venue.providerId === defaultProvider}
                    isHidden={privacyMode}
                    onDeposit={handleVenueDeposit}
                    onWithdraw={handleVenueWithdraw}
                  />
                ))}
              </Box>
            ) : null}

            {hasCrossExposure && (
              <PerpsCrossMarginSummary
                accountRatio={accountRatio}
                maintenanceMargin={maintenanceMargin}
                accountLeverage={accountLeverage}
                crossMarginUsage={crossMarginUsage}
                accountRatioTone={tone}
                venueName={
                  showVenueBreakdown && isPerpsVenueId(summaryProviderId)
                    ? PROVIDER_DISPLAY_INFO[summaryProviderId].name
                    : undefined
                }
                privacyMode={privacyMode}
                onInfoPress={handleInfoPress}
              />
            )}

            {showVenueBreakdown ? null : (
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
