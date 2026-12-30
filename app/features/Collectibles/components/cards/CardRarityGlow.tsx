import React, { useId } from 'react';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { View } from '#app/components/UI/primitives/View';
import { rarityColors } from '#app/features/Collectibles/Collectibles.constants';

type Rarity = keyof typeof rarityColors;

const glowPresets = {
  corner: {
    cx: '85%',
    cy: '10%',
    rx: '75%',
    ry: '60%',
    stops: [
      { offset: '0', opacity: 0.45 },
      { offset: '0.5', opacity: 0.18 },
      { offset: '1', opacity: 0 },
    ],
  },
  center: {
    cx: '45%',
    cy: '48%',
    rx: '44%',
    ry: '47%',
    stops: [
      { offset: '0', opacity: 0.55 },
      { offset: '0.55', opacity: 0.26 },
      { offset: '1', opacity: 0 },
    ],
  },
} as const;

interface Props {
  rarity: Rarity;
  variant?: keyof typeof glowPresets;
}

export function CardRarityGlow({ rarity, variant = 'corner' }: Props) {
  const gradientId = useId();
  const color = rarityColors[rarity];
  const preset = glowPresets[variant];

  return (
    <View className="absolute inset-0" pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient
            id={gradientId}
            cx={preset.cx}
            cy={preset.cy}
            rx={preset.rx}
            ry={preset.ry}
          >
            {preset.stops.map((stop) => (
              <Stop
                key={stop.offset}
                offset={stop.offset}
                stopColor={color}
                stopOpacity={stop.opacity}
              />
            ))}
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
    </View>
  );
}
