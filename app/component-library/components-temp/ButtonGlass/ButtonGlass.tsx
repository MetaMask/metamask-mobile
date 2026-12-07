import React from 'react';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';
import {
  Button,
  ButtonVariant,
  type ButtonBaseProps,
} from '@metamask/design-system-react-native';

import BoxGlass from '../BoxGlass';
import { useLiquidGlass } from '../../hooks/useLiquidGlass';

export type ButtonGlassVariant =
  | typeof ButtonVariant.Primary
  | typeof ButtonVariant.Secondary
  | typeof ButtonVariant.Tertiary;

export type ButtonGlassProps = ButtonBaseProps & {
  /** The screen's flag. False, or an OS without glass, renders the plain `Button`. */
  isGlass?: boolean;
  /** Primary and tertiary: the plain button. Secondary: brand sheen. */
  variant?: ButtonGlassVariant;
  containerStyle?: StyleProp<ViewStyle>;
  /** Optional prop to show the danger state of the button. */
  isDanger?: boolean;
  /** Optional prop to show the inverse state of the button, reserved for buttons on colored backgrounds. */
  isInverse?: boolean;
  /**
   * Fills the glass with a colour. Set on a primary button to draw it on
   * tinted glass; without it, primary stays the plain button.
   */
  tintColor?: ColorValue;
  /**
   * Secondary only: covers the glass with the brand sheen. False shows the
   * clear glass at rest.
   *
   * @default true
   */
  hasSheen?: boolean;
};

/**
 * The design-system `Button` drawn on Liquid Glass, kept out of the package
 * until the design system takes it. Callers pass their screen flag as `isGlass`.
 * Primary and tertiary stay the plain button, unless a primary passes
 * `tintColor` to draw on tinted glass.
 */
const ButtonGlass = ({
  isGlass = true,
  variant = ButtonVariant.Secondary,
  containerStyle,
  twClassName,
  className,
  tintColor,
  hasSheen = true,
  ...props
}: ButtonGlassProps) => {
  const { isGlassEnabled } = useLiquidGlass();
  const isTintedPrimary =
    variant === ButtonVariant.Primary && tintColor !== undefined;

  if (
    !isGlass ||
    !isGlassEnabled ||
    (variant === ButtonVariant.Primary && !isTintedPrimary) ||
    variant === ButtonVariant.Tertiary
  ) {
    return (
      <Button
        {...props}
        variant={variant}
        className={
          [twClassName, className].filter(Boolean).join(' ') || undefined
        }
        style={props.style ?? containerStyle}
      />
    );
  }

  return (
    <BoxGlass
      radiusClassName="rounded-full"
      isInteractive={!props.isDisabled}
      hasSheen={!isTintedPrimary && hasSheen}
      tintColor={isTintedPrimary ? tintColor : undefined}
      containerStyle={containerStyle}
    >
      <Button
        {...props}
        variant={variant}
        className="border-transparent bg-transparent"
        // Fills a sized wrapper; otherwise hugs its label, as the plain Button does.
        isFullWidth={props.isFullWidth ?? containerStyle !== undefined}
      />
    </BoxGlass>
  );
};

export default ButtonGlass;
