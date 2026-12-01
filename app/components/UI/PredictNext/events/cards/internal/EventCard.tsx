import React, { useState } from 'react';
import {
  Pressable as NativePressable,
  type PressableProps,
} from 'react-native';
import {
  AvatarBase,
  AvatarBaseSize,
  Box,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { Image as ExpoImage } from 'expo-image';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../../locales/i18n';
import { useTheme } from '../../../../../../util/theme';
import type {
  PredictEvent,
  PredictMarket,
  PredictOutcome,
} from '../../../types';
import {
  formatAskPricePercent,
  formatVolume,
  getAskPricePercent,
} from '../../shared/formatting';
import { isOutcomeTradeable } from '../../shared/tradeable';
import { OutcomeRow as SharedOutcomeRow } from '../../shared/ui';

export const EVENT_CARD_VISIBLE_MARKET_COUNT = 3;

interface RootProps {
  children: React.ReactNode;
  testID?: string;
  twClassName?: string;
}

const CARD_OUTLINE_CLASS_NAME = 'rounded-[20px] border border-muted';
const DEFAULT_CARD_SURFACE_CLASS_NAME = 'bg-elevated1';
const DEFAULT_CARD_LAYOUT_CLASS_NAME = 'gap-3 p-4 pt-3';

const Root = ({
  children,
  testID,
  twClassName = DEFAULT_CARD_LAYOUT_CLASS_NAME,
}: RootProps) => (
  <Box
    className={`${DEFAULT_CARD_SURFACE_CLASS_NAME} ${twClassName} ${CARD_OUTLINE_CLASS_NAME}`}
    testID={testID}
  >
    {children}
  </Box>
);

const Pressable = ({ children, ...props }: PressableProps) => (
  <NativePressable {...props}>{children}</NativePressable>
);

const Header = ({
  children,
  twClassName = 'flex-row items-center gap-3',
}: {
  children: React.ReactNode;
  twClassName?: string;
}) => <Box className={twClassName}>{children}</Box>;

const Title = ({
  children,
  numberOfLines = 2,
  twClassName = 'flex-1',
}: {
  children: React.ReactNode;
  numberOfLines?: number;
  twClassName?: string;
}) => (
  <Text
    variant={TextVariant.BodySm}
    fontWeight={FontWeight.Regular}
    color={TextColor.TextDefault}
    numberOfLines={numberOfLines}
    className={twClassName}
  >
    {children}
  </Text>
);

const Subtitle = ({
  children,
  testID,
}: {
  children: React.ReactNode;
  testID?: string;
}) => (
  <Text
    variant={TextVariant.BodyXs}
    fontWeight={FontWeight.Regular}
    color={TextColor.TextAlternative}
    numberOfLines={1}
    testID={testID}
  >
    {children}
  </Text>
);

const Body = ({
  children,
  twClassName,
}: {
  children: React.ReactNode;
  twClassName?: string;
}) => <Box className={twClassName}>{children}</Box>;

const Actions = ({ children }: { children: React.ReactNode }) => (
  <Box className="flex-row gap-2 pt-2">{children}</Box>
);

const Action = ({ children }: { children: React.ReactNode }) => (
  <Box className="min-w-0 flex-1">{children}</Box>
);

const Footer = ({ children, testID }: RootProps) => (
  <Box className="flex-row items-center justify-between" testID={testID}>
    {children}
  </Box>
);

const FooterLeading = ({ children }: { children: React.ReactNode }) => (
  <Box className="flex-1 flex-row items-center gap-3">{children}</Box>
);

const MetadataTag = ({
  children,
  testID,
}: {
  children: React.ReactNode;
  testID?: string;
}) => (
  <Tag severity={TagSeverity.Neutral} testID={testID}>
    <Text
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextAlternative}
    >
      {children}
    </Text>
  </Tag>
);

const Volume = ({ value, testID }: { value?: string; testID?: string }) => {
  const volume = formatVolume(value);

  return volume === undefined ? null : (
    <Text
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextAlternative}
      testID={testID}
    >
      ${volume} Vol
    </Text>
  );
};

const MoreMarkets = ({
  count,
  onPress,
  testID,
}: {
  count: number;
  onPress?: () => void;
  testID?: string;
}) =>
  count > 0 ? (
    <NativePressable
      accessibilityLabel={`+${count} more`}
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
    >
      <Box className="flex-row items-center">
        <Text
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
        >
          +{count} more
        </Text>
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Xs}
          color={IconColor.IconAlternative}
        />
      </Box>
    </NativePressable>
  ) : null;

/**
 * A card's top row: leading content on the left, trailing content on the
 * right, and a full-width dashed divider below. The row pads its own sides,
 * so render it in a Root without horizontal padding and the divider reaches
 * both card edges. Compose the sides from `HeaderRow.Title`, `HeaderRow.Meta`
 * or any other element.
 */
const HeaderRowRoot = ({
  children,
  testID,
}: {
  children: React.ReactNode;
  testID?: string;
}) => (
  <Box className="gap-3" testID={testID}>
    <Box
      className="flex-row items-center justify-between gap-3 px-4"
      testID={testID ? `${testID}-row` : undefined}
    >
      {children}
    </Box>
    {/* iOS draws a one-sided dashed border solid, so clip a dashed box to its top edge. */}
    <Box className="h-px overflow-hidden">
      <Box
        className="h-1 border border-dashed border-muted"
        testID={testID ? `${testID}-divider` : undefined}
      />
    </Box>
  </Box>
);

