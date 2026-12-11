import React from 'react';
import type { SharedValue } from 'react-native-reanimated';
import {
  HeaderSubpage,
  type HeaderSubpageProps,
} from '@metamask/design-system-react-native';

import HeaderGlass, { type HeaderGlassOptions } from '../HeaderGlass';
import { glassHeaderClassName } from '../HeaderGlass/glassHeaderClassName';
import {
  resolveEndAccessoryGlass,
  resolveStartAccessoryGlass,
} from '../HeaderGlass/headerGlassAccessories';

export type HeaderSubpageGlassProps = HeaderSubpageProps &
  HeaderGlassOptions & {
    /** The content's scroll offset; fades the `animated` backdrop in. */
    scrollY?: SharedValue<number>;
  };

/**
 * MMDS `HeaderSubpage` floating over the content on a backdrop that fades in
 * with `scrollY`. Back, close and icon props render in glass capsules; custom
 * accessories pass through, so wrap them in `CapsuleGlass`.
 * Pair `onLayout` with `useHeaderGlassInset` to inset the content.
 */
const HeaderSubpageGlass = ({
  isGlass: isGlassProp = true,
  backdrop,
  fadeInDistance,
  isFloating: isFloatingProp,
  scrollY,
  onLayout,
  className,
  ...props
}: HeaderSubpageGlassProps) => {
  // TMCU-1969 prototype: back and close stay glass even where the screen's
  // flag is off. Those screens lay out for an in-flow header.
  const isGlass = true;
  const isFloating = isGlassProp ? isFloatingProp : false;
  const headerClassName = glassHeaderClassName(className);

  if (!isGlass) {
    return (
      <HeaderSubpage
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
      scrollDistance={scrollY}
      fadeInDistance={fadeInDistance}
      isFloating={isFloating}
    >
      <HeaderSubpage
        {...props}
        className={headerClassName}
        startAccessory={resolveStartAccessoryGlass(props)}
        endAccessory={resolveEndAccessoryGlass(props)}
      />
    </HeaderGlass>
  );
};

export default HeaderSubpageGlass;
