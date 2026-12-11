import React, { type RefObject } from 'react';
import BottomSheetHeaderGlass from '../../../component-library/components-temp/BottomSheetHeaderGlass';
import { strings } from '../../../../locales/i18n';
import type { BridgeToken } from '../Bridge/types';
import { Sheet, type SheetRef } from '../Collectibles/components/Sheet';
import { TokenPickerList } from './TokenPickerList';

interface Props {
  ref: RefObject<SheetRef | null>;
  selectedToken: BridgeToken | null;
  onSelect: (token: BridgeToken) => void;
}

export function PayWithSheet({ ref, selectedToken, onSelect }: Props) {
  const close = () => ref.current?.dismiss();

  const handleSelect = (token: BridgeToken) => {
    onSelect(token);
    close();
  };

  return (
    <Sheet ref={ref}>
      <BottomSheetHeaderGlass onClose={close}>
        {strings('collectibles.buy_sheet.pay_with')}
      </BottomSheetHeaderGlass>

      <TokenPickerList selectedToken={selectedToken} onSelect={handleSelect} />
    </Sheet>
  );
}
