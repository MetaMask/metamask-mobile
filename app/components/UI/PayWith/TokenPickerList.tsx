/* oxlint-disable typescript/explicit-function-return-type */
import React from 'react';
import { ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import {
  ContentVariant,
  ListItemSelect,
} from '@metamask/design-system-react-native';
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
}

export function TokenPickerList({
  tokens,
  selectedAssetId,
  onSelect,
  allowedMethods,
}: Props) {
  const options = useSelector(
    (state: RootState) => tokens ?? selectWalletPayTokens(state),
  );
  const { formatToken } = useFormatters();
  const displayTokens = allowedMethods
    ? options.filter((token) => allowedMethods.includes(token.id))
    : options;

  return (
    <ScrollView>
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
