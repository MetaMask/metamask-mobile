import React, { type RefObject } from 'react';
import {
  BottomSheetHeader,
  FontWeight,
  Text,
  TextColor,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';
import { useFormatters } from '#app/components/hooks/useFormatters';
import {
  Sheet,
  type SheetRef,
} from '#app/features/Collectibles/components/Sheet';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { rarityColors } from '#app/features/Collectibles/Collectibles.constants';
import { usdFromBaseUnits } from '#app/features/Collectibles/providers/pack-partner/utils/format';
import type {
  CataloguePack,
  CollectiblesRarity,
} from '#app/features/Collectibles/services/clients/CollectiblesApi.types';

const rarities: CollectiblesRarity[] = ['epic', 'rare', 'uncommon', 'common'];

interface Props {
  ref: RefObject<SheetRef | null>;
  pack?: CataloguePack;
}

export function PackOddsSheet({ ref, pack }: Props) {
  const { formatCurrency, formatNumber } = useFormatters();

  const odds = pack?.odds;
  const tierRanges = pack?.tierRanges;

  function close() {
    ref.current?.dismiss();
  }

  function formatUsd(baseUnits: string) {
    return formatCurrency(usdFromBaseUnits(baseUnits), 'USD', {
      maximumFractionDigits: 0,
    });
  }

  return (
    <Sheet ref={ref} testID={collectiblesTestIds.packOddsSheet}>
      <BottomSheetHeader
        onClose={close}
        closeButtonProps={{
          testID: collectiblesTestIds.packOddsClose,
          accessibilityLabel: strings('navigation.close'),
        }}
        textProps={{ accessibilityRole: 'header' }}
      >
        {strings('collectibles.pack_detail.odds_by_rarity')}
      </BottomSheetHeader>

      <View className="gap-6 px-4 pb-4 pt-2">
        {odds && tierRanges
          ? rarities
              .filter(
                (rarity) =>
                  odds[rarity] !== undefined &&
                  tierRanges[rarity] !== undefined,
              )
              .map((rarity) => (
                <View
                  key={rarity}
                  className="flex-row items-center justify-between"
                  testID={`${collectiblesTestIds.packOddsRow}-${rarity}`}
                >
                  <View className="flex-row items-center gap-2">
                    <View
                      className="size-2 rounded-full"
                      style={{ backgroundColor: rarityColors[rarity] }}
                    />
                    <Text>
                      {strings(`collectibles.revealed_card.rarity.${rarity}`)}
                    </Text>
                    <Text color={TextColor.TextAlternative}>
                      {'· ' +
                        formatNumber(odds[rarity], {
                          style: 'percent',
                          maximumFractionDigits: 2,
                        })}
                    </Text>
                  </View>
                  <Text fontWeight={FontWeight.Bold}>
                    {formatUsd(tierRanges[rarity].start) +
                      '–' +
                      formatUsd(tierRanges[rarity].end)}
                  </Text>
                </View>
              ))
          : null}
      </View>
    </Sheet>
  );
}
