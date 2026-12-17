import React, { type RefObject } from 'react';
import { BottomSheetHeader } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import type { Asset } from '@metamask/assets-controller';
import type { CaipAssetType } from '@metamask/utils';
import type { WalletPayToken } from '../../../selectors/payTokens';
import {
  Sheet,
  type SheetRef,
} from '#app/features/Collectibles/components/Sheet';
import { TokenPickerList } from './TokenPickerList';

interface Props {
  ref: RefObject<SheetRef | null>;
  tokens?: readonly WalletPayToken[];
  selectedAssetId?: CaipAssetType;
  onSelect: (token: Asset) => void;
}

export function PayWithSheet({
  ref,
  tokens,
  selectedAssetId,
  onSelect,
}: Props) {
  const close = () => ref.current?.dismiss();

  const handleSelect = (token: Asset) => {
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
        selectedAssetId={selectedAssetId}
        onSelect={handleSelect}
      />
    </Sheet>
  );
}
