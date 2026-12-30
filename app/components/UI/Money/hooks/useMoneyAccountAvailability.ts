import { useCallback, useEffect, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';
import { selectMoneyAccountAccessBlockReason } from '../selectors/visibility';
import {
  assertMoneyAccountAccessibleFromReason,
  type MoneyAccountAccessBlockReason,
} from '../utils/moneyAccountAccess';

interface MoneyAccountAccessNoticeNavigation {
  navigate(
    screen: typeof Routes.MONEY.MODALS.ROOT,
    params: { screen: typeof Routes.MONEY.MODALS.GEO_BLOCK_SHEET },
  ): void;
  navigate(
    screen: typeof Routes.MONEY.MODALS.DEEPLINK_MODAL,
    params: { title: string; description: string },
  ): void;
}

export const navigateToMoneyAccountAccessNotice = (
  navigation: MoneyAccountAccessNoticeNavigation,
  reason: MoneyAccountAccessBlockReason,
): void => {
  if (reason === 'geo_blocked') {
    navigation.navigate(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.GEO_BLOCK_SHEET,
    });
    return;
  }

  navigation.navigate(Routes.MONEY.MODALS.DEEPLINK_MODAL, {
    title: strings('money.deeplink_modal.money_account_disabled.title'),
    description: strings(
      'money.deeplink_modal.money_account_disabled.description',
    ),
  });
};

export const useMoneyAccountAvailability = () => {
  const accessBlockReason = useSelector(selectMoneyAccountAccessBlockReason);
  const assertMoneyAccountAccessible = useCallback(
    () => assertMoneyAccountAccessibleFromReason(accessBlockReason),
    [accessBlockReason],
  );

  return {
    accessBlockReason,
    isMoneyAccountAccessible: accessBlockReason === undefined,
    assertMoneyAccountAccessible,
  };
};

export const useMoneyAccountAccessRedirect = (): boolean => {
  const navigation = useNavigation<AppNavigationProp>();
  const { accessBlockReason, isMoneyAccountAccessible } =
    useMoneyAccountAvailability();
  const lastRedirectedReason = useRef<
    MoneyAccountAccessBlockReason | undefined
  >(undefined);

  useEffect(() => {
    if (!accessBlockReason) {
      lastRedirectedReason.current = undefined;
      return;
    }

    if (lastRedirectedReason.current === accessBlockReason) {
      return;
    }

    lastRedirectedReason.current = accessBlockReason;
    navigateToMoneyAccountAccessNotice(navigation, accessBlockReason);
  }, [accessBlockReason, navigation]);

  return isMoneyAccountAccessible;
};
