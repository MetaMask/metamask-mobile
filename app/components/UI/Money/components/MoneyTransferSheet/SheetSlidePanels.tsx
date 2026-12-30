import React, { useMemo, useState, type ReactNode } from 'react';
import Animated, {
  Easing,
  LayoutAnimationConfig,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
} from 'react-native-reanimated';
import { Box } from '@metamask/design-system-react-native';
import { AnimationDuration } from '@metamask/design-tokens';
import { getHardwareTier } from '../../../../../util/deviceCapability';

const SLIDE_EASING = Easing.out(Easing.cubic);

interface SheetSlidePanelsProps {
  /** Panel the sheet opens with. */
  root: ReactNode;
  /** Panel shown over `root` while set. */
  detail?: ReactNode;
}

/**
 * Two panels of one sheet. The detail slides in from the right and back out,
 * at no less than the root's height so the sheet does not jump.
 */
const SheetSlidePanels = ({ root, detail }: SheetSlidePanelsProps) => {
  const [rootHeight, setRootHeight] = useState(0);
  const slides = useMemo(
    () =>
      getHardwareTier() === 'LOW'
        ? undefined
        : {
            rootIn: SlideInLeft.duration(AnimationDuration.Regularly).easing(
              SLIDE_EASING,
            ),
            rootOut: SlideOutLeft.duration(AnimationDuration.Regularly).easing(
              SLIDE_EASING,
            ),
            detailIn: SlideInRight.duration(AnimationDuration.Regularly).easing(
              SLIDE_EASING,
            ),
            detailOut: SlideOutRight.duration(
              AnimationDuration.Regularly,
            ).easing(SLIDE_EASING),
          },
    [],
  );

  return (
    <Box
      className="overflow-hidden"
      style={detail ? { minHeight: rootHeight } : undefined}
    >
      <LayoutAnimationConfig skipEntering skipExiting>
        {detail ? (
          <Animated.View
            key="detail"
            entering={slides?.detailIn}
            exiting={slides?.detailOut}
          >
            {detail}
          </Animated.View>
        ) : (
          <Animated.View
            key="root"
            entering={slides?.rootIn}
            exiting={slides?.rootOut}
            onLayout={({ nativeEvent }) =>
              setRootHeight(nativeEvent.layout.height)
            }
          >
            {root}
          </Animated.View>
        )}
      </LayoutAnimationConfig>
    </Box>
  );
};

export default SheetSlidePanels;
