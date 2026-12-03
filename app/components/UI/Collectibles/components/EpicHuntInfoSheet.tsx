import React, { type RefObject } from 'react';
import {
  BottomSheetHeader,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import {
  Sheet,
  type SheetRef,
} from '../../../../component-library/components-temp/Sheet/Sheet';
import { View } from '../../primitives/View';

interface Props {
  ref: RefObject<SheetRef | null>;
}

export function EpicHuntInfoSheet({ ref }: Props) {
  const dismiss = () => ref.current?.dismiss();

  return (
    <Sheet ref={ref} testID={collectiblesTestIds.epicHuntInfoSheet}>
      <BottomSheetHeader
        onClose={dismiss}
        closeButtonProps={{
          testID: collectiblesTestIds.epicHuntInfoClose,
        }}
      >
        {strings('collectibles.landing.epic_hunt')}
      </BottomSheetHeader>
      <View className="gap-4 px-4 pb-6">
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {strings('collectibles.epic_hunt.info_ranking')}
        </Text>
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {strings('collectibles.epic_hunt.info_gauge')}
        </Text>
        <Text variant={TextVariant.BodyMd}>
          {strings('collectibles.epic_hunt.info_independent')}
        </Text>
      </View>
    </Sheet>
  );
}
