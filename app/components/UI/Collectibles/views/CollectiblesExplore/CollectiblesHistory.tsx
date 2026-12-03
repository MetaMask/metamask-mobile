import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import { PackSearchFilters } from '../../components/CollectiblesDiscovery/PackSearchFilters';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import {
  Box,
  Text,
  TextVariant,
  TextColor,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { usePackPartnerAccount } from '../../providers/pack-partner/hooks/usePackPartnerAccount';
import { useCollectiblesWalletPacks } from '../../hooks/collectibles-api/useCollectiblesWalletPacks';
import { useCollectiblesPresentation } from '../../hooks/presentation/useCollectiblesPresentation';
import {
  type CollectiblesListFilters,
  type IndexedPack,
} from '../../services/clients/CollectiblesApi.types';
import { usdFromBaseUnits, formatUsd } from '../../utils/format';
import CardImage from '../../components/CardImage';
import RarityTag from '../../components/RarityTag';
import { DiscoveryCardDetail } from '../CollectiblesCard/DiscoveryCardDetail';
import { saleReceiptUsd } from '../../components/CollectiblesDiscovery/saleReceipt';

import { ExploreState } from './ExploreState';

const historyDate = (record: IndexedPack): string | undefined =>
  record.refund?.occurredAt ??
  record.buyback?.occurredAt ??
  record.opening?.occurredAt ??
  record.purchase?.occurredAt;

/** Server history includes previously sold cards and survives a device change. */
const CollectiblesHistory = ({
  salesOnly = false,
}: {
  salesOnly?: boolean;
}): React.ReactElement => {
  const tw = useTailwind();
  const [filters, setFilters] = useState<CollectiblesListFilters>({});
  const text = useDebouncedValue(filters.text?.trim());
  const request = {
    ...(text && { text }),
    ...(filters.category && { category: filters.category }),
  };
  const account = usePackPartnerAccount();
  const presentation = useCollectiblesPresentation();
  const history = useCollectiblesWalletPacks(
    {
      ...request,
      account: { namespace: 'solana', address: account?.address ?? '' },
      status: salesOnly ? 'bought_back' : undefined,
      limit: 20,
    },
    { enabled: Boolean(account) },
  );
  const [selected, setSelected] = useState<IndexedPack>();
  const records = history.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <PackSearchFilters filters={filters} onChange={setFilters} />
      <FlashList
        data={records}
        keyExtractor={(item) => item.packId}
        drawDistance={presentation.drawDistance}
        contentContainerStyle={tw.style('px-4 pb-6')}
        testID="collectibles-history-list"
        onEndReached={() => {
          if (history.hasNextPage && !history.isFetchingNextPage)
            void history.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          <ExploreState
            loading={history.isLoading}
            error={history.isError}
            onRetry={() => void history.refetch()}
            empty="no_history"
          />
        }
        renderItem={({ item }) => {
          const occurredAt = historyDate(item);
          const refundUsd = usdFromBaseUnits(item.refund?.amountUsd);
          return (
            <Pressable
              accessibilityRole="button"
              disabled={!item.card}
              onPress={() => item.card && setSelected(item)}
              testID={`collectibles-history-${item.packId}`}
            >
              <Box twClassName="flex-row items-center gap-3 py-3 border-b border-muted">
                <Box twClassName="w-10">
                  <CardImage
                    uri={item.card?.thumbnailUrl ?? undefined}
                    accessibilityLabel={item.card?.name ?? item.packName}
                    transparent
                  />
                </Box>
                <Box twClassName="flex-1" gap={1}>
                  <Box twClassName="flex-row items-center gap-2">
                    <Text
                      variant={TextVariant.BodySm}
                      numberOfLines={1}
                      twClassName="flex-1"
                    >
                      {item.card?.name ?? item.packName}
                    </Text>
                    {item.card?.rarity && (
                      <RarityTag rarity={item.card.rarity} />
                    )}
                  </Box>
                  {item.card && (
                    <Text
                      variant={TextVariant.BodyXs}
                      color={TextColor.TextAlternative}
                    >
                      {item.packName}
                    </Text>
                  )}
                  <Text
                    variant={TextVariant.BodyXs}
                    color={TextColor.TextAlternative}
                    testID={`collectibles-history-date-${item.packId}`}
                  >
                    {occurredAt
                      ? new Date(occurredAt).toLocaleString()
                      : strings('collectibles_discovery.pending')}
                    {item.status === 'bought_back' &&
                      ` · ${strings('collectibles.batch.sold')}`}
                    {item.status === 'refunded' &&
                      ` · ${strings('collectibles_discovery.status_refunded')}`}
                    {item.status === 'purchased' &&
                      ` · ${strings('collectibles_discovery.status_purchased')}`}
                  </Text>
                  {item.refund?.recipient && (
                    <Text
                      variant={TextVariant.BodyXs}
                      color={TextColor.TextAlternative}
                    >
                      {strings('collectibles_discovery.refunded_to', {
                        address: item.refund.recipient.address,
                      })}
                    </Text>
                  )}
                </Box>
                {refundUsd !== undefined && (
                  <Text variant={TextVariant.BodySm}>
                    {formatUsd(refundUsd)}
                  </Text>
                )}
                {salesOnly && saleReceiptUsd(item) !== null && (
                  <Text
                    variant={TextVariant.BodySm}
                    testID={`collectibles-sale-receipt-${item.packId}`}
                  >
                    {formatUsd(saleReceiptUsd(item) ?? 0)}
                  </Text>
                )}
              </Box>
            </Pressable>
          );
        }}
      />
      {selected?.card && (
        <DiscoveryCardDetail
          card={selected.card}
          onClose={() => setSelected(undefined)}
          sourcePackType={selected.packType}
          sourcePackName={selected.packName}
          saleReceipt={
            selected.status === 'bought_back'
              ? { amountUsd: saleReceiptUsd(selected) }
              : undefined
          }
        />
      )}
    </>
  );
};

export default CollectiblesHistory;
