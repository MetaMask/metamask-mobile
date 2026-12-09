import React, { useRef } from 'react';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import {
  BottomSheet,
  BottomSheetHeader,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { View } from '../../primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { BuySheetView } from '../views/BuySheetView';
import { useCollectiblesPackType } from '../hooks/collectibles-api/useCollectiblesPackType';
import { USDC_DECIMALS } from '../providers/pack-partner/constants/packPartner';
import { collectiblesRoutes, type BuySheetParams } from '../routeNames';

interface Props {
  isPending: boolean;
  onDismiss: () => void;
}

function BuySheetPlaceholder({ isPending, onDismiss }: Props) {
  const sheetRef = useRef<BottomSheetRef>(null);

  return (
    <BottomSheet ref={sheetRef} goBack={onDismiss}>
      <BottomSheetHeader
        onClose={() => sheetRef.current?.onCloseBottomSheet()}
        closeButtonProps={{ testID: collectiblesTestIds.buySheetClose }}
      />
      {isPending ? (
        <View
          className="gap-4 px-4 pb-4"
          testID={collectiblesTestIds.buySheetSkeleton}
        >
          <Skeleton className="h-12 w-1/2 self-center rounded-xl" />
          <Skeleton className="h-12 w-full rounded-full" />
        </View>
      ) : (
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="px-4 pb-4 text-center"
        >
          {strings('collectibles.buy_sheet.pack_unavailable')}
        </Text>
      )}
    </BottomSheet>
  );
}

export function BuySheet() {
  const navigation = useNavigation();
  const { packType } =
    useRoute<
      RouteProp<
        Record<typeof collectiblesRoutes.buySheet, BuySheetParams>,
        typeof collectiblesRoutes.buySheet
      >
    >().params;
  const { data: pack, isPending } = useCollectiblesPackType(packType);
  const handleDismiss = () => navigation.goBack();

  return pack ? (
    <BuySheetView
      name={pack.name}
      priceUsd={Number(pack.price) / 10 ** USDC_DECIMALS}
      buybackPercent={pack.instantBuybackPercent}
      onDismiss={handleDismiss}
    />
  ) : (
    <BuySheetPlaceholder isPending={isPending} onDismiss={handleDismiss} />
  );
}
