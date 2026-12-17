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
import {
  TRADE_ALLOWANCE_IDS,
  type TradeAllowanceItem,
} from '../../../../../Views/ProHub/ProHub.constants';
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

type FeesTooltipStyles = ReturnType<typeof createStyles>;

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

const isPositiveDiscount = (percentage: number | undefined): boolean =>
  percentage !== undefined && percentage > 0;

const differentFeeText = (
  original: string | undefined,
  charged: string | undefined,
): string | undefined => {
  if (original === undefined || original === charged) {
    return undefined;
  }

  return original;
};

const amountPlusBridge = (
  amount: number | undefined,
  bridgeFeeAmount: number,
): string | undefined => {
  if (amount === undefined) {
    return undefined;
  }

  return formatFeeAmount(amount + bridgeFeeAmount);
};

interface MemberFeeModel {
  metamaskLabel: string;
  struckMetamaskFee: string | undefined;
  chargedMetamaskDisplay: string;
  isUnderAllowance: boolean;
  providerLabel: string;
  chargedProviderFee: string;
  showTotal: boolean;
  struckMemberTotal: string | undefined;
  chargedMemberTotal: string | undefined;
}

const getMemberFeeModel = (
  data: FeesTooltipData | undefined,
  bridgeFeeAmount: number,
): MemberFeeModel => {
  const metamaskFee = formatFeeRate(data?.metamaskFeeRate);
  const providerFee = formatFeeRate(data?.protocolFeeRate);
  const originalFee = formatFeeRate(data?.originalMetamaskFeeRate);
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
  const struckMemberTotal = amountPlusBridge(
    data?.undiscountedTotalFee,
    bridgeFeeAmount,
  );
  const chargedMemberTotal = amountPlusBridge(data?.totalFee, bridgeFeeAmount);

  return {
    metamaskLabel: isUnderAllowance
      ? strings('perps.tooltips.fees.metamask_fee_with_rate', {
          rate: memberMetamaskRate,
        })
      : strings('perps.tooltips.fees.metamask_fee'),
    struckMetamaskFee: differentFeeText(
      struckMetamaskFee,
      chargedMetamaskDisplay,
    ),
    chargedMetamaskDisplay,
    isUnderAllowance,
    providerLabel:
      data?.protocolFeeRate !== undefined
        ? strings('perps.tooltips.fees.provider_fee_with_rate', {
            rate: providerFee,
          })
        : strings('perps.tooltips.fees.provider_fee'),
    chargedProviderFee,
    showTotal:
      data?.totalFee !== undefined && data.undiscountedTotalFee !== undefined,
    struckMemberTotal: differentFeeText(struckMemberTotal, chargedMemberTotal),
    chargedMemberTotal,
  };
};

interface MemberFeeRowsProps {
  model: MemberFeeModel;
  styles: FeesTooltipStyles;
}

const MemberFeeRows = ({ model, styles }: MemberFeeRowsProps) => (
  <>
    <View style={styles.feeRow}>
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {model.metamaskLabel}
      </Text>
      <View style={styles.feeValueContainer}>
        {model.struckMetamaskFee ? (
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextMuted}
            style={styles.strikethroughText}
          >
            {model.struckMetamaskFee}
          </Text>
        ) : null}
        <Text
          variant={TextVariant.BodyMd}
          color={
            model.isUnderAllowance
              ? TextColor.SuccessDefault
              : TextColor.TextAlternative
          }
        >
          {model.chargedMetamaskDisplay}
        </Text>
      </View>
    </View>
    <View style={styles.feeRow}>
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {model.providerLabel}
      </Text>
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {model.chargedProviderFee}
      </Text>
    </View>
    {model.showTotal ? (
      <View style={styles.feeRow}>
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {strings('perps.tooltips.fees.total')}
        </Text>
        <View style={styles.feeValueContainer}>
          {model.struckMemberTotal ? (
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextMuted}
              style={styles.strikethroughText}
            >
              {model.struckMemberTotal}
            </Text>
          ) : null}
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {model.chargedMemberTotal}
          </Text>
        </View>
      </View>
    ) : null}
  </>
);

interface StandardFeeRowsProps {
  metamaskFee: string;
  originalFee: string;
  providerFee: string;
  hasDiscount: boolean;
  isVipDiscount: boolean;
  isPromotionalDiscount: boolean;
  styles: FeesTooltipStyles;
}

const StandardFeeRows = ({
  metamaskFee,
  originalFee,
  providerFee,
  hasDiscount,
  isVipDiscount,
  isPromotionalDiscount,
  styles,
}: StandardFeeRowsProps) => (
  <>
    <View style={styles.feeRow}>
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {strings('perps.tooltips.fees.metamask_fee')}
      </Text>
      <View style={styles.feeValueContainer}>
        {isVipDiscount ? <MembershipVipBadge /> : null}
        {hasDiscount ? (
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
        ) : null}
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
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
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
);

interface DiscountBannerProps {
  visible: boolean;
  percentage: number | undefined;
  messageKey: string;
}

const PromotionalDiscountBanner = ({
  visible,
  percentage,
  messageKey,
}: DiscountBannerProps) => {
  if (!visible || percentage === undefined) {
    return null;
  }

  return (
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
        title={strings(messageKey, {
          percentage: percentage.toString(),
        })}
        titleProps={{ color: TextColor.TextDefault }}
      />
    </Box>
  );
};

