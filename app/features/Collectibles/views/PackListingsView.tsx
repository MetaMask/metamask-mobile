import React, { useCallback, useRef, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import {
  ButtonIcon,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextFieldSearch,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { collectiblesRoutes, type CollectiblesParamList } from '../routeNames';
import type { ListedPack } from '../types/packs';
import { usePacksCatalog } from '../hooks/usePacksCatalog';
import { useAnnounce } from '../hooks/useAnnounce';
import { PackCategoryFilter } from '../components/PackCategoryFilter';
import { PackListingTile } from '../components/PackListingTile';
import { PackListingsSkeleton } from '../components/PackListingsSkeleton';
import { BuySheet } from '../routes/BuySheet';
import type { SheetRef } from '../components/Sheet';
import { setTradeScrollOffset } from '#app/components/Nav/Main/HomeTabs/tradeScrollOffset';

const keyExtractor = (pack: ListedPack) => pack.code;

export function PackListingsView() {
  const { packs, categories, isLoading } = usePacksCatalog();
  const navigation = useNavigation<NavigationProp<CollectiblesParamList>>();
  const buySheetRef = useRef<SheetRef>(null);
  const [buyPackType, setBuyPackType] = useState<string>();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>();
  const [searchQuery, setSearchQuery] = useState('');

  const activeCategoryId = categories.some(
    (category) => category.id === selectedCategoryId,
  )
    ? selectedCategoryId
    : undefined;

  const visiblePacks = activeCategoryId
    ? packs.filter((pack) => pack.categoryId === activeCategoryId)
    : packs;

  const isEmpty = !isLoading && !packs.length;

  useAnnounce(isEmpty, strings('collectibles.packs.empty'));

  function openBuySheet(pack: ListedPack) {
    setBuyPackType(pack.code);
    buySheetRef.current?.present();
  }

  function openPackDetail(pack: ListedPack) {
    navigation.navigate(collectiblesRoutes.packDetail, { packType: pack.code });
  }

  const renderItem = ({ item }: { item: ListedPack }) => (
    <View className="flex-1 px-2 pb-6">
      <PackListingTile
        pack={item}
        onPress={openPackDetail}
        onBuyPress={openBuySheet}
      />
    </View>
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      setTradeScrollOffset(event.nativeEvent.contentOffset.y);
    },
    [],
  );

  if (isLoading) {
    return <PackListingsSkeleton />;
  }

  if (isEmpty) {
    return (
      <View
        className="flex-1 items-center gap-2 px-6 py-10"
        testID={collectiblesTestIds.packsEmpty}
      >
        <Icon
          name={IconName.Info}
          size={IconSize.Xl}
          color={IconColor.IconAlternative}
        />
        <Text
          variant={TextVariant.HeadingSm}
          fontWeight={FontWeight.Bold}
          className="text-center"
        >
          {strings('collectibles.packs.empty')}
        </Text>
      </View>
    );
  }

  return (
    <View
      className="flex-1 gap-3 px-4 pt-2"
      testID={collectiblesTestIds.packsView}
    >
      <TextFieldSearch
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={strings('collectibles.packs.search_placeholder')}
        inputAccessibilityLabel={strings(
          'collectibles.packs.search_placeholder',
        )}
        onPressClearButton={() => setSearchQuery('')}
      />

      <View className="flex-row items-center gap-2">
        <PackCategoryFilter
          categories={categories}
          selectedId={activeCategoryId}
          onSelect={setSelectedCategoryId}
        />
        <ButtonIcon
          iconName={IconName.Customize}
          accessibilityLabel={`${strings('collectibles.packs.filter')}, ${strings('collectibles.packs.sort')}`}
          testID={collectiblesTestIds.packsFilterSortButton}
        />
      </View>

      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        testID={collectiblesTestIds.packsFilterSortLine}
      >
        {strings('collectibles.packs.filter_sort', {
          filter: strings('collectibles.packs.pack_count', {
            count: visiblePacks.length,
          }),
          sort: strings('collectibles.packs.lowest_price'),
        })}
      </Text>

      <FlashList
        data={visiblePacks}
        numColumns={2}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        testID={collectiblesTestIds.packsGrid}
      />

      <BuySheet ref={buySheetRef} packType={buyPackType} />
    </View>
  );
}
