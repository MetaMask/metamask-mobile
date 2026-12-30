import React, { useRef } from 'react';
import { Keyboard } from 'react-native';
import {
  ButtonIcon,
  IconColor,
  IconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import {
  FilterAndSortSheet,
  type FilterAndSortSheetProps,
} from './FilterAndSortSheet';
import type { SheetRef } from '../Sheet';

export function FilterAndSortControl<Sort extends string>(
  sheetProps: FilterAndSortSheetProps<Sort>,
) {
  const sheetRef = useRef<SheetRef>(null);
  const { filters, defaultSort } = sheetProps;
  const isActive = filters.priceRange !== 'all' || filters.sort !== defaultSort;

  const openFilters = () => {
    Keyboard.dismiss();
    sheetRef.current?.present();
  };

  return (
    <>
      <ButtonIcon
        iconName={IconName.Customize}
        iconProps={{
          color: isActive ? IconColor.IconInverse : IconColor.IconAlternative,
        }}
        className={isActive ? 'bg-icon-default' : undefined}
        accessibilityLabel={strings('collectibles.filter_and_sort.title')}
        accessibilityState={{ selected: isActive }}
        onPress={openFilters}
      />

      <FilterAndSortSheet ref={sheetRef} {...sheetProps} />
    </>
  );
}
