import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import React, { useMemo, useRef, useState } from 'react';
import {
  useIsFocused,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  Box,
  Button,
  ButtonVariant,
  FilterButton,
  FilterButtonGroup,
  FilterButtonSize,
  HeaderStandard,
  Text,
  TextColor,
  TextFieldSearch,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import type {
  CollectiblesSearchScope,
  CollectiblesStackParamList,
} from '../../types/navigation';
import PackCard from '../../components/PackCard';
import PackCardSkeleton from '../../components/PackCard/PackCardSkeleton';
import { CollectiblesPacksTestIds } from '../../Collectibles.testIds';
import PackPurchaseSheet from '../../components/PackPurchaseSheet';
import { DiscoveryCard } from '../../components/CollectiblesDiscovery/DiscoveryCard';
import { DiscoveryCardDetail } from '../CollectiblesCard/DiscoveryCardDetail';
import { useAvailableCollectiblesPackTypes } from '../../hooks/presentation/useAvailableCollectiblesPackTypes';
import { useOwnedCollectiblesCards } from '../../hooks/presentation/useOwnedCollectiblesCards';
import { useUsdcBalance } from '../../providers/pack-partner/hooks/useUsdcBalance';
import type {
  CollectiblesPack,
  CollectiblesInventoryCard,
  CollectiblesWalletAccount,
} from '../../types/collectibles';
import { useCollectiblesPresentation } from '../../hooks/presentation/useCollectiblesPresentation';
import { type CataloguePack } from '../../services/clients/CollectiblesApi.types';
import { COLLECTIBLES_SEARCH_MAX_LENGTH } from '../../services/clients/CollectiblesApi.constants';
import {
  filterPacks,
  matchesSearch,
} from '../CollectiblesHome/discoveryFilters';
import {
  pairItems,
  searchCards,
  type SearchCard,
} from './CollectiblesSearch.utils';
import { useKnownPublicCards } from './useKnownPublicCards';

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type SearchRow =
  | { kind: 'heading'; id: string; label: string; count: number }
  | { kind: 'packs'; id: string; items: CataloguePack[] }
  | { kind: 'cards'; id: string; items: SearchCard[] };

/** Search the API's pack catalogue and card data already available on this device. */
export default function CollectiblesSearch() {
  const tw = useTailwind();
  const { bottom } = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<CollectiblesStackParamList>>();
  const { params } =
    useRoute<RouteProp<CollectiblesStackParamList, 'CollectiblesSearch'>>();
  const focused = useIsFocused();
  const presentation = useCollectiblesPresentation();
  const listRef = useRef<FlashListRef<SearchRow>>(null);
  const [query, setQuery] = useState(params?.query ?? '');
  const text = useDebouncedValue(query);
  const [scope, setScope] = useState<CollectiblesSearchScope>(
    params?.scope ?? 'all',
  );
  const [selectedCard, setSelectedCard] = useState<CollectiblesInventoryCard>();
  const [purchase, setPurchase] = useState<{
    pack: CollectiblesPack;
    account: CollectiblesWalletAccount;
  }>();
  const { packs, isLoading } = useAvailableCollectiblesPackTypes(
    { sort: 'price', category: params?.category, text },
    { enabled: focused && !(params?.ownedOnly && scope === 'cards') },
  );
  const { cards, account } = useOwnedCollectiblesCards({ enabled: focused });
  const balance = useUsdcBalance(purchase?.pack.assetId, purchase?.account.id);
  if (
    purchase &&
    (purchase.account.id !== account?.id ||
      purchase.account.address !== account?.address)
  ) {
    setPurchase(undefined);
  }
  const visiblePacks = useMemo(
    () =>
      filterPacks(packs, {
        query,
        range: 'all',
      }),
    [packs, query],
  );
  const { cards: knownPublicCards, openingsByCardId } = useKnownPublicCards();
  const ownedOnly = scope === 'cards' && params?.ownedOnly;
  const visibleCards = ownedOnly
    ? cards
        .filter(
          (card) =>
            (!params?.category || card.categoryId === params.category) &&
            matchesSearch(card.name ?? '', query),
        )
        .map((card) => ({ card, owned: true }))
    : searchCards(
        params?.category
          ? cards.filter((card) => card.categoryId === params.category)
          : cards,
        params?.category ? [] : knownPublicCards,
        query,
      );
  const rows: SearchRow[] = [];
  if (scope !== 'cards' && visiblePacks.length) {
    rows.push({
      kind: 'heading',
      id: 'packs',
      label: strings('collectibles.tabs.packs'),
      count: visiblePacks.length,
    });
    pairItems(visiblePacks).forEach((items) =>
      rows.push({ kind: 'packs', id: `packs-${items[0].external_id}`, items }),
    );
  }
  if (scope !== 'packs' && visibleCards.length) {
    rows.push({
      kind: 'heading',
      id: 'cards',
      label: strings('collectibles_discovery.search_cards_tab'),
      count: visibleCards.length,
    });
    pairItems(visibleCards).forEach((items) =>
      rows.push({ kind: 'cards', id: `cards-${items[0].card.cardId}`, items }),
    );
  }
  const openPack = (pack: CollectiblesPack) =>
    navigation.navigate(Routes.COLLECTIBLES.PACK, {
      packCode: pack.external_id,
    });
  const updateQuery = (value: string) => {
    setQuery(value);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };
  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={tw.style('flex-1 bg-default')}
      testID="collectibles-search"
    >
      <HeaderStandard
        includesTopInset
        title={strings('collectibles_discovery.search')}
        onBack={() => navigation.goBack()}
      />
      <Box paddingHorizontal={4} gap={3} paddingBottom={3}>
        <TextFieldSearch
          value={query}
          onChangeText={updateQuery}
          onPressClearButton={() => updateQuery('')}
          autoFocus
          placeholder={strings('collectibles_discovery.search_packs_cards')}
          inputAccessibilityLabel={strings(
            'collectibles_discovery.search_packs_cards',
          )}
          testID="collectibles-search-input"
          inputProps={{
            testID: 'collectibles-search-input',
            maxLength: COLLECTIBLES_SEARCH_MAX_LENGTH,
          }}
        />
        <FilterButtonGroup
          value={scope}
          onChange={(value) => {
            if (value === 'all' || value === 'packs' || value === 'cards')
              setScope(value);
            listRef.current?.scrollToOffset({ offset: 0, animated: false });
          }}
        >
          {(['all', 'packs', 'cards'] as const).map((value) => (
            <FilterButton
              key={value}
              value={value}
              size={FilterButtonSize.Sm}
              testID={`collectibles-search-scope-${value}`}
            >
              {strings(
                value === 'all'
                  ? 'collectibles_discovery.search_all'
                  : value === 'packs'
                    ? 'collectibles.tabs.packs'
                    : 'collectibles_discovery.search_cards_tab',
              )}
            </FilterButton>
          ))}
        </FilterButtonGroup>
      </Box>
      <FlashList<SearchRow>
        ref={listRef}
        data={rows}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        drawDistance={presentation.drawDistance}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={tw.style('px-4', {
          paddingBottom: Math.max(16, bottom),
        })}
        ListEmptyComponent={
          isLoading && scope !== 'cards' ? (
            <Box
              twClassName="flex-row gap-3"
              testID={CollectiblesPacksTestIds.SKELETON}
            >
              {[0, 1].map((index) => (
                <Box key={index} twClassName="flex-1">
                  <PackCardSkeleton withPurchase />
                </Box>
              ))}
            </Box>
          ) : (
            <Box gap={3} paddingVertical={8}>
              <Text variant={TextVariant.HeadingSm} twClassName="text-center">
                {query
                  ? strings('collectibles_discovery.search_no_results', {
                      query,
                    })
                  : strings('collectibles_discovery.no_results')}
              </Text>
              <Text color={TextColor.TextAlternative} twClassName="text-center">
                {strings('collectibles_discovery.search_try_again')}
              </Text>
              {query && (
                <Button
                  variant={ButtonVariant.Secondary}
                  onPress={() => updateQuery('')}
                >
                  {strings('collectibles_discovery.clear_search')}
                </Button>
              )}
            </Box>
          )
        }
        renderItem={({ item }) =>
          item.kind === 'heading' ? (
            <Text variant={TextVariant.HeadingSm} twClassName="pt-3 pb-4">
              {item.label} ({item.count})
            </Text>
          ) : (
            <Box twClassName="flex-row gap-3 pb-4">
              {item.kind === 'packs'
                ? item.items.map((pack) => (
                    <Box key={pack.external_id} twClassName="flex-1">
                      <PackCard
                        pack={pack}
                        variant="compact"
                        onOpen={openPack}
                        openedLast7d={pack.openedCount}
                        onBuy={(selected) =>
                          account
                            ? setPurchase({ pack: selected, account })
                            : openPack(selected)
                        }
                      />
                    </Box>
                  ))
                : item.items.map(({ card, owned }) => (
                    <Box key={card.cardId} twClassName="flex-1">
                      <DiscoveryCard
                        card={card}
                        reserveCaption
                        caption={
                          owned
                            ? strings('collectibles_discovery.owned')
                            : undefined
                        }
                        onPress={() =>
                          owned
                            ? navigation.navigate(Routes.COLLECTIBLES.CARD, {
                                cardId: card.cardId,
                              })
                            : setSelectedCard(card)
                        }
                      />
                    </Box>
                  ))}
              {item.items.length === 1 && <Box twClassName="flex-1" />}
            </Box>
          )
        }
      />
      {selectedCard && (
        <DiscoveryCardDetail
          card={selectedCard}
          opening={openingsByCardId.get(selectedCard.cardId)}
          sourcePackType={openingsByCardId.get(selectedCard.cardId)?.packType}
          onClose={() => setSelectedCard(undefined)}
        />
      )}
      {purchase && (
        <PackPurchaseSheet
          pack={purchase.pack}
          account={purchase.account}
          balance={balance.baseUnits}
          onClose={() => setPurchase(undefined)}
          onPurchased={(memo, options) => {
            setPurchase(undefined);
            navigation.navigate(Routes.COLLECTIBLES.REVEAL, {
              memo,
              ...options,
            });
          }}
        />
      )}
    </SafeAreaView>
  );
}
