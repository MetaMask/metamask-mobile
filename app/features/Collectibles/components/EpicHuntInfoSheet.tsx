import React, { type RefObject } from 'react';
import {
  BottomSheetFooter,
  BottomSheetHeader,
  Box,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { EpicHuntInfoContent } from '#app/features/Collectibles/components/EpicHuntInfoContent';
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
    <Sheet ref={ref} testID={collectiblesTestIds.epicHuntInfoSheet}>
      <BottomSheetHeader
        onClose={close}
        closeButtonProps={{
          testID: collectiblesTestIds.epicHuntInfoClose,
        }}
      >
        {strings('collectibles.epic_hunt.how_it_works')}
      </BottomSheetHeader>

      <Box className="mb-4 px-4">
        <EpicHuntInfoContent />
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
