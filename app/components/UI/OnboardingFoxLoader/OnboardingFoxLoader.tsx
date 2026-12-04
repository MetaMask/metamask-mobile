import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';
import {
  Alignment,
  Fit,
  RiveView,
  useRive,
  useRiveFile,
} from '@rive-app/react-native';
import { brandColor } from '@metamask/design-tokens';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import onboardingRiveFile from '../../../animations/fox_loading.riv';
import { getScreenDimensions } from '../../../util/onboarding';
import { hasTestOverrides } from '../../../util/test/utils';
import { useTheme } from '../../../util/theme';
import { AppThemeKey } from '../../../util/theme/models';

export interface OnboardingFoxLoaderRef {
  /**
   * Pauses Nitro Rive, drops the native view, and waits a frame so callers can
   * navigate without racing dispose (seen as hard crashes on iOS and Android).
   */
  stop: () => Promise<void>;
}

export const getOnboardingFoxLoaderBackgroundColor = (
  themeAppearance: AppThemeKey.light | AppThemeKey.dark,
) =>
  themeAppearance === AppThemeKey.dark ? brandColor.black : brandColor.white;

const waitForNextFrame = async (): Promise<void> => {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
};

const OnboardingFoxLoader = forwardRef<OnboardingFoxLoaderRef>(
  (_props, ref) => {
    const { riveFile } = useRiveFile(onboardingRiveFile);
    const { riveRef, riveViewRef, setHybridRef } = useRive();
    const { themeAppearance } = useTheme();
    const tw = useTailwind();
    const { screenWidth, animationHeight } = getScreenDimensions();
    const [showRive, setShowRive] = useState(true);

    useImperativeHandle(
      ref,
      () => ({
        stop: async (): Promise<void> => {
          try {
            await riveRef.current?.pause();
          } catch {
            // Best-effort teardown before navigation; ignore pause failures.
          }
          setShowRive(false);
          await waitForNextFrame();
        },
      }),
      [riveRef],
    );

    const riveAnimationStyle = useMemo(
      () => ({
        width: screenWidth * 0.4,
        height: animationHeight,
      }),
      [screenWidth, animationHeight],
    );

    useEffect(() => {
      if (hasTestOverrides || !riveViewRef || !showRive) return;
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- legacy SM input; fox_loading.riv is not View Model–bound
      riveRef.current?.triggerInput('Loader2'); // NOSONAR
    }, [riveRef, riveViewRef, showRive]);

    const backgroundColor =
      getOnboardingFoxLoaderBackgroundColor(themeAppearance);

    return (
      <Box
        testID="fox-rive-loader-animation"
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        className="flex-1"
        style={tw.style({ backgroundColor })}
      >
        {showRive && riveFile ? (
          <RiveView
            hybridRef={setHybridRef}
            file={riveFile}
            stateMachineName="FoxRaiseUp"
            style={riveAnimationStyle}
            autoPlay
            fit={Fit.Contain}
            alignment={Alignment.Center}
          />
        ) : null}
      </Box>
    );
  },
);

OnboardingFoxLoader.displayName = 'OnboardingFoxLoader';

export default OnboardingFoxLoader;
