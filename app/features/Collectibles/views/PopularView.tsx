import React from 'react';
import { ScrollView } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { View } from '#app/components/UI/primitives/View';
import { EpicHuntSection } from '../components/EpicHuntSection';
import { JustOpenedSection } from '../components/JustOpenedSection';
import { GreatestHitsSection } from '../components/GreatestHitsSection';
import { PackCarousel } from '#app/features/Collectibles/components/packs/PackCarousel';
import { collectiblesTestIds } from '../Collectibles.testIds';

export function PopularView({
  isActive = true,
}: Readonly<{
  isActive?: boolean;
}>): React.JSX.Element {
  const tw = useTailwind();

  return (
    <ScrollView
      contentContainerStyle={tw.style('gap-4 pb-6 pt-4')}
      testID={collectiblesTestIds.popularView}
    >
      <View testID={collectiblesTestIds.landingHero}>
        <PackCarousel />
      </View>
      <EpicHuntSection />
      <JustOpenedSection isActive={isActive} />
      <GreatestHitsSection />
    </ScrollView>
  );
}
