import React from 'react';
import type { SharedValue } from 'react-native-reanimated';
import {
  HeaderStandardAnimated,
  type HeaderStandardAnimatedProps,
} from '@metamask/design-system-react-native';

import HeaderGlass, { type HeaderGlassOptions } from '../HeaderGlass';
import { glassHeaderClassName } from '../HeaderGlass/glassHeaderClassName';
import {
  resolveEndAccessoryGlass,
  resolveStartAccessoryGlass,
} from '../HeaderGlass/headerGlassAccessories';

export type HeaderStandardAnimatedGlassProps = HeaderStandardAnimatedProps &
  HeaderGlassOptions & {
    /** Extra backdrop height below the header, for content pinned under it. */
    backdropExtension?: number | SharedValue<number>;
  };

/**
 * MMDS `HeaderStandardAnimated` floating over the content on a backdrop that
 * fades in with `scrollY`. Back, close and icon props render in glass
 * capsules; custom accessories pass through, so wrap them in `CapsuleGlass`.
 * Pair `onLayout` with `useHeaderGlassInset` to inset the content.
 */
const HeaderStandardAnimatedGlass = ({
  isGlass: isGlassProp = true,
  backdrop,
  fadeInDistance,
  backdropExtension,
  isFloating: isFloatingProp,
  onLayout,
  className,
  ...props
}: HeaderStandardAnimatedGlassProps) => {
  // TMCU-1969 prototype: back and close stay glass even where the screen's
  // flag is off. Those screens lay out for an in-flow header.
  const isGlass = true;
  const isFloating = isGlassProp ? isFloatingProp : false;
  const headerClassName = glassHeaderClassName(className);

  if (!isGlass) {
    return (
      <HeaderStandardAnimated
        {...props}
        onLayout={onLayout}
        className={headerClassName}
      />
    );
  }

  return (
    <HeaderGlass
      onLayout={onLayout}
      backdrop={backdrop}
      scrollDistance={props.scrollY}
      fadeInDistance={fadeInDistance}
      backdropExtension={backdropExtension}
      isFloating={isFloating}
    >
      <HeaderStandardAnimated
        {...props}
        className={headerClassName}
        startAccessory={resolveStartAccessoryGlass(props)}
        endAccessory={resolveEndAccessoryGlass(props)}
      />
    </HeaderGlass>
  );
};

export default HeaderStandardAnimatedGlass;
