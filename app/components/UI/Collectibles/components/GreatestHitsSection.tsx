import React from 'react';
import { useWindowDimensions } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import { collectiblesRoutes, type CollectiblesParamList } from '../routeNames';
import type { CollectiblesInventoryCard } from '../types/collectibles';
import { useGreatestHits } from '../hooks/useGreatestHits';
import { View } from '../../primitives/View';
import { CollectiblesCarouselSkeleton, TileGap } from './CollectiblesCarousel';
import { CardTile } from './CardTile';
import { LandingSection } from './LandingSection';

function keyExtractor(card: CollectiblesInventoryCard) {
  return card.cardId;
}

export function GreatestHitsSection() {
  const tw = useTailwind();

  const { width } = useWindowDimensions();
  const cardWidth = width * 0.52;

  const { data: cards, isLoading } = useGreatestHits();

  const navigation = useNavigation<NavigationProp<CollectiblesParamList>>();

  if (!cards.length && !isLoading) {
    return null;
  }

  const renderItem = ({ item }: { item: CollectiblesInventoryCard }) => (
    <View style={{ width: cardWidth }}>
      <CardTile
        card={item}
        onPress={() =>
          navigation.navigate(collectiblesRoutes.card, { cardId: item.cardId })
        }
      />
    </View>
  );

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
          snapToInterval={cardWidth + 16}
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={tw.style('px-4 pt-2')}
        />
      ) : (
        <CollectiblesCarouselSkeleton />
      )}
    </LandingSection>
  );
}
