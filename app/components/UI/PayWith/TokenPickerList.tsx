/* oxlint-disable typescript/explicit-function-return-type */
import React, { type RefObject } from 'react';
import { ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import {
  ContentVariant,
  ListItemSelect,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { CaipAssetType } from '@metamask/utils';
import type { RootState } from '../../../reducers';
import {
  selectWalletPayTokens,
  type WalletPayToken,
} from '../../../selectors/payTokens';
import { TokenIconAdapter } from './TokenIconAdapter';
import { useFormatters } from '../../hooks/useFormatters';

interface Props {
  tokens?: readonly WalletPayToken[];
  selectedAssetId?: CaipAssetType;
  onSelect: (token: WalletPayToken) => void;
  allowedMethods?: readonly CaipAssetType[];
  scrollableRef?: RefObject<ScrollView | null>;
}

export function TokenPickerList({
  tokens,
  selectedAssetId,
  onSelect,
  allowedMethods,
  scrollableRef,
}: Props) {
  const { style } = useTailwind();
  const options = useSelector(
    (state: RootState) => tokens ?? selectWalletPayTokens(state),
  );
  const { formatToken } = useFormatters();
  const displayTokens = allowedMethods
    ? options.filter((token) => allowedMethods.includes(token.id))
    : options;

  return (
    <ScrollView ref={scrollableRef} style={style('flex-1')}>
      {displayTokens.map((token) => (
        <ListItemSelect
          key={token.id}
          isSelected={token.id === selectedAssetId}
          variant={ContentVariant.TwoLines}
          avatar={<TokenIconAdapter token={token} />}
          title={token.metadata.name}
          description={token.metadata.symbol}
          value={token.balanceInSelectedCurrency}
          subvalue={formatToken(
            Number(token.balance.amount),
            token.metadata.symbol,
          )}
          onPress={() => onSelect(token)}
        />
      ))}
    </ScrollView>
  );
}
