import { type PerpsFeeDiscountKind } from '../../../utils/feeDiscount';
import React from 'react';
import { View } from 'react-native';
import { useStyles } from '../../../../../hooks/useStyles';
import { strings } from '../../../../../../../locales/i18n';
import { TooltipContentProps } from './types';
import createStyles from './FeesTooltipContent.styles';
import { formatFeeRate } from '../../../hooks/usePerpsOrderFees';
import VipIcon from '../../../../../../images/rewards/vip.svg';
import MembershipVipBadge from '../../../../shared/MembershipVipBadge/MembershipVipBadge';
import SealPercentIcon, {
  SEAL_PERCENT_ICON_SIZE,
} from '../../PerpsFeesDisplay/SealPercentIcon';
import { PerpsFeesTooltipSelectorsIDs } from '../../../Perps.testIds';
import {
  formatCurrencyAmount,
  getShownUsed,
} from '../../../../../Views/ProHub/components/MemberPricingOnTrades/TradeAllowanceRow.utils';
import { TRADE_ALLOWANCE_IDS } from '../../../../../Views/ProHub/ProHub.constants';
import {
  MoneyAccountPlusBenefitsStatus,
  useMoneyAccountPlusBenefits,
} from '../../../../../Views/ProHub/hooks/useMoneyAccountPlusBenefits';
import {
  formatPerpsFiat,
  PRICE_RANGES_MINIMAL_VIEW,
} from '../../../utils/formatUtils';
import {
  BannerBase,
  Box,
  BoxBackgroundColor,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

interface FeesTooltipData {
  metamaskFeeRate?: number;
  protocolFeeRate?: number;
  originalMetamaskFeeRate?: number;
  feeDiscountPercentage?: number;
  feeDiscountKind?: PerpsFeeDiscountKind;
  bridgeFeeFormatted?: string;
  metamaskFee?: number;
  protocolFee?: number;
  totalFee?: number;
  undiscountedTotalFee?: number;
  bridgeFee?: number;
}

interface FeesTooltipContentProps extends Omit<TooltipContentProps, 'data'> {
  data?: FeesTooltipData;
}

const DISCOUNT_MESSAGE_BY_KIND = {
  member: 'perps.tooltips.fees.member_discount_message',
  vip: 'perps.tooltips.fees.discount_message',
  promotional: 'perps.tooltips.fees.promotional_discount_message',
  generic: 'perps.tooltips.fees.fee_discount_message',
} as const satisfies Record<PerpsFeeDiscountKind, string>;

const formatFeeAmount = (amount: number | undefined): string | undefined => {
  if (amount === undefined) {
    return undefined;
  }

  return formatPerpsFiat(amount, { ranges: PRICE_RANGES_MINIMAL_VIEW });
};

const originalMetamaskFeeAmount = (
  data: FeesTooltipData,
): number | undefined => {
  if (
    data.undiscountedTotalFee === undefined ||
    data.protocolFee === undefined
  ) {
    return undefined;
  }

  return data.undiscountedTotalFee - data.protocolFee;
};

const isChargedMetamaskFeeWaived = (data: FeesTooltipData): boolean => {
  if (data.metamaskFeeRate !== undefined) {
    return Number.isFinite(data.metamaskFeeRate) && data.metamaskFeeRate <= 0;
  }

  if (data.metamaskFee !== undefined) {
    return data.metamaskFee <= 0;
  }

  return false;
};

const FeesTooltipContent = ({ testID, data }: FeesTooltipContentProps) => {
  const { styles } = useStyles(createStyles, {});
  const { status, items, resetsOn, benefitsPaused } =
    useMoneyAccountPlusBenefits();

  const metamaskFee = formatFeeRate(data?.metamaskFeeRate);
  const providerFee = formatFeeRate(data?.protocolFeeRate);
  const originalFee = formatFeeRate(data?.originalMetamaskFeeRate);
  const discountPercentage = data?.feeDiscountPercentage;

  const hasDiscount =
    discountPercentage !== undefined && discountPercentage > 0;
  const isMemberDiscount = data?.feeDiscountKind === 'member';
  const isVipDiscount = hasDiscount && data?.feeDiscountKind === 'vip';
  const isPromotionalDiscount =
    hasDiscount && data?.feeDiscountKind === 'promotional';
  const discountMessage = data?.feeDiscountKind
    ? DISCOUNT_MESSAGE_BY_KIND[data.feeDiscountKind]
    : DISCOUNT_MESSAGE_BY_KIND.generic;
  const perpsAllowance = items.find(
    (item) => item.id === TRADE_ALLOWANCE_IDS.PERPS,
  );
  const showOrangeAllowance =
    isMemberDiscount &&
    !benefitsPaused &&
    (status === MoneyAccountPlusBenefitsStatus.Ready ||
      status === MoneyAccountPlusBenefitsStatus.Incomplete) &&
    perpsAllowance !== undefined;
  const bridgeFeeText =
    data?.bridgeFeeFormatted ?? formatFeeAmount(data?.bridgeFee);
  const bridgeFeeAmount = data?.bridgeFee ?? 0;

  const memberMetamaskRate = formatFeeRate(
    data?.originalMetamaskFeeRate ?? data?.metamaskFeeRate,
  );
  const memberOriginalAmount = data
    ? originalMetamaskFeeAmount(data)
    : undefined;
  const struckMetamaskFee =
    formatFeeAmount(memberOriginalAmount) ??
    (data?.originalMetamaskFeeRate !== undefined ? originalFee : undefined);
  const chargedMetamaskFee = formatFeeAmount(data?.metamaskFee) ?? metamaskFee;
  const chargedProviderFee = formatFeeAmount(data?.protocolFee) ?? providerFee;
  const isUnderAllowance = data ? isChargedMetamaskFeeWaived(data) : false;
  const chargedMetamaskDisplay = isUnderAllowance
    ? strings('perps.tooltips.fees.free')
    : chargedMetamaskFee;
  const showStruckMetamaskFee =
    struckMetamaskFee !== undefined &&
    struckMetamaskFee !== chargedMetamaskDisplay;
  const memberTotalFee = data?.totalFee;
  const memberUndiscountedTotalFee = data?.undiscountedTotalFee;
  const struckMemberTotal =
    memberUndiscountedTotalFee !== undefined
      ? formatFeeAmount(memberUndiscountedTotalFee + bridgeFeeAmount)
      : undefined;
  const chargedMemberTotal =
    memberTotalFee !== undefined
      ? formatFeeAmount(memberTotalFee + bridgeFeeAmount)
      : undefined;
  const showStruckMemberTotal =
    struckMemberTotal !== undefined && struckMemberTotal !== chargedMemberTotal;

  return (
    <View testID={testID}>
      {isPromotionalDiscount && discountPercentage !== undefined ? (
        <Box className="mb-3">
          <BannerBase
            backgroundColor={BoxBackgroundColor.BackgroundMuted}
            className="gap-2"
            startAccessory={
              <SealPercentIcon
                size={SEAL_PERCENT_ICON_SIZE.banner}
                testID={PerpsFeesTooltipSelectorsIDs.PROMOTIONAL_BANNER_SEAL}
              />
            }
            title={strings(discountMessage, {
              percentage: discountPercentage.toString(),
            })}
            titleProps={{ color: TextColor.TextDefault }}
          />
        </Box>
      ) : null}
      {hasDiscount && !isPromotionalDiscount && !isMemberDiscount ? (
        <View style={styles.discountBanner}>
          {isVipDiscount && <VipIcon name="VipIcon" width={14} height={14} />}
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {strings(discountMessage, {
              percentage: discountPercentage.toString(),
            })}
          </Text>
        </View>
      ) : null}

      {isMemberDiscount ? (
        <>
          <View style={styles.feeRow}>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {isUnderAllowance
                ? strings('perps.tooltips.fees.metamask_fee_with_rate', {
                    rate: memberMetamaskRate,
                  })
                : strings('perps.tooltips.fees.metamask_fee')}
            </Text>
            <View style={styles.feeValueContainer}>
              {showStruckMetamaskFee ? (
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextMuted}
                  style={styles.strikethroughText}
                >
                  {struckMetamaskFee}
                </Text>
              ) : null}
              <Text
                variant={TextVariant.BodyMd}
                color={
                  isUnderAllowance
                    ? TextColor.SuccessDefault
                    : TextColor.TextAlternative
                }
              >
                {chargedMetamaskDisplay}
              </Text>
            </View>
          </View>

          <View style={styles.feeRow}>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {data?.protocolFeeRate !== undefined
                ? strings('perps.tooltips.fees.provider_fee_with_rate', {
                    rate: providerFee,
                  })
                : strings('perps.tooltips.fees.provider_fee')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {chargedProviderFee}
            </Text>
          </View>

          {memberTotalFee !== undefined &&
          memberUndiscountedTotalFee !== undefined ? (
            <View style={styles.feeRow}>
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('perps.tooltips.fees.total')}
              </Text>
              <View style={styles.feeValueContainer}>
                {showStruckMemberTotal ? (
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextMuted}
                    style={styles.strikethroughText}
                  >
                    {struckMemberTotal}
                  </Text>
                ) : null}
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                >
                  {chargedMemberTotal}
                </Text>
              </View>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <View style={styles.feeRow}>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('perps.tooltips.fees.metamask_fee')}
            </Text>
            <View style={styles.feeValueContainer}>
              {isVipDiscount && <MembershipVipBadge />}
              {hasDiscount && (
                <Text
                  variant={TextVariant.BodyMd}
                  color={
                    isPromotionalDiscount
                      ? TextColor.TextAlternative
                      : TextColor.TextMuted
                  }
                  style={styles.strikethroughText}
                  accessibilityLabel={
                    isPromotionalDiscount
                      ? strings('perps.tooltips.fees.original_fee_value', {
                          fee: originalFee,
                        })
                      : undefined
                  }
                >
                  {originalFee}
                </Text>
              )}
              <Text
                variant={TextVariant.BodyMd}
                color={
                  isPromotionalDiscount
                    ? TextColor.SuccessDefault
                    : TextColor.TextAlternative
                }
              >
                {metamaskFee}
              </Text>
            </View>
          </View>

          <View style={styles.feeRow}>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('perps.tooltips.fees.provider_fee')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={
                isPromotionalDiscount
                  ? TextColor.TextDefault
                  : TextColor.TextAlternative
              }
            >
              {providerFee}
            </Text>
          </View>
        </>
      )}

      {bridgeFeeText ? (
        <View style={styles.feeRow}>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('perps.tooltips.fees.bridge_fee')}
          </Text>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {bridgeFeeText}
          </Text>
        </View>
      ) : null}

      {showOrangeAllowance && perpsAllowance ? (
        <>
          <View style={styles.feeRow}>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('perps.tooltips.fees.orange_allowance_left')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('perps.tooltips.fees.allowance_remaining', {
                remaining: formatCurrencyAmount(
                  Math.max(
                    perpsAllowance.allowance - getShownUsed(perpsAllowance),
                    0,
                  ),
                ),
                total: formatCurrencyAmount(perpsAllowance.allowance),
              })}
            </Text>
          </View>
          {resetsOn ? (
            <View style={styles.allowanceReset}>
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('perps.tooltips.fees.resets_on', { date: resetsOn })}
              </Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
};

export default FeesTooltipContent;
