import React, { type RefObject } from 'react';
import {
  BottomSheetHeader,
  Button,
  ButtonSize,
  ButtonVariant,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { View } from '../../primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { BuySheetView } from '../views/BuySheetView';
import { usePackType } from '../hooks/collectibles-api/usePackType';
import { Sheet, type SheetRef } from '../components/Sheet';

interface ContentProps {
  packType: string;
  onClose: (onDismissed?: () => void) => void;
}

function BuySheetContent({ packType, onClose }: ContentProps) {
  const { data: pack, isLoading, refetch } = usePackType(packType);

  if (pack) {
    return <BuySheetView pack={pack} onDismiss={onClose} />;
  }

  return (
    <>
      <BottomSheetHeader
        onClose={onClose}
        closeButtonProps={{ testID: collectiblesTestIds.buySheetClose }}
      />
      {isLoading ? (
        <View
          className="gap-4 px-4"
          testID={collectiblesTestIds.buySheetSkeleton}
        >
          <Skeleton className="h-12 w-1/2 self-center rounded-xl" />
          <Skeleton className="h-12 w-full rounded-full" />
        </View>
      ) : (
        <View className="gap-3 px-4">
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={() => {
              refetch().catch(() => undefined);
            }}
          >
            {strings('collectibles.buy_sheet.open_packs', { count: 1 })}
          </Button>
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            accessibilityRole="alert"
          >
            {strings('collectibles.buy_sheet.pack_unavailable')}
          </Text>
        </View>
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
