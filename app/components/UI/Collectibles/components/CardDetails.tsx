import React from 'react';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  FontWeight,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { View } from '../../primitives/View';
import { rarityColors } from '../Collectibles.constants';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import { Slab } from './Slab';

type CardDetailsData = Pick<
  ApiCard,
  | 'name'
  | 'year'
  | 'set'
  | 'gradingCompany'
  | 'grade'
  | 'rarity'
  | 'insuredValue'
  | 'imageUrl'
  | 'thumbnailUrl'
  | 'backImageUrl'
  | 'backThumbnailUrl'
>;

function CardRarityGlow({ rarity }: { rarity: keyof typeof rarityColors }) {
  const { style } = useTailwind();
  const color = rarityColors[rarity];

  return (
    <Svg
      width="100%"
      height="100%"
      style={style('absolute inset-0')}
      pointerEvents="none"
    >
      <Defs>
        <RadialGradient id="slabGlow" cx="45%" cy="48%" rx="44%" ry="47%">
          <Stop offset="0" stopColor={color} stopOpacity={0.55} />
          <Stop offset="0.55" stopColor={color} stopOpacity={0.26} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#slabGlow)" />
    </Svg>
  );
}

interface CardStat {
  label: string;
  value?: string | null;
}

interface Props {
  stats: CardStat[];
}

export function CardStats({ stats }: Props) {
  return (
    <View className="mt-6 w-full flex-row">
      {stats.map(({ label, value }, index) => (
        <View
          key={label}
          className={`flex-1 items-center gap-1.5 px-1 ${index ? 'border-l border-border-muted' : ''}`}
        >
          <Text
            variant={TextVariant.BodyLg}
            fontWeight={FontWeight.Bold}
            className="text-center"
          >
            {value === '' ? '-' : (value ?? '-')}
          </Text>
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function CardDetails({ card }: { card: CardDetailsData }) {
  const { formatCurrency } = useFormatters();
  const hardware = getHardwareTier();
  const network = useNetworkTier();
  const prefersThumbnail = hardware === 'LOW' || network === 'SLOW_CELLULAR';
  const getImageUri = (full?: string | null, thumbnail?: string | null) => {
    if (network === 'NONE') return undefined;

    const [preferred, fallback] = prefersThumbnail
      ? [thumbnail, full]
      : [full, thumbnail];
    return (
      (preferred === '' ? undefined : preferred) ??
      (fallback === '' ? undefined : fallback) ??
      undefined
    );
  };
  const slabUri = getImageUri(card.imageUrl, card.thumbnailUrl);
  const backUri = getImageUri(card.backImageUrl, card.backThumbnailUrl);
  const name =
    (card.name === '' ? undefined : card.name) ??
    strings('collectibles.revealed_card.unnamed');
  const subtitle = [card.year, card.set].filter(Boolean).join(' ');
  const grading = [card.gradingCompany, card.grade].filter(Boolean).join(' ');
  const rarity = card.rarity
    ? strings(`collectibles.revealed_card.rarity.${card.rarity}`)
    : undefined;
  const marketValue =
    card.insuredValue == null
      ? undefined
      : formatCurrency(Number(card.insuredValue) / 1e6, 'USD');

  return (
    <View className="items-center">
      {card.rarity && <CardRarityGlow rarity={card.rarity} />}
      <View className="z-10 w-full items-center pb-4">
        <Slab
          key={JSON.stringify([slabUri, backUri])}
          uri={slabUri}
          backUri={backUri}
          name={name}
          allowMotion={hardware !== 'LOW'}
        />
      </View>
      <View className="items-center gap-1.5">
        <Text
          accessibilityRole="header"
          variant={TextVariant.HeadingMd}
          className="text-center"
        >
          {name}
        </Text>
        {subtitle ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {subtitle}
          </Text>
        ) : null}
        {grading || rarity ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {[grading, rarity].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      <CardStats
        stats={[
          {
            label: strings('collectibles.revealed_card.year'),
            value: card.year,
          },
          {
            label: strings('collectibles.revealed_card.market_value'),
            value: marketValue,
          },
          {
            label: strings('collectibles.revealed_card.grade'),
            value: grading,
          },
        ]}
      />
    </View>
  );
}

export function CardDetailsSkeleton() {
  return (
    <View
      className="items-center gap-4"
      testID={collectiblesTestIds.revealedCardSkeleton}
    >
      <Slab name="" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-16 w-full rounded-xl" />
    </View>
  );
}
