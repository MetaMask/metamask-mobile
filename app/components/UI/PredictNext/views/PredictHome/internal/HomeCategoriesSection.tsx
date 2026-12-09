import React, { useMemo } from 'react';
import { ScrollView, type LayoutChangeEvent } from 'react-native';
import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { PredictChip } from '../../../components/PredictChip';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import { getHomeCategoryIcon } from './homeCategories';

export interface HomeCategoryChip {
  id: string;
  label: string;
  /** The Feed Screen's catalog icon name, unchecked against the app's
   * icons. */
  icon?: string;
}

interface HomeCategoriesSectionProps {
  /** The chips to show, in display order. Renders nothing when empty. */
  categories: readonly HomeCategoryChip[];
  onSelect: (categoryId: string) => void;
  /** Reports the section's frame within the scroll content. */
  onLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * Splits the chips into two rows, the first taking half rounded up. A single
 * chip leaves the second row empty.
 */
export const splitHomeCategoryRows = <Chip,>(
  categories: readonly Chip[],
): [Chip[], Chip[]] => {
  const firstRowLength = Math.ceil(categories.length / 2);
  return [
    categories.slice(0, firstRowLength),
    categories.slice(firstRowLength),
  ];
};

/**
 * Home's Categories: one pill chip per Category with a leading icon and label,
 * in two rows that scroll horizontally together. The section spans the screen
 * edge to edge, so the rows start 16pt in and run off the right edge.
 */
const HomeCategoriesSectionComponent = ({
  categories,
  onSelect,
  onLayout,
}: HomeCategoriesSectionProps) => {
  const tw = useTailwind();
  const contentContainerStyle = useMemo(
    () => tw.style('flex-col gap-2 px-4'),
    [tw],
  );

  if (categories.length === 0) {
    return null;
  }

  const rows = splitHomeCategoryRows(categories).filter(
    (row) => row.length > 0,
  );

  return (
    <Box
      testID={PredictHomeTestIds.CATEGORIES}
      className="-mx-4"
      onLayout={onLayout}
    >
      <ScrollView
        testID={PredictHomeTestIds.CATEGORIES_LIST}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={contentContainerStyle}
      >
        {rows.map((row, rowIndex) => (
          <Box
            key={rowIndex}
            testID={PredictHomeTestIds.categoryRow(rowIndex)}
            className="flex-row gap-2"
          >
            {row.map(({ id, label, icon }) => (
              <PredictChip
                key={id}
                testID={PredictHomeTestIds.categoryChip(id)}
                label={label}
                icon={getHomeCategoryIcon(id, icon)}
                iconTestID={PredictHomeTestIds.categoryChipIcon(id)}
                onPress={() => onSelect(id)}
              />
            ))}
          </Box>
        ))}
      </ScrollView>
    </Box>
  );
};

export const HomeCategoriesSection = React.memo(HomeCategoriesSectionComponent);
HomeCategoriesSection.displayName = 'HomeCategoriesSection';
