import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type {
  BottomSheetPostCallback,
  BottomSheetProps,
  BottomSheetRef,
} from '@metamask/design-system-react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { Platform, View } from 'react-native';
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

export const BottomSheet = forwardRef<BottomSheetRef, BottomSheetProps>(
  (
    {
      children,
      onClose,
      onOpen,
      goBack,
      style,
      twClassName,
      className,
      isInteractable = true,
      isFullscreen = false,
      keyboardAvoidingViewEnabled: _keyboardAvoidingViewEnabled = true,
      testID,
    },
    ref,
  ) => {
    const tw = useTailwind();
    const { top: screenTopPadding, bottom: screenBottomPadding } =
      useSafeAreaInsets();
    const { height: screenHeight } = useSafeAreaFrame();
    const maxSheetHeight = screenHeight - screenTopPadding;

    const trueSheetRef = useRef<TrueSheet>(null);
    const postCallback = useRef<BottomSheetPostCallback | undefined>(undefined);
    const didNavigateBackRef = useRef(false);
    const closeRequestedRef = useRef(false);
    const didRunPostCallbackRef = useRef(false);
    const hasPresentedRef = useRef(false);

    const onOpenCB = useCallback(() => {
      didNavigateBackRef.current = false;
      closeRequestedRef.current = false;
      didRunPostCallbackRef.current = false;

      onOpen?.(Boolean(postCallback.current));
      const callback = postCallback.current;
      postCallback.current = undefined;
      callback?.();
    }, [onOpen]);

    const onCloseCB = useCallback(() => {
      if (goBack && !didNavigateBackRef.current) {
        didNavigateBackRef.current = true;
        goBack();
      }

      const callback = postCallback.current;
      const hasCallback = Boolean(callback);
      onClose?.(hasCallback);

      if (!didRunPostCallbackRef.current && hasCallback) {
        didRunPostCallbackRef.current = true;
        postCallback.current = undefined;
        callback?.();
      }
    }, [goBack, onClose]);

    useEffect(() => {
      if (hasPresentedRef.current) {
        return;
      }
      hasPresentedRef.current = true;
      void trueSheetRef.current?.present();
    }, []);

    useImperativeHandle(ref, () => ({
      onCloseBottomSheet: (callback) => {
        if (closeRequestedRef.current) {
          return;
        }
        closeRequestedRef.current = true;
        postCallback.current = callback;
        void trueSheetRef.current?.dismiss();
      },
      onOpenBottomSheet: (callback) => {
        didNavigateBackRef.current = false;
        closeRequestedRef.current = false;
        didRunPostCallbackRef.current = false;
        postCallback.current = callback;
        void trueSheetRef.current?.present();
      },
    }));

    return (
      <TrueSheet
        ref={trueSheetRef}
        testID={testID}
        detents={isFullscreen ? [1] : ['auto', 1]}
        cornerRadius={32}
        dimOpacity={0.65}
        dismissible={isInteractable}
        draggable={isInteractable}
        grabber={isInteractable}
        maxContentHeight={isFullscreen ? maxSheetHeight : undefined}
        lazy={false}
        onDidPresent={onOpenCB}
        onDidDismiss={onCloseCB}
      >
        <View
          style={[
            tw.style('bg-elevated1', twClassName, className),
            {
              maxHeight: maxSheetHeight,
              paddingBottom: Platform.select({
                ios: screenBottomPadding,
                macos: screenBottomPadding,
                default: screenBottomPadding + 16,
              }),
              ...(isFullscreen && { minHeight: maxSheetHeight }),
            },
            style,
          ]}
        >
          {children}
        </View>
      </TrueSheet>
    );
  },
);
