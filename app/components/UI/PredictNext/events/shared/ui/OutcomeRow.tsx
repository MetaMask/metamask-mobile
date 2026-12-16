import React from 'react';
import type { ViewProps } from 'react-native';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

const Root = ({
  children,
  testID,
  pointerEvents,
}: {
  children: React.ReactNode;
  testID?: string;
  pointerEvents?: ViewProps['pointerEvents'];
}) => (
  <Box
    className="flex-row items-center gap-3"
    pointerEvents={pointerEvents}
    testID={testID}
  >
    {children}
  </Box>
);

/** The Outcome label with its chance drawn as a line underneath. */
const Label = ({
  label,
  percent,
  color,
  lineTestID,
  variant = TextVariant.BodyMd,
}: {
  label: string;
  /** Line width in percent; no line when undefined. */
  percent?: number;
  color: string;
  lineTestID?: string;
  variant?: TextVariant;
}) => (
  <Box className="min-w-0 flex-1 gap-2">
    <Text variant={variant} numberOfLines={1}>
      {label}
    </Text>
    {percent === undefined ? null : (
      <Box
        testID={lineTestID}
        className="h-0.5 rounded-full"
        style={{ width: `${percent}%`, backgroundColor: color }}
      />
    )}
  </Box>
);

/** A trailing value between the label and the price, such as a line. */
const Value = ({ children }: { children: string }) => (
  <Text
    variant={TextVariant.BodyMd}
    fontWeight={FontWeight.Medium}
    numberOfLines={1}
  >
    {children}
  </Text>
);

const Price = ({
  price,
  color,
  isDisabled,
  onPress,
  accessibilityLabel,
  testID,
  className = 'min-w-[64px] px-3',
}: {
  /** Formatted Ask Price; a muted, disabled dash when undefined. */
  price?: string;
  color: string;
  isDisabled: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
  /** The pill's size and padding; 48pt tall and at least 64pt wide when omitted. */
  className?: string;
}) => (
  // Without a price there is nothing to buy: a muted dash, never pressable,
  // as the event cards show it. A colored em dash read as a stray line.
  <Button
    testID={testID}
    accessibilityLabel={accessibilityLabel}
    isDisabled={isDisabled || price === undefined}
    variant={ButtonVariant.Secondary}
    size={ButtonSize.Lg}
    onPress={onPress}
    className={className}
  >
    {price === undefined ? (
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
      >
        -
      </Text>
    ) : (
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        style={{ color }}
      >
        {price}
      </Text>
    )}
  </Button>
);

type QuoteTone = 'success' | 'error';

const QUOTE_BUTTON_HIT_SLOP = { top: 4, bottom: 4 };
const QUOTE_UNAVAILABLE_CLASS_NAME =
  'min-w-[64px] h-[40px] rounded-full border border-muted bg-transparent px-3';
const QUOTE_READ_ONLY_NEUTRAL_CLASS_NAME =
  'min-w-[64px] h-[40px] items-center justify-center rounded-full border border-muted bg-transparent px-3';

const QUOTE_TONE_STYLES: Record<
  QuoteTone,
  {
    buttonClassName: string;
    readOnlyClassName: string;
    textColor: TextColor;
  }
> = {
  success: {
    buttonClassName:
      'min-w-[64px] h-[40px] rounded-full border border-success-muted bg-transparent px-3',
    readOnlyClassName:
      'min-w-[64px] h-[40px] items-center justify-center rounded-full border border-success-muted bg-transparent px-3',
    textColor: TextColor.SuccessDefault,
  },
  error: {
    buttonClassName:
      'min-w-[64px] h-[40px] rounded-full border border-error-muted bg-transparent px-3',
    readOnlyClassName:
      'min-w-[64px] h-[40px] items-center justify-center rounded-full border border-error-muted bg-transparent px-3',
    textColor: TextColor.ErrorDefault,
  },
};

/**
 * An event card's quote: a 64x40 transparent pill. With a price and `onPress`
 * it is a buy button tinted by its tone (`success` by default, or `error`).
 * With only a price it renders as a neutral read-only pill unless a `tone` is
 * provided, and without a price it is a disabled neutral "-".
 */
const Quote = ({
  price,
  tone,
  isDisabled,
  className,
  onPress,
  accessibilityLabel,
  testID,
}: {
  /** Formatted quote, such as `47%`; a "-" when absent. */
  price?: string;
  /** Pill colour: `'success'` (green) or `'error'` (red). Defaults to `'success'` when pressable and neutral when read-only. */
  tone?: QuoteTone;
  isDisabled?: boolean;
  className?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) => {
  if (!price) {
    return (
      <Button
        testID={testID}
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Md}
        accessibilityLabel={accessibilityLabel}
        className={QUOTE_UNAVAILABLE_CLASS_NAME}
        isDisabled
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
          numberOfLines={1}
        >
          -
        </Text>
      </Button>
    );
  }

  if (!onPress) {
    const readOnlyTone = tone ? QUOTE_TONE_STYLES[tone] : undefined;

    return (
      <Box
        testID={testID}
        className={
          readOnlyTone?.readOnlyClassName ?? QUOTE_READ_ONLY_NEUTRAL_CLASS_NAME
        }
        accessible
        accessibilityLabel={accessibilityLabel}
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={readOnlyTone?.textColor ?? TextColor.TextAlternative}
          numberOfLines={1}
        >
          {price}
        </Text>
      </Box>
    );
  }

  const { buttonClassName, textColor } = QUOTE_TONE_STYLES[tone ?? 'success'];

  return (
    <Button
      testID={testID}
      variant={ButtonVariant.Secondary}
      size={ButtonSize.Md}
      onPress={onPress}
      hitSlop={QUOTE_BUTTON_HIT_SLOP}
      accessibilityLabel={accessibilityLabel}
      isDisabled={isDisabled}
      className={
        className ? `${buttonClassName} ${className}` : buttonClassName
      }
    >
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={textColor}
        numberOfLines={1}
      >
        {price}
      </Text>
    </Button>
  );
};

/**
 * One Outcome of an Event or Market card: an optional leading avatar, the
 * label with its chance line, an optional trailing value, and the pill that
 * opens an Order. Event cards use `Quote`; Event screen Market cards use
 * `Price`.
 */
export const OutcomeRow = { Root, Label, Value, Price, Quote };
