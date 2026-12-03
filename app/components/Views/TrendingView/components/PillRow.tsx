import React from 'react';
import { Pressable, ScrollView } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

export interface PillOption {
  key: string;
  name: string;
}

interface PillRowProps {
  pills: PillOption[];
  activeKey: string;
  onSelect: (key: string) => void;
  testIdPrefix?: string;
}

const PillRow: React.FC<PillRowProps> = ({
  pills,
  activeKey,
  onSelect,
  testIdPrefix = 'pill-row',
}) => {
  const tw = useTailwind();

  return (
    <Box>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        testID={`${testIdPrefix}-pills`}
        contentContainerStyle={tw.style('px-4 py-3')}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="gap-2"
        >
          {pills.map((pill) => {
            const isSelected = activeKey === pill.key;
            return (
              <Pressable
                key={pill.key}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => onSelect(pill.key)}
                testID={`${testIdPrefix}-pill-${pill.key}`}
                // Prototype: unselected pills get a 1px border.muted; padding
                // trimmed 1px so both states keep the same size.
                style={tw.style(
                  'rounded-full',
                  isSelected
                    ? // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
                      'bg-icon-default px-[12px] py-2'
                    : // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- prototype: 1px border.muted is inside the box, so padding is trimmed 1px to keep the footprint
                      'border border-muted bg-muted px-[11px] py-[7px]',
                )}
              >
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={
                    isSelected ? TextColor.InfoInverse : TextColor.TextDefault
                  }
                  testID={`${testIdPrefix}-pill-label-${pill.key}`}
                >
                  {pill.name}
                </Text>
              </Pressable>
            );
          })}
        </Box>
      </ScrollView>
    </Box>
  );
};

export default PillRow;
