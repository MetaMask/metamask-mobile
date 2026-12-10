import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconName,
  IconSize,
  SensitiveText,
  SensitiveTextLength,
  Tag,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { PERPS_CONSTANTS, type Position } from '@metamask/perps-controller';
import React from 'react';
import { Pressable } from 'react-native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../../locales/i18n';
import { selectPrivacyMode } from '../../../../../../selectors/preferencesController';
import PerpsTokenLogo from '../../../components/PerpsTokenLogo';
import { usePerpsVenueBadgeProviderId } from '../../../hooks/usePerpsVenueBadgeProviderId';
import PerpsLiquidationPriceValue from '../../../components/PerpsLiquidationPriceValue';
import {
  getPerpsCrossLiquidationInfoSelector,
  getPerpsCrossMarginTagSelector,
  getPerpsIsolatedMarginTagSelector,
  PerpsProMarketViewSelectorsIDs,
} from '../../../Perps.testIds';
import PerpsCrossMarginInfoButton from '../../../components/PerpsCrossMarginInfoButton';
import { PERPS_CROSS_MARGIN_SURFACE } from '../../../constants/perpsAnalytics';
import PerpsMarginModeTag from '../../../components/PerpsMarginModeTag';
import { selectPerpsCrossMarginEnabledFlag } from '../../../selectors/featureFlags';
import {
  formatPerpsFiat,
  formatPositionTriggerSummary,
  PRICE_RANGES_MINIMAL_VIEW,
  PRICE_RANGES_UNIVERSAL,
} from '../../../utils/formatUtils';
import {
  getDisplayedPositionMargin,
  getPerpsPositionHeaderDisplay,
} from '../../../utils/positionDisplay';

interface PerpsProPositionCardProps {
  position: Position;
  /** Test ID for the card container. */
  testID?: string;
  /** Switches the Pro screen to this position's market. */
  onPress?: (position: Position) => void;
  onClose?: (position: Position) => void;
  onReverse?: (position: Position) => void;
  onShare?: (position: Position) => void;
  onEditTpSl?: (position: Position) => void;
  isEditTpSlDisabled?: boolean;
  onEditMargin?: (position: Position) => void;
  isEditMarginDisabled?: boolean;
}

interface KeyValueItemBaseProps {
  label: string;
  valueColor?: TextColor;
  labelAccessory?: React.ReactNode;
  isHidden?: boolean;
  onValuePress?: () => void;
  isValuePressDisabled?: boolean;
  valuePressTestID?: string;
  valuePressAccessibilityLabel?: string;
  /** Test ID for the value row, so agentic recipes can read the rendered value. */
  valueTestID?: string;
}

type KeyValueItemProps = KeyValueItemBaseProps &
  (
    | {
        value: string;
        valueNode?: never;
        showEditIcon?: boolean;
      }
    | {
        value?: never;
        valueNode: React.ReactNode;
        showEditIcon?: never;
      }
  );

const KeyValueItem = ({
  label,
  value,
  valueNode,
  valueColor = TextColor.TextDefault,
  labelAccessory,
  isHidden = false,
  onValuePress,
  isValuePressDisabled = false,
  valuePressTestID,
  valuePressAccessibilityLabel,
  showEditIcon = false,
  valueTestID,
}: KeyValueItemProps) => {
  const valueContent =
    valueNode !== undefined ? (
      valueNode
    ) : (
      <>
        <SensitiveText
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Medium}
          color={isHidden ? TextColor.TextDefault : valueColor}
          isHidden={isHidden}
          length={SensitiveTextLength.Short}
          className="shrink"
        >
          {value}
        </SensitiveText>
        {showEditIcon ? <Icon name={IconName.Edit} size={IconSize.Sm} /> : null}
      </>
    );

  return (
    <Box>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="gap-1"
      >
        <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
          {label}
        </Text>
        {labelAccessory}
      </Box>
      {onValuePress ? (
        <Pressable
          onPress={onValuePress}
          disabled={isValuePressDisabled}
          accessibilityRole="button"
          accessibilityLabel={valuePressAccessibilityLabel}
          testID={valuePressTestID}
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-1"
            testID={valueTestID}
          >
            {valueContent}
          </Box>
        </Pressable>
      ) : (
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="gap-1"
          testID={valueTestID}
        >
          {valueContent}
        </Box>
      )}
    </Box>
  );
};

/**
 * PerpsProPositionCard
 *
 * Read-only summary of a single open perps position for the Pro market view.
 * Shows asset, direction/leverage, size, unrealized PnL, and key figures
 * (entry, mark, liquidation prices, margin, TP/SL, funding).
 *
 * Action buttons delegate to existing Perps close/reverse/share flows via callbacks.
 */
