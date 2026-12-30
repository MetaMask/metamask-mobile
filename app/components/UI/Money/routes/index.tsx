import React, { useCallback } from 'react';
import {
  getFocusedRouteNameFromRoute,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import Routes from '../../../../constants/navigation/Routes';
import {
  clearNativeStackNavigatorOptions,
  transparentModalScreenOptions,
} from '../../../../constants/navigation/clearStackNavigatorOptions';
import { useTheme } from '../../../../util/theme';
import MoneyHomeView from '../Views/MoneyHomeView';
import MoneyHowItWorksView from '../Views/MoneyHowItWorksView';
import MoneyAddMoneySheet from '../components/MoneyAddMoneySheet';
import MoneyMoreSheet from '../components/MoneyMoreSheet';
import MoneyTransferSheet from '../components/MoneyTransferSheet';
import MoneyApyInfoSheet from '../components/MoneyApyInfoSheet';
import MoneyEstimatedBalanceSheet from '../components/MoneyEstimatedBalanceSheet';
import MoneyEarningsInfoSheet from '../components/MoneyEarningsInfoSheet';
import MoneyBalanceInfoSheet from '../components/MoneyBalanceInfoSheet';
import MoneyLinkCardSheet from '../components/MoneyLinkCardSheet';
import MoneyEarnCryptoInfoSheet from '../components/MoneyEarnCryptoInfoSheet';
import MoneyTooltipSheet from '../components/MoneyTooltipSheet';
import { Confirm } from '../../../Views/confirmations/components/confirm';
import { useEmptyNavHeaderForConfirmations } from '../../../Views/confirmations/hooks/ui/useEmptyNavHeaderForConfirmations';
import { useUpgradeMoneyAccountOnFocus } from '../hooks/useUpgradeMoneyAccountOnFocus';
import MoneyGeoBlockSheet from '../components/MoneyGeoBlockSheet/MoneyGeoBlockSheet';
import {
  MoneyMfaEnabledSheet,
  MoneyMfaPromptSheet,
  MoneyMfaSettingUpSheet,
  MoneyMfaTurnOffSheet,
} from '../components/MoneyMfa';
import MoneyDeeplinkModal from '../components/MoneyDeeplinkModal/MoneyDeeplinkModal';
import type {
  MoneyConfirmationsNavigationParamList,
  MoneyModalsNavigationParamList,
  MoneyScreensStackParamList,
} from '../types/navigation';
import Engine from '../../../../core/Engine';
import { strings } from '../../../../../locales/i18n';
import { selectMoneyEnableMoneyAccountFlag } from '../selectors/featureFlags';
import { selectHasOpenOfframpMarket } from '../../Ramp/Views/VirtualBankAccount/vbaMarket';
import BankWithdrawPlaceholder from '../../Ramp/Views/BankWithdraw/BankWithdrawPlaceholder';
import BankWithdrawUnavailableSheet from '../../Ramp/Views/BankWithdraw/BankWithdrawUnavailableSheet';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';

const TabStack = createNativeStackNavigator<MoneyScreensStackParamList>();
const ConfirmationStack =
  createNativeStackNavigator<MoneyConfirmationsNavigationParamList>();
const ModalStack = createNativeStackNavigator<MoneyModalsNavigationParamList>();

// For Money screens that require bottom navbar.
const MoneyTabScreenStack = () => {
  const { colors } = useTheme();

  useUpgradeMoneyAccountOnFocus();

  return (
    <TabStack.Navigator
      initialRouteName={Routes.MONEY.HOME}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background.default },
      }}
    >
      <TabStack.Screen
        name={Routes.MONEY.HOME}
        component={MoneyHomeView}
        listeners={{
          focus: () => {
            if (Engine.context.CardController.state.isAuthenticated) {
              Engine.context.CardController.fetchCardHomeData();
            }
          },
        }}
      />
      <TabStack.Screen
        name={Routes.MONEY.HOW_IT_WORKS}
        component={MoneyHowItWorksView}
      />
    </TabStack.Navigator>
  );
};