interface KindDiscountBannerProps extends DiscountBannerProps {
  isVip: boolean;
  styles: FeesTooltipStyles;
}

const KindDiscountBanner = ({
  visible,
  isVip,
  percentage,
  messageKey,
  styles,
}: KindDiscountBannerProps) => {
  if (!visible || percentage === undefined) {
    return null;
  }

  return (
    <View style={styles.discountBanner}>
      {isVip ? <VipIcon name="VipIcon" width={14} height={14} /> : null}
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {strings(messageKey, {
          percentage: percentage.toString(),
        })}
      </Text>
    </View>
  );
};

interface BridgeFeeRowProps {
  text: string | undefined;
  styles: FeesTooltipStyles;
}

const BridgeFeeRow = ({ text, styles }: BridgeFeeRowProps) => {
  if (!text) {
    return null;
  }

  return (
    <View style={styles.feeRow}>
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {strings('perps.tooltips.fees.bridge_fee')}
      </Text>
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {text}
      </Text>
    </View>
  );
};

const getVisiblePerpsAllowance = (
  items: TradeAllowanceItem[],
  isMemberDiscount: boolean,
  benefitsPaused: boolean,
  status: MoneyAccountPlusBenefitsStatus,
): TradeAllowanceItem | undefined => {
  const perpsAllowance = items.find(
    (item) => item.id === TRADE_ALLOWANCE_IDS.PERPS,
  );
  const visible =
    isMemberDiscount &&
    !benefitsPaused &&
    (status === MoneyAccountPlusBenefitsStatus.Ready ||
      status === MoneyAccountPlusBenefitsStatus.Incomplete) &&
    perpsAllowance !== undefined;

  if (!visible) {
    return undefined;
  }

  return perpsAllowance;
};

interface OrangeAllowanceProps {
  allowanceItem: TradeAllowanceItem | undefined;
  resetsOn: string | undefined;
  styles: FeesTooltipStyles;
}

const OrangeAllowance = ({
  allowanceItem,
  resetsOn,
  styles,
}: OrangeAllowanceProps) => {
  if (!allowanceItem) {
    return null;
  }

  const remaining = Math.max(
    allowanceItem.allowance - getShownUsed(allowanceItem),
    0,
  );

  return (
    <>
      <View style={styles.feeRow}>
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {strings('perps.tooltips.fees.orange_allowance_left')}
        </Text>
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {strings('perps.tooltips.fees.allowance_remaining', {
            remaining: formatCurrencyAmount(remaining),
            total: formatCurrencyAmount(allowanceItem.allowance),
          })}
        </Text>
      </View>
      {resetsOn ? (
        <View style={styles.allowanceReset}>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('perps.tooltips.fees.resets_on', { date: resetsOn })}
          </Text>
        </View>
      ) : null}
    </>
  );
};

const FeesTooltipContent = ({ testID, data }: FeesTooltipContentProps) => {
  const { styles } = useStyles(createStyles, {});
  const { status, items, resetsOn, benefitsPaused } =
    useMoneyAccountPlusBenefits();
  const discountPercentage = data?.feeDiscountPercentage;
  const hasDiscount = isPositiveDiscount(discountPercentage);
  const isMemberDiscount = data?.feeDiscountKind === 'member';
  const isVipDiscount = hasDiscount && data?.feeDiscountKind === 'vip';
  const isPromotionalDiscount =
    hasDiscount && data?.feeDiscountKind === 'promotional';
  const discountMessage = data?.feeDiscountKind
    ? DISCOUNT_MESSAGE_BY_KIND[data.feeDiscountKind]
    : DISCOUNT_MESSAGE_BY_KIND.generic;
  const bridgeFeeAmount = data?.bridgeFee ?? 0;
  const bridgeFeeText =
    data?.bridgeFeeFormatted ?? formatFeeAmount(data?.bridgeFee);
  const memberFees = getMemberFeeModel(data, bridgeFeeAmount);
  const perpsAllowance = getVisiblePerpsAllowance(
    items,
    isMemberDiscount,
    benefitsPaused,
    status,
  );

  return (
    <View testID={testID}>
      <PromotionalDiscountBanner
        visible={isPromotionalDiscount}
        percentage={discountPercentage}
        messageKey={discountMessage}
      />
      <KindDiscountBanner
        visible={hasDiscount && !isPromotionalDiscount && !isMemberDiscount}
        isVip={isVipDiscount}
        percentage={discountPercentage}
        messageKey={discountMessage}
        styles={styles}
      />
      {isMemberDiscount ? (
        <MemberFeeRows model={memberFees} styles={styles} />
      ) : (
        <StandardFeeRows
          metamaskFee={formatFeeRate(data?.metamaskFeeRate)}
          originalFee={formatFeeRate(data?.originalMetamaskFeeRate)}
          providerFee={formatFeeRate(data?.protocolFeeRate)}
          hasDiscount={hasDiscount}
          isVipDiscount={isVipDiscount}
          isPromotionalDiscount={isPromotionalDiscount}
          styles={styles}
        />
      )}
      <BridgeFeeRow text={bridgeFeeText} styles={styles} />
      <OrangeAllowance
        allowanceItem={perpsAllowance}
        resetsOn={resetsOn}
        styles={styles}
      />
    </View>
  );
};

export default FeesTooltipContent;
