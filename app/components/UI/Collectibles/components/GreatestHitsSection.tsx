import React from 'react';
import { FlashList } from '@shopify/flash-list';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import { greatestHitsOpenedPacksRequest } from '../Collectibles.constants';
import type { CollectiblesInventoryCard } from '../types/collectibles';
import { useOpenedPacks } from '../hooks/collectibles-api/useOpenedPacks';
import { openingsFrom } from '../utils/packOpenings';
import { View } from '../../primitives/View';
import { CollectiblesCarouselSkeleton, TileGap } from './CollectiblesCarousel';
import { CardTile } from './CardTile';
import { LandingSection } from './LandingSection';
import { packTileWidth } from './PackTile';

function keyExtractor(card: CollectiblesInventoryCard) {
  return card.cardId;
}

export function GreatestHitsSection() {
  const tw = useTailwind();

  const { data, isLoading } = useOpenedPacks(greatestHitsOpenedPacksRequest);
  const cards = openingsFrom(data).map(({ card }) => card);

  if (!cards.length && !isLoading) {
    return null;
  }

  const renderItem = ({ item }: { item: CollectiblesInventoryCard }) => (
    <View style={{ width: packTileWidth }}>
      <CardTile card={item} />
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
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={tw.style('px-4 pt-2')}
        />
      ) : (
        <CollectiblesCarouselSkeleton />
      )}
    </LandingSection>
  );
}