/**
 * Leading header text. It fills the row beside the Meta and never narrows
 * below 60% of it, so a long Meta truncates at 40% instead of squeezing the
 * Title away. Both sides truncate on one line.
 */
const HeaderRowTitle = ({
  children,
  testID,
}: {
  children: React.ReactNode;
  testID?: string;
}) => (
  <Text
    variant={TextVariant.BodySm}
    fontWeight={FontWeight.Bold}
    numberOfLines={1}
    className="min-w-[60%] flex-1"
    testID={testID}
  >
    {children}
  </Text>
);

/**
 * Trailing header text. It may shrink and truncates on one line, so it gives
 * way to a Title beside it and, without one, keeps its full width.
 */
const HeaderRowMeta = ({
  children,
  testID,
}: {
  children: React.ReactNode;
  testID?: string;
}) => (
  <Text
    variant={TextVariant.BodyXs}
    fontWeight={FontWeight.Medium}
    color={TextColor.TextAlternative}
    numberOfLines={1}
    className="shrink"
    testID={testID}
  >
    {children}
  </Text>
);

const HeaderRow = Object.assign(HeaderRowRoot, {
  Title: HeaderRowTitle,
  Meta: HeaderRowMeta,
});

interface OutcomeRowAvatarProps {
  imageUrl?: string;
  fallbackImageUrl?: string;
  testID?: string;
}

/**
 * Decorative row avatar. Falls back to `fallbackImageUrl` if `imageUrl` fails
 * to load, and renders nothing if every candidate fails so the row never shows
 * an empty circle.
 */
const OutcomeRowAvatar = ({
  imageUrl,
  fallbackImageUrl,
  testID,
}: OutcomeRowAvatarProps) => {
  const tw = useTailwind();
  const candidates = [imageUrl, fallbackImageUrl].filter(
    (url, index, list): url is string =>
      Boolean(url) && list.indexOf(url) === index,
  );
  const [candidateIndex, setCandidateIndex] = useState(0);
  const activeImageUrl = candidates[candidateIndex];

  if (!activeImageUrl) {
    return null;
  }

  return (
    <AvatarBase
      size={AvatarBaseSize.Lg}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID ? `${testID}-avatar` : undefined}
    >
      <ExpoImage
        source={activeImageUrl}
        style={tw.style('h-full w-full')}
        contentFit="cover"
        recyclingKey={activeImageUrl}
        accessible={false}
        onError={() => setCandidateIndex(candidateIndex + 1)}
        testID={testID ? `${testID}-avatar-image` : undefined}
      />
    </AvatarBase>
  );
};

interface OutcomeRowProps {
  event: PredictEvent;
  market: PredictMarket;
  outcome: PredictOutcome;
  label?: string;
  /** Avatar image; the row has no avatar when absent. */
  imageUrl?: string;
  /** Fallback avatar image shown when `imageUrl` fails to load. */
  fallbackImageUrl?: string;
  onOrder?: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
  ) => void;
  testID?: string;
}

/**
 * One Outcome on a feed card: an avatar when there is an image, the label over
 * a neutral quote bar, and a muted price pill that opens an Order.
 */
const OutcomeRow = ({
  event,
  market,
  outcome,
  label = outcome.label,
  imageUrl,
  fallbackImageUrl,
  onOrder,
  testID,
}: OutcomeRowProps) => {
  const { colors } = useTheme();
  const price = formatAskPricePercent(outcome.askPrice);

  return (
    <SharedOutcomeRow.Root>
      <Box className="min-w-0 flex-1 flex-row items-center gap-2">
        {imageUrl || fallbackImageUrl ? (
          <OutcomeRowAvatar
            key={`${imageUrl ?? ''}\0${fallbackImageUrl ?? ''}`}
            imageUrl={imageUrl}
            fallbackImageUrl={fallbackImageUrl}
            testID={testID}
          />
        ) : null}
        <SharedOutcomeRow.Label
          label={label}
          percent={getAskPricePercent(outcome.askPrice)}
          color={colors.icon.alternative}
          lineTestID={testID ? `${testID}-bar` : undefined}
          variant={TextVariant.BodySm}
        />
      </Box>
      <SharedOutcomeRow.Price
        price={price}
        color={colors.text.default}
        isDisabled={!onOrder || !isOutcomeTradeable(market, outcome)}
        onPress={() => onOrder?.(event, market, outcome)}
        accessibilityLabel={strings(
          'predict_next.event.standard_outcome_accessibility_label',
          {
            title: event.title,
            outcome: label,
            price: price ?? strings('predict.market_groups.price_unavailable'),
          },
        )}
        testID={testID}
      />
    </SharedOutcomeRow.Root>
  );
};

export const EventCard = {
  Root,
  Pressable,
  Header,
  Title,
  Subtitle,
  Body,
  Actions,
  Action,
  Footer,
  FooterLeading,
  MetadataTag,
  Volume,
  MoreMarkets,
  OutcomeRow,
  HeaderRow,
};
