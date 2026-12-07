import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { Modal, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { FullWindowOverlay } from 'react-native-screens';
import {
  BottomSheet,
  BottomSheetFooter,
  Box,
  ButtonSize,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import ModalSafeAreaProvider from '../../../../../component-library/components-temp/ModalSafeAreaProvider';
import Routes from '../../../../../constants/navigation/Routes';
import NavigationService from '../../../../../core/NavigationService';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useSupportConsent } from '../../../../hooks/useSupportConsent';
import { openContactSupportWebview } from '../../../../UI/Rewards/utils/openContactSupportWebview';
import {
  NotificationMoment,
  playNotification,
} from '../../../../../util/haptics';
import { PaymentFailedSheetTestIds } from './PaymentFailedSheet.testIds';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

import {
  ProvisionalPaymentTransition,
  type PaymentFailedSheetTransition,
} from '../../utils/proSubscriptionPaymentStatus';

const COPY = {
  [ProvisionalPaymentTransition.Failed]: {
    title: 'pro_subscription.payment.failed_title',
    body: 'pro_subscription.payment.failed_body',
    action: 'pro_subscription.payment.try_again',
  },
  [ProvisionalPaymentTransition.Ended]: {
    title: 'pro_subscription.payment.ended_title',
    body: 'pro_subscription.payment.ended_body',
    action: 'pro_subscription.payment.join_again',
  },
} as const;

interface PaymentFailedSheetProps {
  transition: PaymentFailedSheetTransition;
  onClose: () => void;
}

/**
 * Shown when a provisional membership payment does not complete.
 *
 * The monitor lives inside Main, and a processing checkout replaces onto
 * Pro Hub above that screen. iOS draws this sheet in its own window; Android
 * FullWindowOverlay is only a view, so it uses a transparent modal instead.
 * The parent mounts this component only while the sheet is open, so the iOS
 * overlay is not left up over the app accessibility tree.
 */
const PaymentFailedSheet = ({
  transition,
  onClose,
}: PaymentFailedSheetProps) => {
  const copy = COPY[transition];
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const { openSupportWithConsent } = useSupportConsent();
  const isClosingRef = useRef(false);
  // The close callback runs after the dismiss animation, with the transition
  // from the tap. This ref holds the latest one, so a plan that ends mid-dismiss
  // skips Add money. Layout effect updates it before that callback can run.
  const latestTransitionRef = useRef(transition);

  useLayoutEffect(() => {
    latestTransitionRef.current = transition;
  }, [transition]);

  useEffect(() => {
    playNotification(NotificationMoment.Error).catch(() => undefined);
  }, []);

  const closeSheet = useCallback(
    (afterClose?: () => void) => {
      if (isClosingRef.current) {
        return;
      }
      isClosingRef.current = true;
      sheetRef.current?.onCloseBottomSheet(() => {
        onClose();
        if (latestTransitionRef.current === transition) {
          afterClose?.();
        }
      });
    },
    [onClose, transition],
  );

  const handleClose = useCallback(() => closeSheet(), [closeSheet]);

  const handleTryAgain = useCallback(() => {
    closeSheet(() => {
      if (transition === ProvisionalPaymentTransition.Ended) {
        NavigationService.navigation.navigate(Routes.PRO_SUBSCRIPTION.ROOT);
        return;
      }
      NavigationService.navigation.navigate(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
      });
    });
  }, [closeSheet, transition]);

  const handleContactSupport = useCallback(() => {
    closeSheet(() => {
      openSupportWithConsent((url) =>
        openContactSupportWebview(navigation, url),
      );
    });
  }, [closeSheet, navigation, openSupportWithConsent]);

  const primaryButtonProps = useMemo(
    () => ({
      children: strings(copy.action),
      onPress: handleTryAgain,
      testID: PaymentFailedSheetTestIds.TRY_AGAIN,
      size: ButtonSize.Lg,
    }),
    [copy.action, handleTryAgain],
  );

  const sheet = (
    <ModalSafeAreaProvider>
      <GestureHandlerRootView style={tw.style('flex-1')}>
        <BottomSheet
          ref={sheetRef}
          testID={PaymentFailedSheetTestIds.SHEET}
          keyboardAvoidingViewEnabled={false}
          onClose={onClose}
        >
          <BottomSheetHeaderGlass
            isGlass={isGlassHeader}
            onClose={handleClose}
            closeButtonProps={{
              testID: PaymentFailedSheetTestIds.CLOSE,
            }}
          >
            <Box className="flex-row items-center gap-2">
              <Icon
                name={IconName.Danger}
                color={IconColor.ErrorDefault}
                size={IconSize.Lg}
              />
              <Text
                variant={TextVariant.HeadingSm}
                testID={PaymentFailedSheetTestIds.TITLE}
              >
                {strings(copy.title)}
              </Text>
            </Box>
          </BottomSheetHeaderGlass>
          <Box className="px-4">
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              testID={PaymentFailedSheetTestIds.BODY}
            >
              {strings(copy.body)}
            </Text>
          </Box>
          <BottomSheetFooter
            primaryButtonProps={primaryButtonProps}
            secondaryButtonProps={
              transition === ProvisionalPaymentTransition.Ended
                ? {
                    children: strings('pro_hub.membership.contact_support'),
                    onPress: handleContactSupport,
                    testID: PaymentFailedSheetTestIds.CONTACT_SUPPORT,
                    size: ButtonSize.Lg,
                  }
                : undefined
            }
            className="pt-6"
          />
        </BottomSheet>
      </GestureHandlerRootView>
    </ModalSafeAreaProvider>
  );

  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{sheet}</FullWindowOverlay>;
  }

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      presentationStyle="overFullScreen"
      onRequestClose={handleClose}
    >
      {sheet}
    </Modal>
  );
};

export default PaymentFailedSheet;
