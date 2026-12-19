import React, { useRef, useState } from 'react';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { strings } from '../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import {
  collectiblesRoutes,
  type CollectiblesParamList,
} from '#app/features/Collectibles/navigation';
import { gaugeRatioThresholds } from '../Collectibles.constants';
import type { EpicHuntPack } from '../types/packs';
import { useEpicHuntPacks } from '../hooks/useEpicHuntPacks';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { Pressable } from '#app/components/UI/primitives/Pressable';
import { View } from '#app/components/UI/primitives/View';
import {
  CollectiblesCarousel,
  CollectiblesCarouselEmpty,
  CollectiblesCarouselSkeleton,
} from './CollectiblesCarousel';
import { BuySheet } from '../routes/BuySheet';
import { EpicHuntInfoSheet } from './EpicHuntInfoSheet';
import { FlameCounter } from './FlameCounter';
import type { SheetRef } from './Sheet';
import { LandingSection } from './LandingSection';
import { PackTile } from '#app/features/Collectibles/components/packs/PackTile';

function EpicHuntPackTile({
  pack,
  onOpenInfo,
  onPress,
  onBuyPress,
}: {
  pack: EpicHuntPack;
  onOpenInfo: () => void;
  onPress: () => void;
  onBuyPress: () => void;
}) {
  const { formatNumber } = useFormatters();
  const pullsOverAverageText = formatNumber(pack.pullsOverAverage, {
    signDisplay: 'exceptZero',
  });

  return (
    <PackTile
      pack={pack}
      badge={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings('collectibles.epic_hunt.gauge_label', {
            value: pullsOverAverageText,
          })}
          accessibilityHint={strings('collectibles.epic_hunt.info')}
          hitSlop={12}
          onPress={onOpenInfo}
        >
          <View
            testID={collectiblesTestIds.epicHuntGauge(pack.code)}
            className="h-6 flex-row items-center overflow-hidden rounded-full border border-muted bg-background-muted px-2"
          >
            <FlameCounter
              compact
              value={pack.ratio}
              displayText={pullsOverAverageText}
              thresholds={gaugeRatioThresholds}
            />
          </View>
        </Pressable>
      }
      caption={pack.subtitle}
      onPress={onPress}
      onBuyPress={onBuyPress}
    />
  );
}

export function EpicHuntSection() {
  const { data: packs, isLoading } = useEpicHuntPacks();

  const infoSheetRef = useRef<SheetRef>(null);
  const openInfo = () => infoSheetRef.current?.present();

  const navigation = useNavigation<NavigationProp<CollectiblesParamList>>();

  const buySheetRef = useRef<SheetRef>(null);
  const [buyPackType, setBuyPackType] = useState<string>();

  function openBuy(packType: string) {
    setBuyPackType(packType);
    buySheetRef.current?.present();
  }

  const renderItem = ({ item }: { item: EpicHuntPack }) => (
    <EpicHuntPackTile
      pack={item}
      onOpenInfo={openInfo}
      onPress={() =>
        navigation.navigate(collectiblesRoutes.packDetail, {
          packType: item.code,
        })
      }
      onBuyPress={() => openBuy(item.code)}
    />
  );

  return (
    <LandingSection title={strings('collectibles.landing.epic_hunt')}>
      {packs.length ? (
        <CollectiblesCarousel packs={packs} renderItem={renderItem} />
      ) : isLoading ? (
        <CollectiblesCarouselSkeleton />
      ) : (
        <CollectiblesCarouselEmpty />
      )}

      <EpicHuntInfoSheet ref={infoSheetRef} />
      <BuySheet ref={buySheetRef} packType={buyPackType} />
    </LandingSection>
  );
}
