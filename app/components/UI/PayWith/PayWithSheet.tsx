import React, { type RefObject } from 'react';
import { BottomSheetHeader } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import type { BridgeToken } from '../Bridge/types';
import { Sheet, type SheetRef } from '../Collectibles/components/Sheet';
import { TokenPickerList } from './TokenPickerList';

interface Props {
  ref: RefObject<SheetRef | null>;
  tokens: readonly BridgeToken[];
  selectedToken: BridgeToken | null;
  onSelect: (token: BridgeToken) => void;
}

export function PayWithSheet({ ref, tokens, selectedToken, onSelect }: Props) {
  const close = () => ref.current?.dismiss();

  const handleSelect = (token: BridgeToken) => {
    onSelect(token);
    close();
  };

  return (
    <Sheet ref={ref}>
      <BottomSheetHeader onClose={close}>
        {strings('collectibles.buy_sheet.pay_with')}
      </BottomSheetHeader>

      <TokenPickerList
        tokens={tokens}
        selectedToken={selectedToken}
        onSelect={handleSelect}
      />
    </Sheet>
  );
}
