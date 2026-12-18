import React, { type RefObject } from 'react';
import {
  BottomSheetHeader,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { BuySheetView } from '../views/BuySheetView';
import { usePackType } from '../hooks/collectibles-api/usePackType';
import { Sheet, type SheetRef } from '../components/Sheet';

interface ContentProps {
  packType: string;
  onClose: (onDismissed?: () => void) => void;
}

function BuySheetContent({ packType, onClose }: ContentProps) {
  const { data: pack, isPending } = usePackType(packType);

  if (pack) {
    return <BuySheetView pack={pack} onDismiss={onClose} />;
  }

  return (
    <>
      <BottomSheetHeader
        onClose={onClose}
        closeButtonProps={{ accessibilityLabel: strings('navigation.close') }}
      />
      {isPending ? (
        <View
          className="gap-4 px-4"
          testID={collectiblesTestIds.buySheetSkeleton}
        >
          <Skeleton className="h-12 w-1/2 self-center rounded-xl" />
          <Skeleton className="h-12 w-full rounded-full" />
        </View>
      ) : (
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="px-4 text-center"
        >
          {strings('collectibles.buy_sheet.pack_unavailable')}
        </Text>
      )}
    </>
  );
}

interface Props {
  ref: RefObject<SheetRef | null>;
  packType?: string;
}

// Embedded at the call sites for now; planned to move to a route.
export function BuySheet({ ref, packType }: Props) {
  const close = (onDismissed?: () => void) => ref.current?.dismiss(onDismissed);

  return (
    <Sheet ref={ref}>
      {packType && (
        <BuySheetContent key={packType} packType={packType} onClose={close} />
      )}
    </Sheet>
  );
}
