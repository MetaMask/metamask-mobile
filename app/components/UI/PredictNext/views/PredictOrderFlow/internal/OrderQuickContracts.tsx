import BigNumber from 'bignumber.js';
import React from 'react';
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

import { PredictOrderFlowTestIds } from './PredictOrderFlow.testIds';

/** Quick-sell fractions of the held Position, floored to hundredths. */
const QUICK_CONTRACT_FRACTIONS = [
  { key: 'quarter', label: '25%', fraction: 0.25 },
  { key: 'half', label: '50%', fraction: 0.5 },
] as const;

interface OrderQuickContractsProps {
  /** The exact position size the chips are bounded by, in hundredths. */
  maxContracts: number;
  /** The smallest count a Cash Out can sign. */
  minimumContracts: BigNumber.Value;
  /** Sets the entered contract count to the pressed chip's count. */
  onSetContracts: (
    contracts: BigNumber,
    preset: 'quarter' | 'half' | 'max',
  ) => void;
  /** Disables chips while a quote is being submitted. */
  isDisabled?: boolean;
}

/**
 * The quick-sell chips beneath the contract entry: 25% and 50% of the held
 * Position, floored to hundredths of a contract, plus Max for the exact
 * position. Unlike the buy chips these set (not add to) the entered count. A
 * fraction chip that floors below the minimum, as on small positions, would
 * only trigger the minimum-count error, so it is disabled; Max always stays
 * available.
 */
export const OrderQuickContracts = ({
  maxContracts,
  minimumContracts,
  onSetContracts,
  isDisabled = false,
}: OrderQuickContractsProps) => (
  <Box className="flex-row gap-2">
    {QUICK_CONTRACT_FRACTIONS.map(({ key, label, fraction }) => {
      const contracts = new BigNumber(maxContracts)
        .times(fraction)
        .decimalPlaces(2, BigNumber.ROUND_FLOOR);
      return (
        <Button
          key={key}
          testID={PredictOrderFlowTestIds.QUICK_CONTRACT(key)}
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          isDisabled={
            isDisabled ||
            contracts.isZero() ||
            contracts.isLessThan(minimumContracts)
          }
          onPress={() => onSetContracts(contracts, key)}
          className="h-12 min-w-0 flex-1 rounded-full"
        >
          <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
            {label}
          </Text>
        </Button>
      );
    })}
    <Button
      testID={PredictOrderFlowTestIds.QUICK_CONTRACT('max')}
      variant={ButtonVariant.Secondary}
      size={ButtonSize.Lg}
      isDisabled={isDisabled}
      onPress={() => onSetContracts(new BigNumber(maxContracts), 'max')}
      className="h-12 min-w-0 flex-1 rounded-full"
    >
      <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
        {strings('predict_next.order_preview.max')}
      </Text>
    </Button>
  </Box>
);
