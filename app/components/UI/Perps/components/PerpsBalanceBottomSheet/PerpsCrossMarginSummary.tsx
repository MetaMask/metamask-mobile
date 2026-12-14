import React from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  PERPS_CONSTANTS,
  type PerpsAccountSummary,
} from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import {
  formatAccountLeverage,
  formatCrossMarginRatio,
  formatPerpsFiat,
} from '../../utils/formatUtils';
import type { CrossMarginRatioTone } from '../../utils/crossMarginSummary';
import { PERPS_INFO_BUTTON_HIT_SLOP } from '../../constants/perpsConfig';
import type { PerpsTooltipContentKey } from '../PerpsBottomSheetTooltip/PerpsBottomSheetTooltip.types';

export type PerpsCrossMarginSummaryTooltipKey = Extract<
  PerpsTooltipContentKey,
  | 'account_ratio'
  | 'maintenance_margin'
  | 'account_leverage'
  | 'cross_margin_usage'
>;

/** Test-ID prefix of the combined account summary on the balance sheet. */
export const PERPS_CROSS_MARGIN_SUMMARY_DEFAULT_TEST_ID_PREFIX =
  'perps-balance-bottom-sheet';

interface PerpsCrossMarginSummaryProps extends PerpsAccountSummary {
  /** Risk tone of the account ratio, from `usePerpsCrossMarginSummary`. */
  accountRatioTone?: CrossMarginRatioTone;
  privacyMode: boolean;
  onInfoPress: (key: PerpsCrossMarginSummaryTooltipKey) => void;
  /**
   * Prefix for every test ID in the summary. Defaults to the combined
   * sheet's prefix; a per-exchange card passes its own so its rows stay
   * addressable.
   */
  testIdPrefix?: string;
  /**
   * Render the rows without their own surface, for use inside another card.
   */
  embedded?: boolean;
}

const TONE_COLOR: Record<CrossMarginRatioTone, TextColor> = {
  safe: TextColor.SuccessDefault,
  warning: TextColor.WarningDefault,
  danger: TextColor.ErrorDefault,
};

const getToneColor = (tone: CrossMarginRatioTone | undefined): TextColor =>
  tone ? TONE_COLOR[tone] : TextColor.TextDefault;

/**
 * Non-color cue for elevated risk. A safe value has no icon, which keeps it
 * as plain as the design shows it.
 */
const TONE_ICON: Partial<
  Record<CrossMarginRatioTone, { name: IconName; color: IconColor }>
> = {
  warning: { name: IconName.Warning, color: IconColor.WarningDefault },
  danger: { name: IconName.Danger, color: IconColor.ErrorDefault },
};

// `textDecorationStyle: 'dashed'` is iOS-only, so use the plain underline to
// render the same tappable affordance on both platforms.
const labelStyle = { textDecorationLine: 'underline' } as const;

interface RowProps {
  tooltipKey: PerpsCrossMarginSummaryTooltipKey;
  value: string;
  /** Risk level, shown as color and an icon. */
  tone?: CrossMarginRatioTone;
  privacyMode: boolean;
  testID: string;
  labelTestID: string;
  onInfoPress: (key: PerpsCrossMarginSummaryTooltipKey) => void;
}

const SummaryRow: React.FC<RowProps> = ({
  tooltipKey,
  value,
  tone,
  privacyMode,
  testID,
  labelTestID,
  onInfoPress,
}) => {
  const label = strings(`perps.crossMarginSummary.${tooltipKey}`);
  const toneIcon = tone ? TONE_ICON[tone] : undefined;
  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
      accessible={false}
    >
      <Pressable
        onPress={() => onInfoPress(tooltipKey)}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={PERPS_INFO_BUTTON_HIT_SLOP}
        testID={labelTestID}
      >
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          style={labelStyle}
        >
          {label}
        </Text>
      </Pressable>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={1}
        accessible={false}
      >
        {toneIcon ? (
          <Icon
            name={toneIcon.name}
            color={toneIcon.color}
            size={IconSize.Sm}
            testID={`${testID}-tone`}
          />
        ) : null}
        <SensitiveText
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          color={getToneColor(tone)}
          isHidden={privacyMode}
          length={SensitiveTextLength.Short}
          testID={testID}
        >
          {value}
        </SensitiveText>
      </Box>
    </Box>
  );
};

/**
 * Cross margin metrics: account ratio, maintenance margin, account leverage
 * and cross margin usage. Shown under the combined perps balance, and on each
 * exchange card of the per-exchange breakdown.
 *
 * Only the account ratio carries a risk tone. Usage is initial margin over
 * collateral, so a healthy account can sit near 100% of it, and reaching 100%
 * blocks new positions rather than liquidating. The ratio bands would flag it
 * as risky when it is not.
 */
const PerpsCrossMarginSummary: React.FC<PerpsCrossMarginSummaryProps> = ({
  accountRatio,
  maintenanceMargin,
  accountLeverage,
  crossMarginUsage,
  accountRatioTone,
  privacyMode,
  onInfoPress,
  testIdPrefix = PERPS_CROSS_MARGIN_SUMMARY_DEFAULT_TEST_ID_PREFIX,
  embedded = false,
}) => (
  <Box
    className={embedded ? undefined : 'mx-4 mb-3 rounded-xl bg-muted p-4'}
    gap={3}
    testID={`${testIdPrefix}-cross-margin-summary`}
  >
    <SummaryRow
      tooltipKey="account_ratio"
      value={
        accountRatio === undefined
          ? PERPS_CONSTANTS.FallbackDataDisplay
          : formatCrossMarginRatio(accountRatio)
      }
      tone={accountRatioTone}
      privacyMode={privacyMode}
      testID={`${testIdPrefix}-account-ratio-value`}
      labelTestID={`${testIdPrefix}-account_ratio-label`}
      onInfoPress={onInfoPress}
    />
    <SummaryRow
      tooltipKey="maintenance_margin"
      value={
        maintenanceMargin === undefined
          ? PERPS_CONSTANTS.FallbackDataDisplay
          : formatPerpsFiat(maintenanceMargin)
      }
      privacyMode={privacyMode}
      testID={`${testIdPrefix}-maintenance-margin-value`}
      labelTestID={`${testIdPrefix}-maintenance_margin-label`}
      onInfoPress={onInfoPress}
    />
    <SummaryRow
      tooltipKey="account_leverage"
      value={
        accountLeverage === undefined
          ? PERPS_CONSTANTS.FallbackDataDisplay
          : formatAccountLeverage(accountLeverage)
      }
      privacyMode={privacyMode}
      testID={`${testIdPrefix}-account-leverage-value`}
      labelTestID={`${testIdPrefix}-account_leverage-label`}
      onInfoPress={onInfoPress}
    />
    <SummaryRow
      tooltipKey="cross_margin_usage"
      value={
        crossMarginUsage === undefined
          ? PERPS_CONSTANTS.FallbackDataDisplay
          : formatCrossMarginRatio(crossMarginUsage)
      }
      privacyMode={privacyMode}
      testID={`${testIdPrefix}-cross-margin-usage-value`}
      labelTestID={`${testIdPrefix}-cross_margin_usage-label`}
      onInfoPress={onInfoPress}
    />
  </Box>
);

export default PerpsCrossMarginSummary;
