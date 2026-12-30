import React, { type RefObject } from 'react';
import {
  BottomSheetFooter,
  BottomSheetHeader,
  Box,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { PackOddsContent } from '#app/features/Collectibles/components/packs/PackOddsContent';
import {
  Sheet,
  type SheetRef,
} from '#app/features/Collectibles/components/Sheet';

interface Props {
  ref: RefObject<SheetRef | null>;
}

export function EpicHuntInfoSheet({ ref }: Props) {
  const close = () => ref.current?.dismiss();

  return (
    <Sheet
      ref={ref}
      testID={collectiblesTestIds.epicHuntInfoSheet}
      className="gap-4"
    >
      <BottomSheetHeader onClose={close}>
        {strings('collectibles.epic_hunt.how_it_works')}
      </BottomSheetHeader>

      <Box className="px-4">
        <PackOddsContent />
      </Box>

      <BottomSheetFooter
        primaryButtonProps={{
          onPress: close,
          children: strings('collectibles.epic_hunt.got_it'),
        }}
      />
    </Sheet>
  );
}
