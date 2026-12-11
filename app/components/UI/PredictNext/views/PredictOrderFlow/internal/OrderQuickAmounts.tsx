import React from 'react';
import BigNumber from 'bignumber.js';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { formatUsd } from '../../../utils/formatUsd';
import type { PredictAmount } from '../../../types';

import { PredictOrderFlowTestIds } from './PredictOrderFlow.testIds';

/** Quick-buy dollar amounts. Max is kept apart: it is enabled whenever the
 * whole balance meets the minimum. */
const QUICK_AMOUNTS = [
  { key: '10', amount: 10 },
  { key: '25', amount: 25 },
  { key: '50', amount: 50 },
] as const;

/** The whole balance floored to whole cents, so Max never asks for more than
 * the balance holds. */
const wholeCents = (balance: PredictAmount): BigNumber =>
  new BigNumber(balance).decimalPlaces(2, BigNumber.ROUND_DOWN);

interface OrderQuickAmountsProps {
  /** The available Predictions balance Max sets. Absent while it loads, which
   * disables Max. The dollar chips never wait for it. */
  balance?: PredictAmount;
  /** The smallest quotable amount: Max is disabled while the whole balance is
   * below it. */
  minimumAmount: number;
  /** Sets the entered amount to the pressed dollar chip's value. */
  onSetAmount: (amount: BigNumber, preset: '10' | '25' | '50') => void;
  /** Sets the entered amount to the whole balance. The amount is the
   * maximum spend fees included, so the quote's debit fits within it. */
  onMax: () => void;
  /** Disables chips while a quote is being submitted. */
  isDisabled?: boolean;
}

/**
 * The quick-buy chips beneath the amount: $10, $25 and $50, plus Max. Like the
 * quick-sell chips they set (not add to) the entered amount. A dollar chip is
 * only disabled with the rest of the sheet: a value above the balance goes to
 * the quote, which answers with insufficient balance. Max sets the whole
 * balance, so it is disabled while that balance is unknown or below the
 * minimum amount.
 */
export const OrderQuickAmounts = ({
  balance,
  minimumAmount,
  onSetAmount,
  onMax,
  isDisabled = false,
}: OrderQuickAmountsProps) => {
  const isMaxBelowMinimum =
    balance === undefined || wholeCents(balance).lt(minimumAmount);

  return (
    <Box className="flex-row gap-2">
      {QUICK_AMOUNTS.map(({ key, amount }) => (
        <Button
          key={key}
          testID={PredictOrderFlowTestIds.QUICK_AMOUNT(key)}
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          isDisabled={isDisabled}
          onPress={() => onSetAmount(new BigNumber(amount), key)}
          className="h-12 min-w-0 flex-1 rounded-full"
        >
          <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
            {formatUsd(amount, 0)}
          </Text>
        </Button>
      ))}
      <Button
        testID={PredictOrderFlowTestIds.QUICK_AMOUNT('max')}
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Lg}
        isDisabled={isDisabled || isMaxBelowMinimum}
        onPress={onMax}
        className="h-12 min-w-0 flex-1 rounded-full"
      >
        <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
          {strings('predict_next.order_preview.max')}
        </Text>
      </Button>
    </Box>
  );
};
