import React, { useState } from 'react';
import {
  FilterButton,
  FilterButtonGroup,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import type { PackCategory } from '../types/packs';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { Image } from '../../primitives/Image';
import { getPackCategoryIcon } from '../constants/packCategoryIcons';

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
  const tw = useTailwind();
  const activeId = selectedId ?? allChipId;
  const [failedRemoteIconIds, setFailedRemoteIconIds] = useState(
    () => new Set<string>(),
  );

  const markRemoteIconFailed = (categoryId: string) => {
    setFailedRemoteIconIds((current) => {
      if (current.has(categoryId)) {
        return current;
      }
      const next = new Set(current);
      next.add(categoryId);
      return next;
    });
  };

  return (
    <FilterButtonGroup
      value={activeId}
      onChange={(value) => onSelect(value === allChipId ? undefined : value)}
      className="gap-2 px-4"
      style={tw.style('grow-0')}
      accessibilityLabel={strings('collectibles.packs.categories')}
    >
      <FilterButton
        value={allChipId}
        accessibilityState={{ selected: activeId === allChipId }}
        testID={collectiblesTestIds.packsCategoryChip(allChipId)}
      >
        {strings('collectibles.packs.all')}
      </FilterButton>

      {categories.map((category) => {
        const CategoryIcon = getPackCategoryIcon(category.id);
        const showRemoteIcon =
          category.iconUrl && !failedRemoteIconIds.has(category.id);

        return (
          <FilterButton
            key={category.id}
            value={category.id}
            accessibilityState={{ selected: activeId === category.id }}
            startAccessory={
              CategoryIcon ? (
                <CategoryIcon
                  width={categoryIconSize}
                  height={categoryIconSize}
                />
              ) : showRemoteIcon ? (
                <Image
                  source={{ uri: category.iconUrl }}
                  className="size-3.5"
                  onError={() => markRemoteIconFailed(category.id)}
                />
              ) : undefined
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
