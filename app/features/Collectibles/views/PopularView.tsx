import React, { useCallback } from 'react';
import {
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { View } from '#app/components/UI/primitives/View';
import { EpicHuntSection } from '../components/EpicHuntSection';
import { JustOpenedSection } from '../components/JustOpenedSection';
import { GreatestHitsSection } from '../components/GreatestHitsSection';
import { PackCarousel } from '../components/PackCarousel';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { setTradeScrollOffset } from '#app/components/Nav/Main/HomeTabs/tradeScrollOffset';

export function PopularView({
  isActive = true,
}: Readonly<{
  isActive?: boolean;
}>): React.JSX.Element {
  const tw = useTailwind();

  // Report the Trade tab scroll offset so the floating pill nav hides on
  // scroll down and reveals on scroll up.
  const reportTradeScrollOffset = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      setTradeScrollOffset(event.nativeEvent.contentOffset.y);
    },
    [],
  );

  return (
    <ScrollView
      contentContainerStyle={tw.style('gap-4 pb-6 pt-4')}
      onScroll={reportTradeScrollOffset}
      scrollEventThrottle={16}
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
