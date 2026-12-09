import React from 'react';
import {
  FilterButton,
  FilterButtonGroup,
  IconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import type { PackCategory } from '../types/packs';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { packCategoryIcons } from '../Collectibles.constants';

const allChipId = 'all';
const categoryIconSize = 14;

interface Props {
  categories: PackCategory[];
  selectedId?: string;
  onSelect: (id?: string) => void;
}

export function PackCategoryFilter({
  categories,
  selectedId,
  onSelect,
}: Props) {
  const activeId = selectedId ?? allChipId;

  return (
    <FilterButtonGroup
      value={activeId}
      variant="secondary"
      onChange={(value) => onSelect(value === allChipId ? undefined : value)}
      accessibilityLabel={strings('collectibles.packs.categories')}
    >
      <FilterButton
        value={allChipId}
        accessibilityState={{ selected: activeId === allChipId }}
        startIconName={IconName.Category}
        testID={collectiblesTestIds.packsCategoryChip(allChipId)}
      >
        {strings('collectibles.packs.all')}
      </FilterButton>

      {categories.map((category) => {
        const CategoryIcon = packCategoryIcons[category.id];

        return (
          <FilterButton
            key={category.id}
            value={category.id}
            accessibilityState={{ selected: activeId === category.id }}
            startAccessory={
              CategoryIcon && (
                <CategoryIcon
                  name={category.id}
                  width={categoryIconSize}
                  height={categoryIconSize}
                />
              )
            }
            testID={collectiblesTestIds.packsCategoryChip(category.id)}
          >
            {category.name}
          </FilterButton>
        );
      })}
    </FilterButtonGroup>
  );
}
