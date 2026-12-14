import React, { useRef, useState } from 'react';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { collectiblesRoutes, type CollectiblesParamList } from '../routeNames';
import { gaugeRatioThresholds } from '../Collectibles.constants';
import type { EpicHuntPack } from '../types/packs';
import { useEpicHuntPacks } from '../hooks/useEpicHuntPacks';
import { useFormatters } from '../../../hooks/useFormatters';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import { Pressable } from '../../primitives/Pressable';
import {
  CollectiblesCarousel,
  CollectiblesCarouselEmpty,
  CollectiblesCarouselSkeleton,
} from './CollectiblesCarousel';
import { BuySheet } from '../routes/BuySheet';
import { EpicHuntInfoSheet } from './EpicHuntInfoSheet';
import { FlameCounter } from './FlameCounter';
import type { SheetRef } from './Sheet';
import { LandingSection } from './LandingSection';
import { PackTile } from './PackTile';
import { ErrorState } from './ErrorState';

function EpicHuntPackTile({
  pack,
  onOpenInfo,
  onPress,
  onBuyPress,
}: {
  pack: EpicHuntPack;
  onOpenInfo: () => void;
  onPress: () => void;
  onBuyPress: () => void;
}) {
  const { formatNumber } = useFormatters();
  const pullsOverAverageText = formatNumber(pack.pullsOverAverage, {
    signDisplay: 'exceptZero',
  });

  return (
    <PackTile
      pack={pack}
      badge={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings('collectibles.epic_hunt.gauge_label', {
            value: pullsOverAverageText,
          })}
          accessibilityHint={strings('collectibles.epic_hunt.info')}
          hitSlop={12}
          onPress={onOpenInfo}
        >
          <CapsuleGlass
            testID={collectiblesTestIds.epicHuntGauge(pack.code)}
            className="h-6 px-2"
          >
            <FlameCounter
              compact
              value={pack.ratio}
              displayText={pullsOverAverageText}
              thresholds={gaugeRatioThresholds}
            />
          </CapsuleGlass>
        </Pressable>
      }
      caption={pack.subtitle}
      onPress={onPress}
      onBuyPress={onBuyPress}
    />
  );
}

export function EpicHuntSection() {
  const { data: packs, isLoading, isUnavailable, refetch } = useEpicHuntPacks();

  const infoSheetRef = useRef<SheetRef>(null);
  const openInfo = () => infoSheetRef.current?.present();

  const navigation = useNavigation<NavigationProp<CollectiblesParamList>>();

  const buySheetRef = useRef<SheetRef>(null);
  const [buyPackType, setBuyPackType] = useState<string>();

  function openBuy(packType: string) {
    setBuyPackType(packType);
    buySheetRef.current?.present();
  }

  const renderItem = ({ item }: { item: EpicHuntPack }) => (
    <EpicHuntPackTile
      pack={item}
      onOpenInfo={openInfo}
      onPress={() =>
        navigation.navigate(collectiblesRoutes.packDetail, {
          packType: item.code,
        })
      }
      onBuyPress={() => openBuy(item.code)}
    />
  );

  return (
    <LandingSection
      name="epic-hunt"
      title={strings('collectibles.landing.epic_hunt')}
    >
      {packs.length ? (
        <CollectiblesCarousel packs={packs} renderItem={renderItem} />
      ) : isLoading ? (
        <CollectiblesCarouselSkeleton />
      ) : isUnavailable ? (
        <ErrorState onRetry={refetch} />
      ) : (
        <CollectiblesCarouselEmpty />
      )}

      <EpicHuntInfoSheet ref={infoSheetRef} />
      <BuySheet ref={buySheetRef} packType={buyPackType} />
    </LandingSection>
  );
}
