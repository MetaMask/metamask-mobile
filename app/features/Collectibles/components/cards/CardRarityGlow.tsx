import React from 'react';
import { Image } from '#app/components/UI/primitives/Image';
import { View } from '#app/components/UI/primitives/View';
import { rarityColors } from '#app/features/Collectibles/Collectibles.constants';
import rarityGlow from '#app/features/Collectibles/assets/rarity-glow.png';

type Rarity = keyof typeof rarityColors;

const glowClassNames = {
  corner: 'absolute left-[10%] top-[-50%] h-[120%] w-[150%] opacity-45',
  center: 'absolute left-[1%] top-[1%] h-[94%] w-[88%] opacity-55',
} as const;

interface Props {
  rarity: Rarity;
  variant?: keyof typeof glowClassNames;
}

export function CardRarityGlow({ rarity, variant = 'corner' }: Props) {
  return (
    <View className="absolute inset-0 overflow-hidden" pointerEvents="none">
      <Image
        source={rarityGlow}
        contentFit="fill"
        tintColor={rarityColors[rarity]}
        transition={0}
        className={glowClassNames[variant]}
      />
    </View>
  );
}
