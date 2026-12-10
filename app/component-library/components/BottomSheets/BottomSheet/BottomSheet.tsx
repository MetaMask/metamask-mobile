/* eslint-disable react/prop-types */

// Third party dependencies.
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { BackHandler, KeyboardAvoidingView, Platform } from 'react-native';
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

// External dependencies.
import { useStyles } from '../../../hooks';

// Internal dependencies.
import styleSheet from './BottomSheet.styles';
import Logger from '../../../../util/Logger';
import {
  BottomSheetProps,
  BottomSheetRef,
  BottomSheetPostCallback,
} from './BottomSheet.types';
import BottomSheetOverlay from './foundation/BottomSheetOverlay/BottomSheetOverlay';
import BottomSheetDialog, {
  BottomSheetDialogRef,
} from './foundation/BottomSheetDialog';

/**
 * @deprecated Please update your code to use `BottomSheet` from `@metamask/design-system-react-native`.
 * The API may have changed — compare props before migrating.
 * @see {@link https://github.com/MetaMask/metamask-design-system/blob/main/packages/design-system-react-native/src/components/BottomSheet/README.md}
 * @see {@link https://github.com/MetaMask/metamask-design-system/blob/main/packages/design-system-react-native/MIGRATION.md#bottomsheet-component Migration docs}
 * @since @metamask/design-system-react-native@0.11.0
 */
const BottomSheet = forwardRef<BottomSheetRef, BottomSheetProps>(
  (
    {
      children,
      onClose,
      onOpen,
      style,
      isInteractable = true,
      shouldNavigateBack = true,
      isFullscreen = false,
      hideNotch = false,
      keyboardAvoidingViewEnabled = true,
      ...props
    },
    ref,
  ) => {
    const postCallback = useRef<BottomSheetPostCallback | undefined>(undefined);
    const bottomSheetDialogRef = useRef<BottomSheetDialogRef>(null);
    const didNavigateBackRef = useRef(false);
    const closeRequestedRef = useRef(false);
    const didRunPostCallbackRef = useRef(false);
    const { bottom: screenBottomPadding } = useSafeAreaInsets();
    const { styles } = useStyles(styleSheet, {
      screenBottomPadding,
    });
    const { y: frameY } = useSafeAreaFrame();
    const navigation = useNavigation<AppNavigationProp>();

    const onOpenCB = useCallback(() => {
      // Reset when the sheet is opened again.
      didNavigateBackRef.current = false;
      closeRequestedRef.current = false;
      didRunPostCallbackRef.current = false;

      onOpen?.(!!postCallback.current);
      const callback = postCallback.current;
      postCallback.current = undefined;
      callback?.();
    }, [onOpen]);

    const onCloseCB = useCallback(() => {
      if (shouldNavigateBack && !didNavigateBackRef.current) {
        didNavigateBackRef.current = true;
        if (navigation.isFocused()) {
          navigation.goBack();
        } else {
          Logger.log(
            '[BottomSheet] navigation.goBack skipped (screen not focused)',
          );
        }
      } else if (shouldNavigateBack && didNavigateBackRef.current) {
        Logger.log('[BottomSheet] navigation.goBack skipped (duplicate close)');
      }
      const callbackBeforeOnClose = postCallback.current;
      const hasCallbackBeforeOnClose = !!callbackBeforeOnClose;

      onClose?.(hasCallbackBeforeOnClose);

      // Overlay / hardware-back call `onCloseDialog` directly (no prior
      // `onCloseBottomSheet`), so `postCallback` may only be set inside `onClose`
      // (e.g. Perps handleClose → onCloseBottomSheet). Re-read after `onClose`.
      const finalCallback =
        postCallback.current ?? callbackBeforeOnClose ?? undefined;
      if (!didRunPostCallbackRef.current && finalCallback) {
        didRunPostCallbackRef.current = true;
        postCallback.current = undefined;
        finalCallback();
      }
    }, [navigation, onClose, shouldNavigateBack]);

    // Dismiss the sheet when Android back button is pressed.
    useEffect(() => {
      const hardwareBackPress = () => {
        if (!navigation.isFocused()) {
          return false;
        }
        isInteractable && bottomSheetDialogRef.current?.onCloseDialog();
        return true;
      };
      const backHandlerSubscription = BackHandler.addEventListener(
        'hardwareBackPress',
        hardwareBackPress,
      );
      return () => {
        backHandlerSubscription.remove();
      };
    }, [onCloseCB, isInteractable, navigation]);

    useImperativeHandle(ref, () => ({
      onCloseBottomSheet: (callback) => {
        if (closeRequestedRef.current) {
          Logger.log(
            '[BottomSheet] onCloseBottomSheet ignored (already closing)',
          );
          return;
        }

        closeRequestedRef.current = true;
        postCallback.current = callback;
        bottomSheetDialogRef.current?.onCloseDialog();
      },
      onOpenBottomSheet: (callback) => {
        // Opening resets close state; allow new close request afterwards.
        didNavigateBackRef.current = false;
        closeRequestedRef.current = false;
        didRunPostCallbackRef.current = false;
        postCallback.current = callback;
        bottomSheetDialogRef.current?.onOpenDialog();
      },
    }));

    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={
          Platform.OS === 'ios' ? -screenBottomPadding : frameY
        }
        style={styles.base}
        enabled={keyboardAvoidingViewEnabled}
        {...props}
      >
        <BottomSheetOverlay
          disabled={!isInteractable}
          onPress={() => {
            isInteractable && bottomSheetDialogRef.current?.onCloseDialog();
          }}
        />
        <BottomSheetDialog
          isInteractable={isInteractable}
          onClose={onCloseCB}
          onOpen={onOpenCB}
          ref={bottomSheetDialogRef}
          isFullscreen={isFullscreen}
          hideNotch={hideNotch}
          style={style}
          keyboardAvoidingViewEnabled={keyboardAvoidingViewEnabled}
        >
          {children}
        </BottomSheetDialog>
      </KeyboardAvoidingView>
    );
  },
);

export default BottomSheet;
