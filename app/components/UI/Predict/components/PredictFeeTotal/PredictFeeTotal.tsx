import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React from 'react';
import { formatPrice } from '../../utils/format';

interface PredictFeeTotalProps {
  total: number;
  fontWeight: FontWeight;
}

const PredictFeeTotal = ({ total, fontWeight }: PredictFeeTotalProps) => (
  <Box className="flex-row items-center gap-2">
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={fontWeight}
      color={TextColor.TextDefault}
    >
      {formatPrice(total, { maximumDecimals: 2 })}
    </Text>
  </Box>
);

export default PredictFeeTotal;
