import React from 'react';
import { FlashList } from '@shopify/flash-list';
import { SectionHeader } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { CollectiblesOpening } from '../types/collectibles';
import { useCollectiblesPacks } from '../hooks/collectibles-api/useCollectiblesPacks';
import { openingsFrom, recentOpeningsRequest } from '../utils/packOpenings';
import { View } from '../../primitives/View';
import { CardListItem, CardListItemSkeleton } from './CardListItem';
import { SectionMessage } from './SectionMessage';

const skeletonKeys = ['s1', 's2', 's3'];

const keyExtractor = (opening: CollectiblesOpening) => opening.packId;
const renderItem = ({ item }: { item: CollectiblesOpening }) => (
  <CardListItem card={item.card} className="w-36" />
);

function CardGap() {
  return <View className="w-4" />;
}

interface Props {
  packType: string;
}

export function JustOpenedSection({ packType }: Props) {
  const tw = useTailwind();

  const { data, isPending, isError, refetch } = useCollectiblesPacks(
    recentOpeningsRequest(packType),
  );

  const openings = openingsFrom(data);

  function retry() {
    void refetch();
  }

  return (
    <View testID={collectiblesTestIds.packDetailJustOpened}>
      <SectionHeader
        title={strings('collectibles.pack_detail.just_opened')}
        className="px-2"
      />
      {openings.length ? (
        <FlashList
          horizontal
          data={openings}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          ItemSeparatorComponent={CardGap}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={tw.style('px-2')}
        />
      ) : isPending ? (
        <View
          className="flex-row gap-4 overflow-hidden px-2"
          testID={collectiblesTestIds.packDetailJustOpenedSkeleton}
        >
          {skeletonKeys.map((key) => (
            <CardListItemSkeleton key={key} className="w-36" />
          ))}
        </View>
      ) : (
        <SectionMessage
          message={strings(
            isError
              ? 'collectibles.pack_detail.cards_error'
              : 'collectibles.pack_detail.no_cards',
          )}
          onRetry={isError ? retry : undefined}
        />
      )}
    </View>
  );
}
