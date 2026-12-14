import React, { useRef, useState } from 'react';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { strings } from '../../../../../locales/i18n';
import { collectiblesRoutes, type CollectiblesParamList } from '../routeNames';
import type { HomePack } from '../types/packs';
import { useGreatestHitsPacks } from '../hooks/useGreatestHitsPacks';
import {
  CollectiblesCarousel,
  CollectiblesCarouselSkeleton,
} from './CollectiblesCarousel';
import { BuySheet } from '../routes/BuySheet';
import type { SheetRef } from './Sheet';
import { LandingSection } from './LandingSection';
import { PackTile } from './PackTile';

export function GreatestHitsSection() {
  const { data: packs, isLoading } = useGreatestHitsPacks();

  const navigation = useNavigation<NavigationProp<CollectiblesParamList>>();

  const buySheetRef = useRef<SheetRef>(null);
  const [buyPackType, setBuyPackType] = useState<string>();

  function openBuy(packType: string) {
    setBuyPackType(packType);
    buySheetRef.current?.present();
  }

  if (!packs.length && !isLoading) {
    return null;
  }

  const renderItem = ({ item }: { item: HomePack }) => (
    <PackTile
      pack={item}
      caption={item.subtitle}
      onPress={() =>
        navigation.navigate(collectiblesRoutes.packDetail, {
          packType: item.code,
        })
      }
      onBuyPress={() => openBuy(item.code)}
    />
  );

  return (
    <LandingSection
      name="greatest-hits"
      title={strings('collectibles.landing.greatest_hits')}
    >
      {packs.length ? (
        <CollectiblesCarousel packs={packs} renderItem={renderItem} />
      ) : (
        <CollectiblesCarouselSkeleton />
      )}

      <BuySheet ref={buySheetRef} packType={buyPackType} />
    </LandingSection>
  );
}
