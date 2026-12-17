import React, { useCallback } from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { playSelection } from '../../../../../util/haptics';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';

export type HeadlineValueMode = 'price' | 'marketCap';

const ValueSegment = ({
  label,
  accessibilityLabel,
  isSelected,
  onPress,
  testID,
}: {
  label: string;
  /** Spoken name when the visible label is an abbreviation. */
  accessibilityLabel?: string;
  isSelected: boolean;
  onPress: () => void;
  testID: string;
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ selected: isSelected }}
    onPress={onPress}
    testID={testID}
  >
    <Box
      alignItems={BoxAlignItems.Center}
      className={`h-7 justify-center rounded-full px-3 ${isSelected ? 'bg-muted' : ''}`}
    >
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={isSelected ? TextColor.TextDefault : TextColor.TextAlternative}
      >
        {label}
      </Text>
    </Box>
  </Pressable>
);

export interface PositionSheetChartControlsProps {
  /** Spot sheets with a known market cap. Perps never show this. */
  showValueToggle: boolean;
  valueMode: HeadlineValueMode;
  onValueModeChange: (mode: HeadlineValueMode) => void;
}

const PositionSheetChartControls = ({
  showValueToggle,
  valueMode,
  onValueModeChange,
}: PositionSheetChartControlsProps) => {
  const handleValueMode = useCallback(
    (mode: HeadlineValueMode) => {
      playSelection()?.catch(() => undefined);
      onValueModeChange(mode);
    },
    [onValueModeChange],
  );

  if (!showValueToggle) {
    return null;
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="justify-end px-4 pb-6 pt-4"
      testID={PositionDetailsSheetSelectorsIDs.CHART_CONTROLS}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="rounded-full border border-border-muted p-0.5"
        testID={PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE}
      >
        <ValueSegment
          label={strings('social_leaderboard.position_sheet.price_toggle')}
          isSelected={valueMode === 'price'}
          onPress={() => handleValueMode('price')}
          testID={PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE_PRICE}
        />
        <ValueSegment
          label={strings('social_leaderboard.position_sheet.market_cap_toggle')}
          accessibilityLabel={strings(
            'social_leaderboard.position_sheet.market_cap_toggle_accessibility_label',
          )}
          isSelected={valueMode === 'marketCap'}
          onPress={() => handleValueMode('marketCap')}
          testID={PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE_MARKET_CAP}
        />
      </Box>
    </Box>
  );
};

export default PositionSheetChartControls;
