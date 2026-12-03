import React, { type RefObject } from 'react';
import { BottomSheetHeader } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import type { BridgeToken } from '../Bridge/types';
import {
  Sheet,
  type SheetRef,
} from '../../../component-library/components-temp/Sheet/Sheet';
import { TokenPickerList } from './TokenPickerList';

interface Props {
  ref: RefObject<SheetRef | null>;
  selectedToken: BridgeToken | null;
  onSelect: (token: BridgeToken) => void;
}

export function PayWithSheet({ ref, selectedToken, onSelect }: Props) {
  const onClose = () => ref.current?.dismiss();

  const handleSelect = (token: BridgeToken) => {
    onSelect(token);
    onClose();
  };

  return (
    <Sheet ref={ref}>
      <BottomSheetHeader onClose={onClose}>
        {strings('collectibles.buy_sheet.pay_with')}
      </BottomSheetHeader>

      <TokenPickerList selectedToken={selectedToken} onSelect={handleSelect} />
    </Sheet>
  );
}
