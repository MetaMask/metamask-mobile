import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonBaseSize,
  FilterButton,
  SegmentedControl,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { PerpsProviderType } from '@metamask/perps-controller';
import PerpsProviderLogos from '../PerpsProviderLogos';
import { PERPS_EXCHANGE_LABELS } from '../../utils/perpsExchangeGroups';
import type { PerpsExchangeSelectorProps } from './PerpsExchangeSelector.types';

/** Venue-mark size inside a segment (design: 12px mark next to the label). */
const EXCHANGE_MARK_SIZE = 12;

/**
 * Segmented exchange picker for the close-all and cancel-all sheets. Each
 * segment carries the venue mark, its name and how many rows it scopes:
 * "Hyperliquid (2)" / "Lighter (4)". Callers render it only when more than one
 * exchange has rows.
 */
const PerpsExchangeSelector: React.FC<PerpsExchangeSelectorProps> = ({
  options,
  value,
  onChange,
  testID,
}) => (
  <SegmentedControl
    value={value}
    onChange={(next) => onChange(next as PerpsProviderType)}
    isFullWidth
    size={ButtonBaseSize.Sm}
    testID={testID}
  >
    {options.map(({ providerId, count }) => {
      const isSelected = providerId === value;
      return (
        <FilterButton
          key={providerId}
          value={providerId}
          onPress={() => onChange(providerId)}
          testID={`${testID}-option-${providerId}`}
          accessibilityRole="tab"
          accessibilityState={{ selected: isSelected }}
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={1}
          >
            <PerpsProviderLogos
              providerIds={[providerId]}
              size={EXCHANGE_MARK_SIZE}
              isDecorative
            />
            <Text
              variant={TextVariant.BodySm}
              color={
                isSelected ? TextColor.TextDefault : TextColor.TextAlternative
              }
              numberOfLines={1}
            >
              {`${PERPS_EXCHANGE_LABELS[providerId]} (${count})`}
            </Text>
          </Box>
        </FilterButton>
      );
    })}
  </SegmentedControl>
);

export default PerpsExchangeSelector;
