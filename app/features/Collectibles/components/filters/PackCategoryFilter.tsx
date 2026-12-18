import React from 'react';
import { SvgUri } from 'react-native-svg';
import {
  FilterButton,
  FilterButtonGroup,
  IconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import type { PackCategory } from '../../types/packs';
import { collectiblesTestIds } from '../../Collectibles.testIds';

const allChipId = 'all';
const categoryIconSize = 14;
const style = { flex: 1, minWidth: 0 };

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
      style={style}
      keyboardShouldPersistTaps="handled"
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

      {categories.map(({ id, name, iconUrl }) => (
        <FilterButton
          key={id}
          value={id}
          accessibilityState={{ selected: activeId === id }}
          startAccessory={
            iconUrl ? (
              <SvgUri
                key={iconUrl}
                uri={iconUrl}
                width={categoryIconSize}
                height={categoryIconSize}
              />
            ) : undefined
          }
          testID={collectiblesTestIds.packsCategoryChip(id)}
        >
          {name}
        </FilterButton>
      ))}
    </FilterButtonGroup>
  );
}
