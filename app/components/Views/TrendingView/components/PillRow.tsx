import React from 'react';
import { Pressable, ScrollView } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import CapsuleGlass, {
  getCapsuleGlassTextColor,
} from '../../../../component-library/components-temp/CapsuleGlass';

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
              <CapsuleGlass
                key={pill.key}
                isSelected={isSelected}
                className="h-9 px-0"
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => onSelect(pill.key)}
                  testID={`${testIdPrefix}-pill-${pill.key}`}
                  style={tw.style(
                    'h-9 flex-row items-center self-stretch overflow-hidden rounded-full px-3.5',
                  )}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={getCapsuleGlassTextColor(isSelected)}
                    testID={`${testIdPrefix}-pill-label-${pill.key}`}
                  >
                    {pill.name}
                  </Text>
                </Pressable>
              </CapsuleGlass>
            );
          })}
        </Box>
      </ScrollView>
    </Box>
  );
};

export default PillRow;
