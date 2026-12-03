import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import { PackSearchFilters } from '../../components/CollectiblesDiscovery/PackSearchFilters';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, { useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import { useIsFocused } from '@react-navigation/native';
import {
  Box,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useCollectiblesPacks } from '../../hooks/collectibles-api/useCollectiblesPacks';
import { useCollectiblesPresentation } from '../../hooks/presentation/useCollectiblesPresentation';
import { DiscoveryCard } from '../../components/CollectiblesDiscovery/DiscoveryCard';
import { DiscoveryCardDetail } from '../CollectiblesCard/DiscoveryCardDetail';
import { ExploreState } from './ExploreState';
import type {
  CollectiblesListFilters,
  OpenedPack,
} from '../../services/clients/CollectiblesApi.types';

const openingCaption = (hit: OpenedPack) => {
  const address = hit.recipient?.address;
  return [
    strings('collectibles_discovery.opened_at', {
      date: new Date(hit.opening.occurredAt).toLocaleDateString(),
    }),
    address ? `${address.slice(0, 6)}…${address.slice(-4)}` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
};

/** Highest-value indexed openings; the card and its opening share one observation. */
export default function CollectiblesGreatestHits() {
  const tw = useTailwind();
  const [filters, setFilters] = useState<CollectiblesListFilters>({});
  const text = useDebouncedValue(filters.text?.trim());
  const request = {
    ...(text && { text }),
    ...(filters.category && { category: filters.category }),
  };
  const presentation = useCollectiblesPresentation();
  const focused = useIsFocused();
  const result = useCollectiblesPacks(
    { ...request, sort: 'insuredValue', order: 'desc', window: '7d' },
    { enabled: focused },
  );
  const [selected, setSelected] = useState<OpenedPack>();
  const unavailable = !presentation.online || result.isError;
  return (
    <>
      <PackSearchFilters filters={filters} onChange={setFilters} />
      <FlashList
        data={
          unavailable
            ? []
            : Array.isArray(result.data)
              ? result.data
              : (result.data?.items ?? [])
        }
        numColumns={2}
        keyExtractor={(hit) => hit.packId}
        drawDistance={presentation.drawDistance}
        contentContainerStyle={tw.style('px-2.5 pb-6')}
        testID="collectibles-greatest-hits-list"
        ListHeaderComponent={
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            twClassName="px-1.5 pb-4"
          >
            {strings('collectibles_discovery.highest_value')}
          </Text>
        }
        ListEmptyComponent={
          <ExploreState
            loading={!unavailable && result.isPending}
            error={unavailable}
            onRetry={
              presentation.online ? () => void result.refetch() : undefined
            }
          />
        }
        renderItem={({ item }) => (
          <Box twClassName="w-full px-1.5 pb-3">
            <DiscoveryCard
              card={item.card}
              reserveCaption
              onPress={() => setSelected(item)}
              caption={openingCaption(item)}
            />
          </Box>
        )}
      />
      {selected && (
        <DiscoveryCardDetail
          card={selected.card}
          sourcePackType={selected.packType}
          caption={openingCaption(selected)}
          onClose={() => setSelected(undefined)}
        />
      )}
    </>
  );
}