const PerpsProPositionCard = ({
  position,
  testID,
  onPress,
  onClose,
  onReverse,
  onShare,
  onEditTpSl,
  isEditTpSlDisabled = false,
  onEditMargin,
  isEditMarginDisabled = false,
}: PerpsProPositionCardProps) => {
  const privacyMode = useSelector(selectPrivacyMode);
  const isCrossMarginEnabled = useSelector(selectPerpsCrossMarginEnabledFlag);
  const venueBadgeProviderId = usePerpsVenueBadgeProviderId(
    position.providerId,
  );
  const isCross = isCrossMarginEnabled && position.leverage.type === 'cross';
  const {
    displaySymbol,
    absoluteSize,
    directionLabel,
    directionSeverity,
    description,
    pnlText,
    roeText,
    pnlColor,
  } = getPerpsPositionHeaderDisplay(position);

  // The venue only adjusts isolated margin, whatever the cross margin flag.
  const canEditMargin =
    position.leverage.type === 'isolated' && Boolean(onEditMargin);

  // Mark price is not stored on the position; derive it from notional.
  // With useLivePnl, enrichPositionsWithLivePnL keeps positionValue in sync
  // with the live mark so this stays consistent with unrealized PnL.
  const markPriceNum =
    absoluteSize > 0 ? parseFloat(position.positionValue) / absoluteSize : NaN;
  const markPriceDisplay = Number.isFinite(markPriceNum)
    ? formatPerpsFiat(markPriceNum, { ranges: PRICE_RANGES_UNIVERSAL })
    : PERPS_CONSTANTS.FallbackPriceDisplay;

  const entryPriceDisplay = formatPerpsFiat(position.entryPrice, {
    ranges: PRICE_RANGES_UNIVERSAL,
  });
  const isLong = parseFloat(position.size) > 0;
  const marginDisplay = formatPerpsFiat(getDisplayedPositionMargin(position), {
    ranges: PRICE_RANGES_MINIMAL_VIEW,
  });

  const tpDisplay =
    formatPositionTriggerSummary({
      count: position.takeProfitCount,
      price: position.takeProfitPrice,
    }) ?? PERPS_CONSTANTS.FallbackPriceDisplay;
  const slDisplay =
    formatPositionTriggerSummary({
      count: position.stopLossCount,
      price: position.stopLossPrice,
    }) ?? PERPS_CONSTANTS.FallbackPriceDisplay;
  const tpSlDisplay = `${tpDisplay} / ${slDisplay}`;

  // Positive cumulative funding is a cost (paid), negative is a payment (earned).
  const fundingSinceOpen = parseFloat(
    position.cumulativeFunding?.sinceOpen ?? '0',
  );
  const isNearZeroFunding = Math.abs(fundingSinceOpen) < 0.005;
  let fundingColor: TextColor = TextColor.TextDefault;
  if (!isNearZeroFunding && fundingSinceOpen > 0) {
    fundingColor = TextColor.ErrorDefault;
  } else if (!isNearZeroFunding && fundingSinceOpen < 0) {
    fundingColor = TextColor.SuccessDefault;
  }
  const fundingDisplay = isNearZeroFunding
    ? formatPerpsFiat(0, { ranges: PRICE_RANGES_MINIMAL_VIEW })
    : `${fundingSinceOpen >= 0 ? '-' : '+'}${formatPerpsFiat(
        Math.abs(fundingSinceOpen),
        { ranges: PRICE_RANGES_MINIMAL_VIEW },
      )}`;

  const handlePress = onPress ? () => onPress(position) : undefined;

  return (
    // The card owns nested buttons and inline-editable values, so this wrapper
    // stays out of the accessibility tree to avoid collapsing them into a
    // single element. The header below repeats the handler as the labelled,
    // screen-reader-reachable entry point for the same action.
    <Pressable
      onPress={handlePress}
      disabled={!handlePress}
      accessible={false}
      testID={testID ?? PerpsProMarketViewSelectorsIDs.POSITION_ROW}
    >
      <Box className="gap-3 py-3">
        {/* Header: asset, direction, size, unrealized PnL */}
        <Pressable
          onPress={handlePress}
          disabled={!handlePress}
          accessibilityRole={handlePress ? 'button' : undefined}
          accessibilityLabel={
            handlePress
              ? strings('perps.pro_positions_panel.view_market_accessibility', {
                  symbol: displaySymbol,
                })
              : undefined
          }
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Between}
            className="gap-4 px-4 py-2"
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="flex-1 gap-4"
            >
              <PerpsTokenLogo
                symbol={position.symbol}
                size={40}
                providerId={venueBadgeProviderId}
              />
              <Box className="flex-1">
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  className="gap-1"
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.TextDefault}
                  >
                    {displaySymbol}
                  </Text>
                  <Tag severity={directionSeverity}>{directionLabel}</Tag>
                </Box>
                <SensitiveText
                  variant={TextVariant.BodySm}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextAlternative}
                  isHidden={privacyMode}
                  length={SensitiveTextLength.Short}
                >
                  {description}
                </SensitiveText>
              </Box>
            </Box>
            <Box className="items-end gap-0">
              <SensitiveText
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                color={privacyMode ? TextColor.TextDefault : pnlColor}
                isHidden={privacyMode}
                length={SensitiveTextLength.Short}
                testID={PerpsProMarketViewSelectorsIDs.POSITION_PNL_TEXT}
              >
                {pnlText}
              </SensitiveText>
              <SensitiveText
                variant={TextVariant.BodySm}
                color={privacyMode ? TextColor.TextDefault : pnlColor}
                isHidden={privacyMode}
                length={SensitiveTextLength.Short}
              >
                {roeText}
              </SensitiveText>
            </Box>
          </Box>
        </Pressable>

        {/* Summary: key figures in two columns so translated labels can wrap */}
        <Box className="px-4">
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-4 rounded-xl border border-muted px-4 py-3"
          >
            <Box className="min-w-0 flex-1 gap-3">
              <KeyValueItem
                label={strings('perps.pro_positions_panel.card.entry_price')}
                value={entryPriceDisplay}
                isHidden={privacyMode}
              />
              <KeyValueItem
                label={strings('perps.pro_positions_panel.card.mark_price')}
                value={markPriceDisplay}
                isHidden={privacyMode}
              />
              <KeyValueItem
                label={strings('perps.pro_positions_panel.card.liq_price')}
                labelAccessory={
                  isCross ? (
                    <PerpsCrossMarginInfoButton
                      hasLiquidationPrice={position.liquidationPrice != null}
                      surface={PERPS_CROSS_MARGIN_SURFACE.PRO_POSITION_CARD}
                      symbol={position.symbol}
                      testID={getPerpsCrossLiquidationInfoSelector(
                        'pro',
                        position.symbol,
                      )}
                    />
                  ) : undefined
                }
                valueNode={
                  <PerpsLiquidationPriceValue
                    liquidationPrice={position.liquidationPrice}
                    currentPrice={markPriceNum}
                    isLong={isLong}
                    isCross={isCross}
                    privacyMode={privacyMode}
                    textVariant={TextVariant.BodyXs}
                    iconSize={IconSize.Xs}
                    priceTestID={
                      PerpsProMarketViewSelectorsIDs.POSITION_LIQ_PRICE
                    }
                    distanceTestID={
                      PerpsProMarketViewSelectorsIDs.POSITION_LIQ_DISTANCE
                    }
                    iconTestID={
                      PerpsProMarketViewSelectorsIDs.POSITION_LIQ_TREND
                    }
                  />
                }
              />
            </Box>
            <Box className="min-w-0 flex-1 gap-3">
              <KeyValueItem
                label={strings('perps.pro_positions_panel.card.margin')}
                value={marginDisplay}
                isHidden={privacyMode}
                labelAccessory={
                  <PerpsMarginModeTag
                    marginMode={position.leverage.type}
                    testID={
                      position.leverage.type === 'cross'
                        ? getPerpsCrossMarginTagSelector('pro', position.symbol)
                        : getPerpsIsolatedMarginTagSelector(
                            'pro',
                            position.symbol,
                          )
                    }
                  />
                }
                onValuePress={
                  canEditMargin ? () => onEditMargin?.(position) : undefined
                }
                isValuePressDisabled={isEditMarginDisabled}
                valuePressTestID={
                  PerpsProMarketViewSelectorsIDs.POSITION_EDIT_MARGIN
                }
                valuePressAccessibilityLabel={strings(
                  'perps.adjust_margin.title',
                )}
                showEditIcon={canEditMargin}
              />
              <KeyValueItem
                label={strings('perps.pro_positions_panel.card.funding')}
                value={fundingDisplay}
                valueColor={fundingColor}
                isHidden={privacyMode}
              />
              <KeyValueItem
                label={strings('perps.pro_positions_panel.card.tp_sl')}
                value={tpSlDisplay}
                isHidden={privacyMode}
                onValuePress={
                  onEditTpSl ? () => onEditTpSl(position) : undefined
                }
                isValuePressDisabled={isEditTpSlDisabled}
                valuePressTestID={
                  PerpsProMarketViewSelectorsIDs.POSITION_EDIT_TPSL
                }
                valuePressAccessibilityLabel={strings(
                  'perps.position.card.edit_tpsl',
                )}
                valueTestID={PerpsProMarketViewSelectorsIDs.POSITION_TPSL_VALUE}
                showEditIcon={Boolean(onEditTpSl)}
              />
            </Box>
          </Box>
        </Box>

        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="gap-2 px-4"
        >
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            isDanger
            startIconName={IconName.Close}
            className="flex-1"
            onPress={() => onClose?.(position)}
            testID={PerpsProMarketViewSelectorsIDs.POSITION_CLOSE}
          >
            {strings('perps.pro_positions_panel.card.close')}
          </Button>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            startIconName={IconName.Refresh}
            className="flex-1"
            onPress={() => onReverse?.(position)}
            testID={PerpsProMarketViewSelectorsIDs.POSITION_REVERSE}
          >
            {strings('perps.pro_positions_panel.card.reverse')}
          </Button>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            startIconName={IconName.Share}
            className="flex-1"
            onPress={() => onShare?.(position)}
            testID={PerpsProMarketViewSelectorsIDs.POSITION_SHARE}
          >
            {strings('perps.pro_positions_panel.card.share')}
          </Button>
        </Box>
      </Box>
    </Pressable>
  );
};

export default React.memo(PerpsProPositionCard);
