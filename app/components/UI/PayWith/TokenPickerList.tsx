import React from 'react';
import { ScrollView } from 'react-native';
import {
  AvatarTokenSize,
  ContentVariant,
  ListItemSelect,
} from '@metamask/design-system-react-native';
import type { BridgeToken } from '../Bridge/types';
import QuickBuyTokenIcon from '../QuickBuy/components/QuickBuyTokenIcon';
import { useFormatters } from '../../hooks/useFormatters';

export interface PayWithOption
  extends Pick<
    BridgeToken,
    | 'address'
    | 'balance'
    | 'chainId'
    | 'decimals'
    | 'image'
    | 'name'
    | 'symbol'
    | 'tokenFiatAmount'
  > {
  /** Stable within the supplied options and used to report the selection. */
  id: string;
  disabled?: boolean;
  disabledMessage?: string;
}

interface Props {
  options: readonly PayWithOption[];
  selectedOptionId: string | null;
  onSelect: (id: string) => void;
  currency?: string;
}

export function TokenPickerList({
  options,
  selectedOptionId,
  onSelect,
  currency = 'USD',
}: Props) {
  const { formatCurrency, formatToken } = useFormatters();

  return (
    <ScrollView>
      {options.map((token) => (
        <ListItemSelect
          key={token.id}
          disabled={token.disabled}
          isSelected={token.id === selectedOptionId}
          variant={ContentVariant.TwoLines}
          avatar={<QuickBuyTokenIcon token={token} size={AvatarTokenSize.Md} />}
          title={token.name}
          description={token.disabledMessage ?? token.symbol}
          value={
            token.tokenFiatAmount != null
              ? formatCurrency(token.tokenFiatAmount, currency)
              : undefined
          }
          subvalue={
            token.balance != null
              ? formatToken(parseFloat(token.balance), token.symbol)
              : undefined
          }
          onPress={() => onSelect(token.id)}
        />
      ))}
    </ScrollView>
  );
}
