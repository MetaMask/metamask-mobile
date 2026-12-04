import React, { useRef } from 'react';
import { useLinkProps } from '@react-navigation/native';
import {
  ButtonIcon,
  ButtonIconSize,
  IconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { gaugeRatioThresholds } from '../Collectibles.constants';
import type { EpicHuntPack } from '../types/packs';
import { collectiblesRoutes, type CollectiblesParamList } from '../routeNames';
import { useEpicHuntPacks } from '../hooks/useEpicHuntPacks';
import { formatEpicHuntGaugeDisplay } from '../utils/epicOdds';
import { useFormatters } from '../../../hooks/useFormatters';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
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

function EpicHuntPackTile({ pack }: { pack: EpicHuntPack }) {
  const { formatNumber } = useFormatters();
  const buySheetLink = useLinkProps<CollectiblesParamList>({
    screen: collectiblesRoutes.buySheet,
    params: { packCode: pack.code, name: pack.name, priceUsd: pack.priceUsd },
  });

  return (
    <PackTile
      pack={pack}
      badge={
        <CapsuleGlass
          testID={collectiblesTestIds.epicHuntGauge(pack.code)}
          className="h-6 flex-row items-center gap-0.5 px-2"
        >
          <FlameCounter
            compact
            value={pack.ratio}
            display={formatEpicHuntGaugeDisplay(
              pack.pullsOverAverage,
              formatNumber,
            )}
            thresholds={gaugeRatioThresholds}
            accessibilityLabel={(formattedValue) =>
              strings('collectibles.epic_hunt.gauge_label', {
                value: formattedValue,
              })
            }
          />
        </CapsuleGlass>
      }
      caption={pack.subtitle}
      ctaLink={buySheetLink}
    />
  );
}

const renderItem = ({ item }: { item: EpicHuntPack }) => (
  <EpicHuntPackTile pack={item} />
);

export function EpicHuntSection() {
  const { data: packs, isPending } = useEpicHuntPacks();

  const infoSheetRef = useRef<SheetRef>(null);
  const openInfo = () => infoSheetRef.current?.present();

  return (
    <LandingSection
      name="epic-hunt"
      title={strings('collectibles.landing.epic_hunt')}
      titleAccessory={
        <ButtonIcon
          iconName={IconName.Info}
          size={ButtonIconSize.Sm}
          hitSlop={12}
          accessibilityLabel={strings('collectibles.epic_hunt.info')}
          onPress={openInfo}
          testID={collectiblesTestIds.epicHuntInfoButton}
        />
      }
    >
      {packs.length ? (
        <CollectiblesCarousel packs={packs} renderItem={renderItem} />
      ) : isPending ? (
        <CollectiblesCarouselSkeleton />
      ) : (
        <CollectiblesCarouselEmpty />
      )}

      <EpicHuntInfoSheet ref={infoSheetRef} />
    </LandingSection>
  );
}
