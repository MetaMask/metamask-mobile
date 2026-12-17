import React, { useCallback, useMemo } from 'react';
import { strings } from '../../../../../../locales/i18n';
import type { TradeAllowanceItem } from '../../ProHub.constants';
import BenefitRow from '../BenefitRow';
import { MemberPricingOnTradesTestIds } from './MemberPricingOnTrades.testIds';
import {
  calculateProgressPercent,
  formatAvailableValue,
  formatTotalValue,
  formatUsedValue,
  getShownUsed,
  getUsed,
} from './TradeAllowanceRow.utils';

interface TradeAllowanceRowProps {
  item: TradeAllowanceItem;
  /** Opens the savings screen for this allowance. */
  onPress?: (id: TradeAllowanceItem['id']) => void;
  /**
   * True when member pricing is paused. The row shows usage only, such as
   * `0 of 1 trades used`, because no trade is available while it is paused.
   */
  benefitsPaused?: boolean;
}

const TradeAllowanceRow = ({
  item,
  onPress,
  benefitsPaused = false,
}: TradeAllowanceRowProps) => {
  const progressPercent = useMemo(() => calculateProgressPercent(item), [item]);
  const label = strings(`pro_hub.member_pricing.${item.id}.label`);
  // A paused plan has no available trades, so it shows usage even when it is 0.
  const showUsage = benefitsPaused || getUsed(item) > 0;
  const handlePress = useCallback(() => onPress?.(item.id), [item.id, onPress]);

  return (
    <BenefitRow
      title={label}
      progressPercent={progressPercent}
      used={showUsage ? formatUsedValue(item) : formatAvailableValue(item)}
      total={showUsage ? formatTotalValue(item) : undefined}
      onPress={onPress ? handlePress : undefined}
      linkTestID={MemberPricingOnTradesTestIds.ROW_LINK(item.id)}
      accessibilityRange={{ max: item.allowance, now: getShownUsed(item) }}
      testID={MemberPricingOnTradesTestIds.ROW(item.id)}
      progressTestID={MemberPricingOnTradesTestIds.PROGRESS(item.id)}
      progressFillTestID={MemberPricingOnTradesTestIds.PROGRESS_FILL(item.id)}
      usedTestID={MemberPricingOnTradesTestIds.VALUE(item.id)}
    />
  );
};

export default TradeAllowanceRow;
