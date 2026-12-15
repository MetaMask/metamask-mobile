import React, { useRef, type RefObject } from 'react';
import { ScrollView, View } from 'react-native';
import { BottomSheetHeader } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../locales/i18n';
import type { Asset } from '@metamask/assets-controller';
import type { CaipAssetType } from '@metamask/utils';
import type { WalletPayToken } from '../../../selectors/payTokens';
import { Sheet, type SheetRef } from '../Collectibles/components/Sheet';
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
  const { style } = useTailwind();
  const scrollableRef = useRef<ScrollView>(null);
  const close = () => ref.current?.dismiss();

  const handleSelect = (token: Asset) => {
    onSelect(token);
    close();
  };

  return (
    <Sheet ref={ref} detents={[0.5, 1]} scrollableRef={scrollableRef}>
      <View style={style('flex-1')}>
        <BottomSheetHeader onClose={close}>
          {strings('collectibles.buy_sheet.pay_with')}
        </BottomSheetHeader>

        <TokenPickerList
          tokens={tokens}
          selectedAssetId={selectedAssetId}
          onSelect={handleSelect}
          scrollableRef={scrollableRef}
        />
      </View>
    </Sheet>
  );
}
