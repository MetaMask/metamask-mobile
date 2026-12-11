import React, { type ReactNode, useCallback, useState } from 'react';
import {
  type LayoutChangeEvent,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { AppThemeKey } from '../../../../../util/theme/models';
import { useTheme } from '../../../../../util/theme';
import BenefitHeader from '../BenefitHeader';

export type MoneyCardStatusTone = 'success' | 'primary';

export interface MoneyCardProps {
  title: string;
  /** Label at the right of the title, such as `7% APY`. It is green. */
  apyLabel: string;
  /** Balance under the title, such as `$948.86`. */
  balance: string;
  /** When true, the balance is grey because the account is empty. */
  isBalanceEmpty?: boolean;
  /** Text at the right of the balance, such as `+$2.81 earned`. */
  statusLabel?: string;
  /** Color of the status text. Green by default. */
  statusTone?: MoneyCardStatusTone;
  /** Called when the user taps the status label, such as "Start earning". */
  onStatusPress?: () => void;
  /** Line under the divider, such as `$16,384.34 available`. */
  availableLabel?: string;
  /**
   * When true, masks the balance, the available amount, and a `success`
   * status label such as `+$2.81 earned`.
   */
  privacyMode?: boolean;
  /** Message at the bottom of the card, such as an add funds link. */
  message?: ReactNode;
  /** Opens the detail screen. The title row is the tap target. */
  onPress?: () => void;
  testID: string;
  /** Test ID of the title row tap target. */
  linkTestID?: string;
}

const STATUS_TONE_TO_TEXT_COLOR: Record<MoneyCardStatusTone, TextColor> = {
  success: TextColor.SuccessDefault,
  primary: TextColor.PrimaryDefault,
};

const CORNER_RADIUS = 12;

/**
 * Outline of the card. When `isChamfered` is true, the bottom right corner has
 * a diagonal cut as drawn in the Pro Hub design. Otherwise all four corners use
 * the standard radius.
 */
const getCardPath = (
  width: number,
  height: number,
  isChamfered: boolean,
): string => {
  const right = width;
  const bottom = height;
  const r = CORNER_RADIUS;
  const bottomRightCorner = isChamfered
    ? [
        `V${bottom - 64.441}`,
        `C${right} ${bottom - 61.276} ${right - 1.25} ${bottom - 58.239} ${right - 3.479} ${bottom - 55.992}`,
        `L${right - 55.479} ${bottom - 3.551}`,
        `C${right - 57.733} ${bottom - 1.278} ${right - 60.8} ${bottom} ${right - 64} ${bottom}`,
      ]
    : [
        `V${bottom - r}`,
        `C${right} ${bottom - 5.373} ${right - 5.373} ${bottom} ${right - r} ${bottom}`,
      ];

  return [
    `M${r} 0`,
    `H${right - r}`,
    `C${right - 5.373} 0 ${right} 5.373 ${right} ${r}`,
    ...bottomRightCorner,
    `H${r}`,
    `C5.373 ${bottom} 0 ${bottom - 5.373} 0 ${bottom - r}`,
    `V${r}`,
    `C0 5.373 5.373 0 ${r} 0`,
    'Z',
  ].join(' ');
};

/**
 * Bottom edge and bottom-right corner of the card, used to draw a bottom-only
 * drop shadow without bleeding onto the top or sides.
 */
const getBottomShadowPath = (
  width: number,
  height: number,
  isChamfered: boolean,
): string => {
  const right = width;
  const bottom = height;
  const r = CORNER_RADIUS;
  const bottomRightEdge = isChamfered
    ? [
        `H${right - 64}`,
        `C${right - 60.8} ${bottom} ${right - 57.733} ${bottom - 1.278} ${right - 55.479} ${bottom - 3.551}`,
        `L${right - 3.479} ${bottom - 55.992}`,
        `C${right - 1.25} ${bottom - 58.239} ${right} ${bottom - 61.276} ${right} ${bottom - 64.441}`,
      ]
    : [
        `H${right - r}`,
        `C${right - 5.373} ${bottom} ${right} ${bottom - 5.373} ${right} ${bottom - r}`,
      ];

  return [
    `M0 ${bottom - r}`,
    `C0 ${bottom - 5.373} 5.373 ${bottom} ${r} ${bottom}`,
    ...bottomRightEdge,
  ].join(' ');
};

interface CardSize {
  width: number;
  height: number;
}

interface CardBackgroundProps extends CardSize {
  isChamfered: boolean;
}

const SHADOW_PAD_X = 12;
const SHADOW_PAD_TOP = 10;
const SHADOW_PAD_BOTTOM = 14;

const styles = StyleSheet.create({
  backgroundSvg: {
    position: 'absolute',
    left: -SHADOW_PAD_X,
    top: -SHADOW_PAD_TOP,
  },
});

/**
 * Soft shadow layers behind the card shape. Matches Figma's drop shadow
 * (dy=2, blur=6) and follows the chamfered bottom-right corner on both
 * iOS and Android.
 */
const LIGHT_SHADOW_LAYERS = [
  { dy: 2, strokeWidth: 4, opacity: 0.035 },
  { dy: 3, strokeWidth: 8, opacity: 0.025 },
  { dy: 4, strokeWidth: 12, opacity: 0.015 },
] as const;

const DARK_SHADOW_LAYERS = [
  { dy: 2, strokeWidth: 4, opacity: 0.06 },
  { dy: 3, strokeWidth: 8, opacity: 0.04 },
  { dy: 4, strokeWidth: 12, opacity: 0.02 },
] as const;

/**
 * Card shape with a drop shadow along the chamfered bottom, a faint vertical
 * sheen in dark mode, and a border that is visible along the top and bottom
 * edges and fades out along the sides (matching the Figma angular border).
 */
const CardBackground = ({
  width,
  height,
  isChamfered,
}: CardBackgroundProps) => {
  const tw = useTailwind();
  const { themeAppearance } = useTheme();
  const isLight = themeAppearance === AppThemeKey.light;
  // In Figma light mode the card is white at 50% over #f3f3f4 (= #f9f9fa).
  // Pro Hub sits on white (`bg-default`), so `bg-alternative` (#f3f3f4) at 50%
  // produces the exact same #f9f9fa surface using the design token.
  const fill = isLight ? tw.color('bg-alternative') : tw.color('bg-muted');
  const fillOpacity = isLight ? 0.5 : 1;
  const pageBackground = tw.color('bg-default');
  const borderColor = isLight ? 'black' : 'white';
  const borderPeakOpacity = isLight ? '0.13' : '0.22';
  const borderMidOpacity = isLight ? '0.045' : '0.08';
  const shadowLayers = isLight ? LIGHT_SHADOW_LAYERS : DARK_SHADOW_LAYERS;
  const path = getCardPath(width, height, isChamfered);
  const bottomShadowPath = getBottomShadowPath(width, height, isChamfered);
  const svgWidth = width + SHADOW_PAD_X * 2;
  const svgHeight = height + SHADOW_PAD_TOP + SHADOW_PAD_BOTTOM;

  return (
    <Svg
      width={svgWidth}
      height={svgHeight}
      style={styles.backgroundSvg}
      pointerEvents="none"
    >
      <Defs>
        {isLight ? null : (
          <LinearGradient id="moneyCardSheen" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="white" stopOpacity="0.035" />
            <Stop offset="0.15" stopColor="white" stopOpacity="0" />
            <Stop offset="0.85" stopColor="white" stopOpacity="0" />
            <Stop offset="1" stopColor="white" stopOpacity="0.035" />
          </LinearGradient>
        )}
        <LinearGradient id="moneyCardBorder" x1="0" y1="0" x2="0" y2="1">
          <Stop
            offset="0"
            stopColor={borderColor}
            stopOpacity={borderPeakOpacity}
          />
          <Stop
            offset="0.18"
            stopColor={borderColor}
            stopOpacity={borderMidOpacity}
          />
          <Stop offset="0.42" stopColor={borderColor} stopOpacity="0" />
          <Stop offset="0.58" stopColor={borderColor} stopOpacity="0" />
          <Stop
            offset="0.82"
            stopColor={borderColor}
            stopOpacity={borderMidOpacity}
          />
          <Stop
            offset="1"
            stopColor={borderColor}
            stopOpacity={borderPeakOpacity}
          />
        </LinearGradient>
      </Defs>
      {shadowLayers.map((layer) => (
        <Path
          key={layer.dy}
          d={bottomShadowPath}
          transform={[
            { translateX: SHADOW_PAD_X },
            { translateY: SHADOW_PAD_TOP + layer.dy },
          ]}
          fill="none"
          stroke="black"
          strokeWidth={layer.strokeWidth}
          strokeOpacity={layer.opacity}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      <Path
        d={path}
        transform={[
          { translateX: SHADOW_PAD_X },
          { translateY: SHADOW_PAD_TOP },
        ]}
        fill={pageBackground}
      />
      <Path
        d={path}
        transform={[
          { translateX: SHADOW_PAD_X },
          { translateY: SHADOW_PAD_TOP },
        ]}
        fill={fill}
        fillOpacity={fillOpacity}
      />
      {isLight ? null : (
        <Path
          d={path}
          transform={[
            { translateX: SHADOW_PAD_X },
            { translateY: SHADOW_PAD_TOP },
          ]}
          fill="url(#moneyCardSheen)"
        />
      )}
      <Path
        d={path}
        transform={[
          { translateX: SHADOW_PAD_X },
          { translateY: SHADOW_PAD_TOP },
        ]}
        fill="none"
        stroke="url(#moneyCardBorder)"
        strokeWidth={1}
      />
    </Svg>
  );
};

/** Engraved line between the balance and the available amount. */
const EngravedLine = () => {
  const { themeAppearance } = useTheme();
  const isLight = themeAppearance === AppThemeKey.light;
  const shadeOpacity = isLight ? 0.07 : 0.32;
  const coreOpacity = isLight ? 0.13 : 0.58;
  const highlightOpacity = isLight ? 0.85 : 0.28;

  return (
    <Box className="-mx-5 h-1" pointerEvents="none">
      <Box className="-mt-0.5">
        <Svg
          width="100%"
          height={8}
          viewBox="0 0 365 8"
          preserveAspectRatio="none"
        >
          <Path
            d="M2 4C45.32 2 81.42 2 117.52 2H247.48C283.58 2 319.68 2 363 4C319.68 6 283.58 6 247.48 6H117.52C81.42 6 45.32 6 2 4Z"
            fill="black"
            fillOpacity={shadeOpacity}
          />
          <Path
            d="M2 3.75C45.32 3 81.42 3 117.52 3H247.48C283.58 3 319.68 3 363 3.75C319.68 4.5 283.58 4.5 247.48 4.5H117.52C81.42 4.5 45.32 4.5 2 3.75Z"
            fill="black"
            fillOpacity={coreOpacity}
          />
          <Path
            d="M2 5C45.32 4.5 81.42 4.5 117.52 4.5H247.48C283.58 4.5 319.68 4.5 363 5C319.68 5.5 283.58 5.5 247.48 5.5H117.52C81.42 5.5 45.32 5.5 2 5Z"
            fill="white"
            fillOpacity={highlightOpacity}
          />
        </Svg>
      </Box>
    </Box>
  );
};

/**
 * Money card in "Your benefits". It shows the balance and the APY above an
 * engraved line. Under the line it shows the funds the user can still add and
 * a message that links to the add funds flow.
 */
const MoneyCard = ({
  title,
  apyLabel,
  balance,
  isBalanceEmpty = false,
  statusLabel,
  statusTone = 'success',
  onStatusPress,
  availableLabel,
  privacyMode = false,
  message,
  onPress,
  testID,
  linkTestID = `${testID}-link`,
}: MoneyCardProps) => {
  const [size, setSize] = useState<CardSize>({ width: 0, height: 0 });

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((previous) =>
      previous.width === width && previous.height === height
        ? previous
        : { width, height },
    );
  }, []);

  // A success label is an earned amount. A primary label is a call to action.
  const isStatusHidden = privacyMode && statusTone === 'success';
  let statusNode: React.ReactNode = null;
  if (statusLabel) {
    statusNode = onStatusPress ? (
      <TouchableOpacity
        onPress={onStatusPress}
        accessibilityRole="button"
        hitSlop={8}
        testID={`${testID}-trailing`}
      >
        <SensitiveText
          variant={TextVariant.BodyMd}
          color={STATUS_TONE_TO_TEXT_COLOR[statusTone]}
          isHidden={isStatusHidden}
          length={SensitiveTextLength.Short}
        >
          {statusLabel}
        </SensitiveText>
      </TouchableOpacity>
    ) : (
      <SensitiveText
        variant={TextVariant.BodyMd}
        color={STATUS_TONE_TO_TEXT_COLOR[statusTone]}
        isHidden={isStatusHidden}
        length={SensitiveTextLength.Short}
        testID={`${testID}-trailing`}
      >
        {statusLabel}
      </SensitiveText>
    );
  }

  const hasMessage = Boolean(message);

  return (
    <Box className="p-5" onLayout={handleLayout} testID={testID}>
      {size.width > 0 && size.height > 0 ? (
        <CardBackground
          width={size.width}
          height={size.height}
          isChamfered={hasMessage}
        />
      ) : null}

      <BenefitHeader
        title={title}
        headerLabel={apyLabel}
        onPress={onPress}
        testID={testID}
        linkTestID={linkTestID}
      />

      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
        className="mt-2"
      >
        <SensitiveText
          variant={TextVariant.BodyMd}
          color={
            isBalanceEmpty ? TextColor.TextAlternative : TextColor.TextDefault
          }
          isHidden={privacyMode}
          length={SensitiveTextLength.Medium}
          testID={`${testID}-used`}
        >
          {balance}
        </SensitiveText>
        {statusNode}
      </Box>

      {hasMessage ? (
        <>
          <Box className="mt-5">
            <EngravedLine />
          </Box>

          {availableLabel ? (
            <SensitiveText
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              className="mt-5"
              isHidden={privacyMode}
              length={SensitiveTextLength.Medium}
              testID={`${testID}-available`}
            >
              {availableLabel}
            </SensitiveText>
          ) : null}

          <Box className="mt-2">{message}</Box>
        </>
      ) : null}
    </Box>
  );
};

export default MoneyCard;
