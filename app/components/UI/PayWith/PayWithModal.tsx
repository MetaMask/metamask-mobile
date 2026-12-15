import React, { type RefObject } from 'react';
import { BottomSheetHeader } from '@metamask/design-system-react-native';
import { Sheet, type SheetRef } from '../Collectibles/components/Sheet';
import { TokenPickerList, type PayWithOption } from './TokenPickerList';

interface Props {
  ref: RefObject<SheetRef | null>;
  title: string;
  options: readonly PayWithOption[];
  selectedOptionId: string | null;
  onSelect: (id: string) => void;
  onDismiss?: () => void;
  currency?: string;
}

export function PayWithModal({
  ref,
  title,
  options,
  selectedOptionId,
  onSelect,
  onDismiss,
  currency,
}: Props) {
  const close = () => ref.current?.dismiss();

  const handleSelect = (id: string) => {
    onSelect(id);
    close();
  };

  return (
    <Sheet ref={ref} onDismiss={onDismiss}>
      <BottomSheetHeader onClose={close}>{title}</BottomSheetHeader>

      <TokenPickerList
        currency={currency}
        options={options}
        selectedOptionId={selectedOptionId}
        onSelect={handleSelect}
      />
    </Sheet>
  );
}
