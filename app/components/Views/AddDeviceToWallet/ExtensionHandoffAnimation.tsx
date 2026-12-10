import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  type ReactElement,
} from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import {
  Alignment,
  Fit,
  type RiveError,
  RiveView,
  useRive,
  useRiveFile,
} from '@rive-app/react-native';
import { Box } from '@metamask/design-system-react-native';
import LoadingMetaMaskFoxRive from '../../../animations/loading_mm_fox.riv';
import { strings } from '../../../../locales/i18n';
import Logger from '../../../util/Logger';
import { getHardwareTier } from '../../../util/deviceCapability';
import { useNetworkTier } from '../../../hooks/useNetworkTier';

const styles = StyleSheet.create({
  animation: {
    width: 144,
    height: 144,
  },
});

const ExtensionHandoffFox = memo((): ReactElement => {
  // Waiting screen: no fetch here. LOW hardware skips Rive; null ≠ LOW.
  const hardwareTier = useMemo(() => getHardwareTier(), []);
  const canPlayRive = hardwareTier !== 'LOW';

  const { riveFile, error: riveFileError } = useRiveFile(
    LoadingMetaMaskFoxRive,
  );
  const { riveViewRef, setHybridRef } = useRive();

  useEffect(() => {
    if (
      !canPlayRive ||
      !riveViewRef ||
      typeof riveViewRef.awaitViewReady !== 'function' ||
      typeof riveViewRef.play !== 'function'
    ) {
      return;
    }

    let isMounted = true;

    const startPlayback = async (): Promise<void> => {
      try {
        const isReady = await riveViewRef.awaitViewReady();
        if (isMounted && isReady) {
          await riveViewRef.play();
        }
      } catch (error) {
        Logger.error(
          error as Error,
          'ExtensionHandoffAnimation: Failed to start Rive playback',
        );
      }
    };

    startPlayback().catch((error: Error) => {
      Logger.error(
        error,
        'ExtensionHandoffAnimation: Failed to start Rive playback',
      );
    });

    return () => {
      isMounted = false;
    };
  }, [canPlayRive, riveViewRef]);

  useEffect(() => {
    if (riveFileError) {
      Logger.error(
        riveFileError,
        'ExtensionHandoffAnimation: Failed to load Rive file',
      );
    }
  }, [riveFileError]);

  const handleRiveError = useCallback((error: RiveError): void => {
    Logger.error(
      new Error(error.message),
      `ExtensionHandoffAnimation: Rive error (${error.type})`,
    );
  }, []);

  return canPlayRive && riveFile ? (
    <RiveView
      hybridRef={setHybridRef}
      file={riveFile}
      artboardName="Loading"
      stateMachineName="State Machine 1"
      autoPlay
      fit={Fit.Contain}
      alignment={Alignment.Center}
      style={styles.animation}
      onError={handleRiveError}
      testID="extension-handoff-fox"
    />
  ) : (
    <ActivityIndicator size="large" testID="extension-handoff-static-loader" />
  );
});

ExtensionHandoffFox.displayName = 'ExtensionHandoffFox';

const ExtensionHandoffAnimation = memo((): ReactElement => {
  const networkTier = useNetworkTier();
  const accessibilityLabel =
    networkTier === 'NONE'
      ? strings('app_settings.add_device.waiting_for_extension')
      : strings('app_settings.add_device.waiting_for_extension_description');

  return (
    <Box
      className="h-48 w-full items-center justify-center"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      testID="extension-handoff-animation"
    >
      <ExtensionHandoffFox />
    </Box>
  );
});

ExtensionHandoffAnimation.displayName = 'ExtensionHandoffAnimation';

export default ExtensionHandoffAnimation;
