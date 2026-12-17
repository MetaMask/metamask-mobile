/* oxlint-disable typescript/explicit-function-return-type */
import React from 'react';
import { Text, type TextProps } from '@metamask/design-system-react-native';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';

export function formatPackPrice(usdcBaseUnits: string | bigint) {
  return getFormatters().formatCurrency(
    usdFromBaseUnits(usdcBaseUnits.toString()),
    'USD',
    { maximumFractionDigits: 6 },
  );
}

export function PriceText({
  usdcBaseUnits,
  ...textProps
}: Omit<TextProps, 'children'> & {
  usdcBaseUnits: string | bigint;
}) {
  return <Text {...textProps}>{formatPackPrice(usdcBaseUnits)}</Text>;
}
