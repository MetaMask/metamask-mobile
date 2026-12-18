import React from 'react';
import { RiveView, Alignment, Fit } from '@rive-app/react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  getRefreshHoldDistance,
  RIVE_ARTBOARD_NAME,
  RIVE_HEIGHT,
  RIVE_STATE_MACHINE_NAME,
  RIVE_WIDTH,
} from './pullToRefreshConstants';
import { PullToRefreshTestIds } from './PullToRefresh.testIds';

type RiveViewProps = React.ComponentProps<typeof RiveView>;

export interface PullToRefreshIndicatorProps {
  riveFile: NonNullable<RiveViewProps['file']>;
  instance: NonNullable<RiveViewProps['dataBind']>;
  setHybridRef: RiveViewProps['hybridRef'];
  onError: RiveViewProps['onError'];
  pullProgress: SharedValue<number>;
  refreshingShared: SharedValue<boolean>;
  indicatorOutroActive: SharedValue<boolean>;
  refreshCommitRequested: SharedValue<boolean>;
  indicatorBottomInset: number;
}

/**
 * Fox Rive indicator hosted inside the native Fabric `FoxRefreshControl`
 * container. Native owns vertical translation/positioning in lockstep with
 * the scrollable; this component only handles layout sizing and fade-in.
 */
const PullToRefreshIndicator = ({
  riveFile,
  instance,
  setHybridRef,
  onError,
  pullProgress,
  refreshingShared,
  indicatorOutroActive,
  refreshCommitRequested,
  indicatorBottomInset,
}: PullToRefreshIndicatorProps): React.JSX.Element => {
  const tw = useTailwind();
  const refreshHoldDistance = getRefreshHoldDistance(indicatorBottomInset);
  const indicatorSlotHeight = refreshHoldDistance;
  const riveStyle = tw.style('flex-grow-0 flex-shrink-0');

  const indicatorAnimatedStyle = useAnimatedStyle(() => ({
    opacity:
      indicatorOutroActive.value ||
      refreshingShared.value ||
      refreshCommitRequested.value
        ? 1
        : Math.min(Math.max((pullProgress.value - 15) / 25, 0), 1),
  }));

  return (
    <Animated.View
      pointerEvents="none"
      testID={PullToRefreshTestIds.INDICATOR}
      style={[
        tw.style(
          'items-center self-center flex-grow-0 flex-shrink-0 justify-center overflow-hidden',
        ),
        {
          height: indicatorSlotHeight,
          width: RIVE_WIDTH,
        },
        indicatorAnimatedStyle,
      ]}
    >
      <RiveView
        hybridRef={setHybridRef}
        file={riveFile}
        artboardName={RIVE_ARTBOARD_NAME}
        stateMachineName={RIVE_STATE_MACHINE_NAME}
        dataBind={instance}
        autoPlay
        fit={Fit.Contain}
        alignment={Alignment.Center}
        style={[
          riveStyle,
          {
            height: RIVE_HEIGHT,
            width: RIVE_WIDTH,
          },
        ]}
        onError={onError}
        testID={PullToRefreshTestIds.RIVE}
      />
    </Animated.View>
  );
};

export default PullToRefreshIndicator;