// We separate the confirmation screen so we can define it separately in the MainNavigator outside of the HomeTabs.
// This way we don't want to show the bottom navbar.
const MoneyConfirmationScreenStack = () => {
  const { colors } = useTheme();
  const emptyNavHeaderOptions = useEmptyNavHeaderForConfirmations();

  useUpgradeMoneyAccountOnFocus();

  return (
    <ConfirmationStack.Navigator
      initialRouteName={Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background.default },
      }}
    >
      <ConfirmationStack.Screen
        name={Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS}
        options={emptyNavHeaderOptions}
        component={Confirm}
      />
    </ConfirmationStack.Navigator>
  );
};

// Money modals are reachable without the Money tab (e.g. Card Home's "Add
// money" action), so this stack must also kick off the account upgrade —
// opening any Money sheet except the 2FA ones is the user's signal of intent.
const MFA_SHEETS: ReadonlySet<string> = new Set([
  Routes.MONEY.MODALS.MFA_PROMPT_SHEET,
  Routes.MONEY.MODALS.MFA_ENABLED_SHEET,
  Routes.MONEY.MODALS.MFA_SETTING_UP_SHEET,
  Routes.MONEY.MODALS.MFA_TURN_OFF_SHEET,
]);

const MoneyModalStack = () => {
  const route = useRoute();
  const focusedSheet =
    getFocusedRouteNameFromRoute(route) ??
    (route.params as { screen?: string } | undefined)?.screen;

  useUpgradeMoneyAccountOnFocus({
    enabled: !focusedSheet || !MFA_SHEETS.has(focusedSheet),
  });
  const hasOpenOfframpMarket = useSelector(selectHasOpenOfframpMarket);

  return (
    <ModalStack.Navigator
      screenOptions={{
        ...clearNativeStackNavigatorOptions,
        ...transparentModalScreenOptions,
      }}
    >
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.ADD_MONEY_SHEET}
        component={MoneyAddMoneySheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.MORE_SHEET}
        component={MoneyMoreSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.TRANSFER_MONEY_SHEET}
        component={MoneyTransferSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.APY_INFO_SHEET}
        component={MoneyApyInfoSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.ESTIMATED_BALANCE_SHEET}
        component={MoneyEstimatedBalanceSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.EARNINGS_INFO_SHEET}
        component={MoneyEarningsInfoSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.MONEY_BALANCE_INFO_SHEET}
        component={MoneyBalanceInfoSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.LINK_CARD_SHEET}
        component={MoneyLinkCardSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.EARN_CRYPTO_INFO_SHEET}
        component={MoneyEarnCryptoInfoSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.TOOLTIP_SHEET}
        component={MoneyTooltipSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.GEO_BLOCK_SHEET}
        component={MoneyGeoBlockSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.MFA_PROMPT_SHEET}
        component={MoneyMfaPromptSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.MFA_ENABLED_SHEET}
        component={MoneyMfaEnabledSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.MFA_SETTING_UP_SHEET}
        component={MoneyMfaSettingUpSheet}
        options={{ headerShown: false }}
      />
      <ModalStack.Screen
        name={Routes.MONEY.MODALS.MFA_TURN_OFF_SHEET}
        component={MoneyMfaTurnOffSheet}
        options={{ headerShown: false }}
      />
      {hasOpenOfframpMarket && (
        <>
          <ModalStack.Screen
            name={Routes.MONEY.MODALS.BANK_WITHDRAW_RECIPIENT_SHEET}
            component={BankWithdrawPlaceholder}
            options={{ headerShown: false }}
          />
          <ModalStack.Screen
            name={Routes.MONEY.MODALS.BANK_WITHDRAW_UNAVAILABLE_SHEET}
            component={BankWithdrawUnavailableSheet}
            options={{ headerShown: false }}
          />
        </>
      )}
    </ModalStack.Navigator>
  );
};

const MoneyModalGateway = () => {
  const isMoneyAccountEnabled = useSelector(selectMoneyEnableMoneyAccountFlag);
  const navigation = useNavigation<AppNavigationProp>();

  const handleDismiss = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  if (!isMoneyAccountEnabled) {
    return (
      <MoneyDeeplinkModal
        content={{
          title: strings('money.deeplink_modal.money_account_disabled.title'),
          description: strings(
            'money.deeplink_modal.money_account_disabled.description',
          ),
        }}
        onDismiss={handleDismiss}
      />
    );
  }

  return <MoneyModalStack />;
};

export {
  MoneyConfirmationScreenStack,
  MoneyModalGateway,
  MoneyModalStack,
  MoneyTabScreenStack,
};
