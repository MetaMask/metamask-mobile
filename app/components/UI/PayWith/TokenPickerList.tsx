import React from 'react';
import { ScrollView } from 'react-native-gesture-handler';
import {
  AvatarTokenSize,
  ContentVariant,
  ListItemSelect,
} from '@metamask/design-system-react-native';
import type { BridgeToken } from '../Bridge/types';
import QuickBuyTokenIcon from '../QuickBuy/components/QuickBuyTokenIcon';
import { useFormatters } from '../../hooks/useFormatters';
import { usePayWithTokens } from '../QuickBuy/hooks/usePayWithTokens';

interface PayMethod {
  chainId: string;
  address: string;
}

interface Props {
  selectedToken: BridgeToken | null;
  onSelect: (token: BridgeToken) => void;
  allowedMethods?: PayMethod[];
}

export function TokenPickerList({
  selectedToken,
  onSelect,
  allowedMethods,
}: Props) {
  const { options } = usePayWithTokens();
  const { formatCurrency, formatToken } = useFormatters();
  const displayTokens = allowedMethods
    ? options.filter((t) =>
        allowedMethods.some(
          (m) => m.chainId === t.chainId && m.address === t.address,
        ),
      )
    : options;

  return (
    <ScrollView>
      {displayTokens.map((token) => (
        <ListItemSelect
          key={`${token.chainId}-${token.address ?? token.symbol}`}
          isSelected={isSameToken(token, selectedToken)}
          variant={ContentVariant.TwoLines}
          avatar={<QuickBuyTokenIcon token={token} size={AvatarTokenSize.Md} />}
          title={token.name}
          description={token.symbol}
          value={
            token.tokenFiatAmount != null
              ? formatCurrency(token.tokenFiatAmount, 'USD')
              : undefined
          }
          subvalue={
            token.balance != null
              ? formatToken(parseFloat(token.balance), token.symbol)
              : undefined
          }
          onPress={() => onSelect(token)}
        />
      ))}
    </ScrollView>
  );
}

function isSameToken(a: BridgeToken, b: BridgeToken | null): boolean {
  if (!b) return false;
  return (
    a.chainId === b.chainId && a.symbol === b.symbol && a.address === b.address
  );
}
