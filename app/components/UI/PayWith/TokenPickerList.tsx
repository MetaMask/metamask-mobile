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

interface Props {
  tokens: readonly BridgeToken[];
  selectedToken: BridgeToken | null;
  onSelect: (token: BridgeToken) => void;
  // EVM: contract address; non-EVM: CAIP-19 asset ID (stored in BridgeToken.address)
  allowedMethods?: string[];
}

export function TokenPickerList({
  tokens,
  selectedToken,
  onSelect,
  allowedMethods,
}: Props) {
  const { formatCurrency, formatToken } = useFormatters();
  const displayTokens = allowedMethods
    ? tokens.filter((t) => allowedMethods.includes(t.address))
    : tokens;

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
