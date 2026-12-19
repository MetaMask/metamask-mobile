import React, { useState, type RefObject } from 'react';
import {
  BottomSheetFooter,
  BottomSheetHeader,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';
import { priceLimits, priceRanges, type PriceRange } from '../../utils/price';
import { Sheet, type SheetRef } from '../Sheet';

interface Filters<Sort extends string> {
  priceRange: PriceRange;
  sort: Sort;
}

export interface FilterAndSortSheetProps<Sort extends string> {
  filters: Filters<Sort>;
  defaultSort: Sort;
  sortOptions: readonly Sort[];
  wrapSortOptions?: boolean;
  getSortLabel: (sort: Sort) => string;
  onChange: (filters: Filters<Sort>) => void;
}

interface Props<Sort extends string> extends FilterAndSortSheetProps<Sort> {
  ref: RefObject<SheetRef | null>;
}

export function FilterAndSortSheet<Sort extends string>({
  ref,
  onChange,
  ...props
}: Props<Sort>) {
  const closeFilters = () => ref.current?.dismiss();

  const applyFilters = (next: Filters<Sort>) => {
    onChange(next);
    closeFilters();
  };

  return (
    <Sheet ref={ref}>
      <FilterAndSortContent
        {...props}
        onApply={applyFilters}
        onClose={closeFilters}
      />
    </Sheet>
  );
}

interface ContentProps<Sort extends string>
  extends Omit<FilterAndSortSheetProps<Sort>, 'onChange'> {
  onApply: FilterAndSortSheetProps<Sort>['onChange'];
  onClose: () => void;
}

function FilterAndSortContent<Sort extends string>({
  filters,
  defaultSort,
  sortOptions,
  wrapSortOptions = false,
  getSortLabel,
  onApply,
  onClose,
}: ContentProps<Sort>) {
  const [draft, setDraft] = useState(filters);
  const sortRows = wrapSortOptions
    ? [sortOptions]
    : Array.from({ length: Math.ceil(sortOptions.length / 2) }, (_, index) =>
        sortOptions.slice(index * 2, index * 2 + 2),
      );
  const sortRowClassName = wrapSortOptions
    ? 'flex-row flex-wrap gap-2'
    : 'flex-row gap-2';
  const sortButtonClassName = wrapSortOptions ? 'grow px-3' : 'flex-1';

  return (
    <View className="gap-4 pb-4">
      <BottomSheetHeader
        onClose={onClose}
        closeButtonProps={{ accessibilityLabel: strings('navigation.close') }}
      >
        {strings('collectibles.filter_and_sort.title')}
      </BottomSheetHeader>

      <View className="gap-4 px-4">
        <View className="gap-2">
          <Text variant={TextVariant.HeadingSm}>
            {strings('collectibles.filter_and_sort.price')}
          </Text>
          <View className="flex-row flex-wrap justify-between gap-2">
            {priceRanges.map((priceRange) => (
              <Button
                key={priceRange}
                variant={
                  draft.priceRange === priceRange
                    ? ButtonVariant.Primary
                    : ButtonVariant.Secondary
                }
                size={ButtonSize.Sm}
                accessibilityState={{
                  selected: draft.priceRange === priceRange,
                }}
                onPress={() => setDraft({ ...draft, priceRange })}
              >
                {priceRange === 'all'
                  ? strings('collectibles.packs.all')
                  : strings(
                      `collectibles.filter_and_sort.price_range.${priceRange}`,
                      priceLimits,
                    )}
              </Button>
            ))}
          </View>
        </View>

        <View className="gap-2">
          <Text variant={TextVariant.HeadingSm}>
            {strings('collectibles.filter_and_sort.sort_by')}
          </Text>
          <View className="gap-2">
            {sortRows.map((row) => (
              <View key={row[0]} className={sortRowClassName}>
                {row.map((sort) => {
                  const isSelected = draft.sort === sort;

                  return (
                    <Button
                      key={sort}
                      variant={
                        isSelected
                          ? ButtonVariant.Primary
                          : ButtonVariant.Secondary
                      }
                      size={ButtonSize.Md}
                      accessibilityState={{ selected: isSelected }}
                      className={sortButtonClassName}
                      onPress={() => setDraft({ ...draft, sort })}
                    >
                      {getSortLabel(sort)}
                    </Button>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      </View>

      <BottomSheetFooter
        secondaryButtonProps={{
          children: strings('collectibles.filter_and_sort.clear'),
          isDisabled: draft.priceRange === 'all' && draft.sort === defaultSort,
          onPress: () => onApply({ priceRange: 'all', sort: defaultSort }),
        }}
        primaryButtonProps={{
          children: strings('collectibles.filter_and_sort.apply'),
          onPress: () => onApply(draft),
        }}
      />
    </View>
  );
}
