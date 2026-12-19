import React from 'react';
import { ScrollView } from '#app/components/UI/primitives/ScrollView';
import { EpicHuntSection } from '../components/EpicHuntSection';
import { JustOpenedSection } from '../components/JustOpenedSection';
import { GreatestHitsSection } from '../components/GreatestHitsSection';
import { PackCarousel } from '#app/features/Collectibles/components/packs/PackCarousel';
import { collectiblesTestIds } from '../Collectibles.testIds';

export function PopularView({
  isActive = true,
  headerInset = 0,
}: Readonly<{
  isActive?: boolean;
  headerInset?: number;
}>) {
  return (
    <ScrollView
      contentContainerClassName="gap-4 pb-6"
      contentContainerStyle={{ paddingTop: headerInset }}
      testID={collectiblesTestIds.popularView}
    >
      <PackCarousel />
      <EpicHuntSection />
      <JustOpenedSection isActive={isActive} />
      <GreatestHitsSection />
    </ScrollView>
  );
}
