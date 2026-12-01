import React from 'react';
import { ScrollView } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import { View } from '../../primitives/View';
import { LandingSection } from '../components/LandingSection';
import { EpicHuntSection } from '../components/EpicHuntSection';
import { PackCarousel } from '../components/PackCarousel';
import { collectiblesTestIds } from '../Collectibles.testIds';

export function PopularView() {
  const tw = useTailwind();

  return (
    <ScrollView
      contentContainerStyle={tw.style('gap-4 pb-6 pt-4')}
      testID={collectiblesTestIds.popularView}
    >
      <View testID={collectiblesTestIds.landingHero}>
        <PackCarousel />
      </View>
      <LandingSection
        name="just-opened"
        title={strings('collectibles.landing.just_opened')}
      />
      <EpicHuntSection />
      <LandingSection
        name="greatest-hits"
        title={strings('collectibles.landing.greatest_hits')}
      />
    </ScrollView>
  );
}
