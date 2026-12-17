import React, { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  Box,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import ButtonIconGlass from '../../../../../component-library/components-temp/ButtonIconGlass';
import GlassPopoverMenu, {
  type GlassPopoverAnchorRect,
} from '../../../../../component-library/components-temp/GlassPopoverMenu/GlassPopoverMenu';
import { strings } from '../../../../../../locales/i18n';
import AppConstants from '../../../../../core/AppConstants';
import Routes from '../../../../../constants/navigation/Routes';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';
import { openInAppBrowser } from '../../utils/openInAppBrowser';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { useSupportConsent } from '../../../../hooks/useSupportConsent';
import {
  BOTTOM_SHEET_NAMES,
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  MONEY_URLS,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { MoneyHeaderTestIds } from '../MoneyHeader/MoneyHeader.testIds';
import { MoneyMoreSheetTestIds } from '../MoneyMoreSheet/MoneyMoreSheet.testIds';

const POPOVER_WIDTH = 224;

interface MenuOption {
  label: string;
  icon: IconName;
  onPress: () => void;
  testID: string;
}

const MoneyMoreMenuButton = () => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();

  const { trackButtonClicked, trackBottomSheetViewed, trackSurfaceClicked } =
    useMoneyAnalytics({
      bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_MORE_SHEET,
    });
  const { openSupportWithConsent } = useSupportConsent();

  const triggerRef = useRef<View>(null);
  const pendingActionRef = useRef<(() => void) | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [anchor, setAnchor] = useState<GlassPopoverAnchorRect | null>(null);

  const handleOpen = useCallback(() => {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.ICON,
      button_intent: MONEY_BUTTON_INTENTS.OPEN_MORE_MENU,
      component_name: COMPONENT_NAMES.MONEY_MORE,
      redirect_target: BOTTOM_SHEET_NAMES.MONEY_MORE_SHEET,
    });

    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setIsOpen(true);
      trackBottomSheetViewed();
    });
  }, [trackButtonClicked, trackBottomSheetViewed]);

  const handleClose = useCallback(() => {
    pendingActionRef.current = null;
    setIsOpen(false);
  }, []);

  const handleModalDismiss = useCallback(() => {
    const nextAction = pendingActionRef.current;
    pendingActionRef.current = null;
    nextAction?.();
  }, []);

  const closeAndRun = useCallback((action: () => void) => {
    if (Platform.OS === 'ios') {
      pendingActionRef.current = action;
      setIsOpen(false);
    } else {
      setIsOpen(false);
      action();
    }
  }, []);

  const handleHowItWorks = useCallback(() => {
    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_MORE_SHEET_HOW_IT_WORKS,
      redirect_target: SCREEN_NAMES.MONEY_HOW_IT_WORKS,
    });

    closeAndRun(() => {
      navigation.navigate(Routes.MONEY.HOW_IT_WORKS as never);
    });
  }, [closeAndRun, navigation, trackSurfaceClicked]);

  const handleWhatYouGet = useCallback(() => {
    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_MORE_SHEET_WHAT_YOU_GET,
      redirect_target: MONEY_URLS.MONEY_LANDING,
    });

    closeAndRun(() => {
      openInAppBrowser(navigation, AppConstants.URLS.MONEY_LANDING);
    });
  }, [closeAndRun, navigation, trackSurfaceClicked]);

  const handleContactSupport = useCallback(() => {
    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_MORE_SHEET_CONTACT_SUPPORT,
      redirect_target: MONEY_URLS.METAMASK_SUPPORT,
    });

    closeAndRun(() => {
      openSupportWithConsent(
        (url) => openInAppBrowser(navigation, url),
        METAMASK_SUPPORT_URL,
      );
    });
  }, [closeAndRun, navigation, openSupportWithConsent, trackSurfaceClicked]);

  const options: MenuOption[] = [
    {
      label: strings('money.more_sheet.how_it_works'),
      icon: IconName.Book,
      onPress: handleHowItWorks,
      testID: MoneyMoreSheetTestIds.HOW_IT_WORKS_OPTION,
    },
    {
      label: strings('money.more_sheet.what_you_get'),
      icon: IconName.ArrowSquareOut,
      onPress: handleWhatYouGet,
      testID: MoneyMoreSheetTestIds.WHAT_YOU_GET_OPTION,
    },
    {
      label: strings('money.more_sheet.contact_support'),
      icon: IconName.Sms,
      onPress: handleContactSupport,
      testID: MoneyMoreSheetTestIds.CONTACT_SUPPORT_OPTION,
    },
  ];

  const menuContent = (
    <Box className="w-full py-1" testID={MoneyMoreSheetTestIds.CONTAINER}>
      {options.map((item, index) => (
        <React.Fragment key={item.testID}>
          {index > 0 ? <Box className="mx-3 h-px bg-border-muted" /> : null}
          <Pressable
            onPress={item.onPress}
            accessibilityRole="menuitem"
            accessibilityLabel={item.label}
            testID={item.testID}
            style={({ pressed }) =>
              tw.style(
                'h-12 flex-row items-center gap-3 px-4',
                pressed && 'bg-pressed',
              )
            }
          >
            <Icon
              name={item.icon}
              size={IconSize.Md}
              color={IconColor.IconDefault}
            />
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Regular}
              color={TextColor.TextDefault}
            >
              {item.label}
            </Text>
          </Pressable>
        </React.Fragment>
      ))}
    </Box>
  );

  return (
    <View ref={triggerRef} collapsable={false}>
      <ButtonIconGlass
        isCapsule
        iconName={IconName.MoreVertical}
        onPress={handleOpen}
        accessibilityLabel="Menu"
        testID={MoneyHeaderTestIds.MENU_BUTTON}
      />
      <GlassPopoverMenu
        visible={isOpen}
        anchor={anchor}
        width={POPOVER_WIDTH}
        accessibilityLabel="Menu"
        onClose={handleClose}
        onDismiss={handleModalDismiss}
      >
        {menuContent}
      </GlassPopoverMenu>
    </View>
  );
};

export default MoneyMoreMenuButton;
