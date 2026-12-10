import React, { useRef } from 'react';
import { useLinkProps } from '@react-navigation/native';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { gaugeRatioThresholds } from '../Collectibles.constants';
import type { EpicHuntPack } from '../types/packs';
import { collectiblesRoutes, type CollectiblesParamList } from '../routeNames';
import { useEpicHuntPacks } from '../hooks/useEpicHuntPacks';
import { useFormatters } from '../../../hooks/useFormatters';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { Pressable } from '../../primitives/Pressable';
import {
  CollectiblesCarousel,
  CollectiblesCarouselEmpty,
  CollectiblesCarouselSkeleton,
} from './CollectiblesCarousel';
import { EpicHuntInfoSheet } from './EpicHuntInfoSheet';
import { FlameCounter } from './FlameCounter';
import type { SheetRef } from './Sheet';
import { LandingSection } from './LandingSection';
import { PackTile } from './PackTile';

function EpicHuntPackTile({
  pack,
  onOpenInfo,
}: {
  pack: EpicHuntPack;
  onOpenInfo: () => void;
}) {
  const { formatNumber } = useFormatters();
  const buySheetLink = useLinkProps<CollectiblesParamList>({
    screen: collectiblesRoutes.buySheet,
    params: { packType: pack.code },
  });

  return (
    <PackTile
      pack={pack}
      badge={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings('collectibles.epic_hunt.info')}
          onPress={onOpenInfo}
          testID={collectiblesTestIds.epicHuntInfoButton}
        >
          <CapsuleGlass
            testID={collectiblesTestIds.epicHuntGauge(pack.code)}
            className="h-6 px-2"
          >
            <FlameCounter
              compact
              value={pack.ratio}
              displayText={formatNumber(pack.pullsOverAverage, {
                signDisplay: 'exceptZero',
              })}
              thresholds={gaugeRatioThresholds}
              accessibilityLabel={(formattedValue) =>
                strings('collectibles.epic_hunt.gauge_label', {
                  value: formattedValue,
                })
              }
            />
          </CapsuleGlass>
        </Pressable>
      }
      caption={pack.subtitle}
      ctaLink={buySheetLink}
    />
  );
}

export function EpicHuntSection() {
  const { data: packs, isLoading } = useEpicHuntPacks();

  const infoSheetRef = useRef<SheetRef>(null);
  const openInfo = () => infoSheetRef.current?.present();

  const renderItem = ({ item }: { item: EpicHuntPack }) => (
    <EpicHuntPackTile pack={item} onOpenInfo={openInfo} />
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
      ) : (
        <CollectiblesCarouselEmpty />
      )}

      <EpicHuntInfoSheet ref={infoSheetRef} />
    </LandingSection>
  );
}
