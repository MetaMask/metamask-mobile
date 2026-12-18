import React, { useState } from 'react';
import {
  Pressable as NativePressable,
  type PressableProps,
  StyleSheet,
  type ViewProps,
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
  parseAskPrice,
} from '../../shared/formatting';
import { isOutcomeTradeable } from '../../shared/tradeable';
import { OutcomeRow as SharedOutcomeRow } from '../../shared/ui';
import { EventCardTestIds } from '../EventCard.testIds';

export const EVENT_CARD_VISIBLE_MARKET_COUNT = 3;

interface RootProps {
  children: React.ReactNode;
  testID?: string;
  background?: { onPress: () => void; testID: string };
  /** Additional Tailwind classes for the card body layout. */
  className?: string;
}

const CARD_OUTLINE_CLASS_NAME = 'rounded-[20px] border border-muted';
const DEFAULT_CARD_SURFACE_CLASS_NAME = 'bg-elevated1';
const DEFAULT_CARD_LAYOUT_CLASS_NAME = 'gap-3 p-4 pt-3';
/** Fills the height its container gives it, e.g. a row's tallest card. */
const CARD_FILL_CLASS_NAME = 'grow';

const Root = ({
  children,
  testID,
  background,
  className = DEFAULT_CARD_LAYOUT_CLASS_NAME,
}: RootProps) => (
  <Box
    className={[
      CARD_FILL_CLASS_NAME,
      DEFAULT_CARD_SURFACE_CLASS_NAME,
      className,
      CARD_OUTLINE_CLASS_NAME,
    ]
      .filter(Boolean)
      .join(' ')}
    testID={testID}
  >
    {/* Non-pressable layout wrappers over this target need box-none so taps
        on padding and gaps reach it; quote pills stay separate targets. */}
    {background ? (
      <NativePressable
        accessible={false}
        focusable={false}
        onPress={background.onPress}
        style={StyleSheet.absoluteFill}
        testID={background.testID}
      />
    ) : null}
    {children}
  </Box>
);

const Pressable = ({ children, ...props }: PressableProps) => (
  <NativePressable {...props}>{children}</NativePressable>
);

const Header = ({
  children,
  className = 'flex-row items-center gap-3',
}: {
  children: React.ReactNode;
  className?: string;
}) => <Box className={className}>{children}</Box>;

const Title = ({
  children,
  numberOfLines = 2,
  className = 'flex-1',
}: {
  children: React.ReactNode;
  numberOfLines?: number;
  className?: string;
}) => (
  <Text
    variant={TextVariant.BodySm}
    fontWeight={FontWeight.Regular}
    color={TextColor.TextDefault}
    numberOfLines={numberOfLines}
    className={className}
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
  className,
  pointerEvents,
}: {
  children: React.ReactNode;
  className?: string;
  pointerEvents?: ViewProps['pointerEvents'];
}) => (
  <Box className={className} pointerEvents={pointerEvents}>
    {children}
  </Box>
);

const Actions = ({ children }: { children: React.ReactNode }) => (
  <Box className="flex-row gap-2 pt-2">{children}</Box>
);

const Action = ({ children }: { children: React.ReactNode }) => (
  <Box className="min-w-0 flex-1">{children}</Box>
);

interface FooterProps {
  children: React.ReactNode;
  testID?: string;
  className?: string;
}

const Footer = ({
  children,
  testID,
  className = 'flex-row items-center justify-between',
}: FooterProps) => (
  <Box className={className} testID={testID}>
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
      fontWeight={FontWeight.Regular}
      color={TextColor.TextAlternative}
      testID={testID}
    >
      {strings('predict_next.event.card_volume_label', { volume })}
    </Text>
  );
};

interface VolumeFooterProps {
  /** The Event's volume. The row renders nothing without one. */
  volume?: string;
  /** Opens the Event, like the rest of the card. */
  onPress: () => void;
  /**
   * Extra classes for the row, such as side padding on a card whose Root has
   * none. Padding here stays inside the touch target.
   */
  className?: string;
  testID?: string;
  volumeTestID?: string;
}

