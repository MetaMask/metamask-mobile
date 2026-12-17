import React, { useState } from 'react';
import {
  FilterButton,
  FilterButtonGroup,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { View } from '#app/components/UI/primitives/View';
import {
  getCollectiblesMockPurchaseMode,
  isCollectiblesDevOptionsEnabled,
  mockPurchaseModes,
  setCollectiblesMockPurchaseMode,
  type MockPurchaseMode,
} from '#app/components/UI/Collectibles/utils/mockPurchase';

const modeLabels: Record<MockPurchaseMode, string> = {
  off: 'Off',
  success: 'Success',
  failure: 'Failure',
};

export function CollectiblesDeveloperOptionsSection() {
  const [mode, setMode] = useState(getCollectiblesMockPurchaseMode);

  if (!isCollectiblesDevOptionsEnabled()) {
    return null;
  }

  function handleChange(value: string) {
    const next = mockPurchaseModes.find((option) => option === value);
    if (!next) {
      return;
    }

    setMode(next);
    setCollectiblesMockPurchaseMode(next).catch(() => undefined);
  }

  return (
    <View className="mt-4 gap-2">
      <Text color={TextColor.TextDefault} variant={TextVariant.HeadingLg}>
        Collectibles
      </Text>
      <Text color={TextColor.TextAlternative} variant={TextVariant.BodyMd}>
        Collectibles mock purchase
      </Text>
      <FilterButtonGroup
        value={mode}
        onChange={handleChange}
        className="w-full gap-2"
        accessibilityLabel="Collectibles mock purchase"
      >
        {mockPurchaseModes.map((option) => (
          <FilterButton
            key={option}
            value={option}
            className={
              mode === option
                ? undefined
                : (pressed) => (pressed ? 'bg-muted-pressed' : 'bg-muted')
            }
            accessibilityState={{ selected: mode === option }}
          >
            {modeLabels[option]}
          </FilterButton>
        ))}
      </FilterButtonGroup>
    </View>
  );
}
