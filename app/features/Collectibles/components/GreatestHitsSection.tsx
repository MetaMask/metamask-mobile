import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/routeNames';
import { strings } from '../../../../locales/i18n';
import type { CollectiblesInventoryCard } from '../types/collectibles';
import { useCollectiblesPacks } from '../hooks/collectibles-api/useCollectiblesPacks';
import { openingsFrom } from '../utils/packOpenings';
import { FlashList } from '#app/components/UI/primitives/FlashList';
import { View } from '#app/components/UI/primitives/View';
import { CollectiblesCarouselSkeleton, TileGap } from './CollectiblesCarousel';
import { CardTile } from '#app/features/Collectibles/components/cards/CardTile';
import { LandingSection } from './LandingSection';
import { packTileWidth } from '#app/features/Collectibles/components/packs/PackTile';

function keyExtractor(card: CollectiblesInventoryCard) {
  return card.cardId;
}

export function GreatestHitsSection() {
  const { navigate } =
    useNavigation<NativeStackNavigationProp<CollectiblesStackParamList>>();
  const { data, isLoading } = useCollectiblesPacks({
    sort: 'insuredValue',
    order: 'desc',
    window: '30d',
    limit: 10,
  });

  const cards = openingsFrom(data)
    .map(({ card }) => card)
    .filter(
      (card, index, all) =>
        all.findIndex(({ cardId }) => cardId === card.cardId) === index,
    );

  if (!cards.length && !isLoading) {
    return null;
  }

  function renderItem({ item }: { item: CollectiblesInventoryCard }) {
    return (
      <View style={{ width: packTileWidth }}>
        <CardTile
          card={item}
          onPress={() =>
            navigate(collectiblesRoutes.cardDetails, {
              cardId: item.cardId,
            })
          }
        />
      </View>
    );
  }

  return (
    <LandingSection
      name="greatest-hits"
      title={strings('collectibles.landing.greatest_hits')}
    >
      {cards.length ? (
        <FlashList
          horizontal
          data={cards}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          ItemSeparatorComponent={TileGap}
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="px-4 pt-2"
        />
      ) : (
        <CollectiblesCarouselSkeleton />
      )}
    </LandingSection>
  );
}