/**
 * The bottom row shared by every card format: the volume pinned to the right,
 * as "$4.2M vol.". The row is a touch target that opens the Event, and it
 * renders nothing for an Event with no volume. A card with no horizontal
 * padding of its own pads this row in its caller. The row sits at the bottom
 * of the card: any extra height from a stretched card goes above it.
 */
const VolumeFooter = ({
  volume,
  onPress,
  className,
  testID,
  volumeTestID,
}: VolumeFooterProps) =>
  formatVolume(volume) === undefined ? null : (
    <Box className="mt-auto">
      <NativePressable
        onPress={onPress}
        accessible={false}
        focusable={false}
        testID={testID}
      >
        <Footer
          className={`flex-row items-center justify-end${className ? ` ${className}` : ''}`}
        >
          <Volume value={volume} testID={volumeTestID} />
        </Footer>
      </NativePressable>
    </Box>
  );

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
  imageUrl: string;
  testID?: string;
}

/**
 * Decorative row avatar. Renders `AvatarBase` and `ExpoImage` only while the
 * image loads cleanly, and unmounts on `onError` so the row never shows an
 * empty circle. Error state clears when `imageUrl` changes so a recycled card
 * retries the new URL even after a transient failure.
 */
const OutcomeRowAvatar = ({ imageUrl, testID }: OutcomeRowAvatarProps) => {
  const tw = useTailwind();
  const [hasError, setHasError] = useState(false);
  const [previousUrl, setPreviousUrl] = useState(imageUrl);

  if (previousUrl !== imageUrl) {
    setPreviousUrl(imageUrl);
    setHasError(false);
  }

  if (hasError) {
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
        source={imageUrl}
        style={tw.style('h-full w-full')}
        contentFit="cover"
        recyclingKey={imageUrl}
        accessible={false}
        onError={() => setHasError(true)}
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
  /** Avatar image; the row has no avatar when absent or on load error. */
  imageUrl?: string;
  onPress?: () => void;
  onOrder?: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
  ) => void;
  testID?: string;
}

/**
 * One Outcome on a feed card: an avatar when an image loads, the label over a
 * side-coloured quote bar, and a matching quote pill that opens an Order.
 */
const OutcomeRow = ({
  event,
  market,
  outcome,
  label = outcome.label,
  imageUrl,
  onPress,
  onOrder,
  testID,
}: OutcomeRowProps) => {
  const { colors } = useTheme();
  const tw = useTailwind();
  const isTradeable = isOutcomeTradeable(market, outcome);
  const canOrder = onOrder && isTradeable;
  const hasPrice = Boolean(parseAskPrice(outcome.askPrice)?.gt(0));
  const price = hasPrice ? formatAskPricePercent(outcome.askPrice) : undefined;
  const isYesOutcome = outcome.side === 'yes';

  return (
    <SharedOutcomeRow.Root pointerEvents="box-none">
      <NativePressable
        accessible={false}
        focusable={false}
        onPress={onPress}
        testID={testID ? EventCardTestIds.outcomeContent(testID) : undefined}
        style={tw.style(
          'min-w-0 flex-1 flex-row items-center gap-2 self-stretch',
        )}
      >
        {imageUrl ? (
          <OutcomeRowAvatar imageUrl={imageUrl} testID={testID} />
        ) : null}
        <SharedOutcomeRow.Label
          label={label}
          percent={hasPrice ? getAskPricePercent(outcome.askPrice) : undefined}
          color={isYesOutcome ? colors.success.default : colors.error.default}
          lineTestID={testID ? `${testID}-bar` : undefined}
          variant={TextVariant.BodySm}
        />
      </NativePressable>
      <SharedOutcomeRow.Quote
        price={price}
        tone={canOrder ? (isYesOutcome ? 'success' : 'error') : undefined}
        onPress={canOrder ? () => onOrder(event, market, outcome) : undefined}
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
  VolumeFooter,
  MoreMarkets,
  OutcomeRow,
  HeaderRow,
};
