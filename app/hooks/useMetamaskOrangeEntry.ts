import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';

import { strings } from '../../locales/i18n';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../components/UI/Money/constants/moneyEvents';
import { useMoneyAnalytics } from '../components/UI/Money/hooks/useMoneyAnalytics';
import { selectMoneyAccountAccessBlockReason } from '../components/UI/Money/selectors/visibility';
import useSubscriptions from '../components/hooks/useSubscriptions';
import Routes from '../constants/navigation/Routes';
import type { AppNavigationProp } from '../core/NavigationService/types';
import {
  MoneyAccountPlusEntry,
  resolveMoneyAccountPlusEntry,
  useMoneyAccountPlusAccessState,
} from './useMoneyAccountPlusAccess';
import { useHasProMembership } from './useHasProMembership';
import { useProSubscriptionEnabled } from './useProSubscriptionEnabled';

export interface UseMetamaskOrangeEntryResult {
  /**
   * True when the Pro flow is on and the label is already known. Home starts
   * the subscriptions fetch, so the row is present with the right copy when
   * the menu opens. It stays hidden until a membership is stored or the
   * fetch settles on a non-member. A blocked Money Account hides the join
   * row. An existing member still sees the row and can open Pro Hub.
   */
  showOrangeEntry: boolean;
  /** True when a stored Plus membership resolves to the hub entry. */
  isMember: boolean;
  /** Subscriber or join label, already localized. */
  label: string;
  /** Tracks the Accounts Menu Orange click and opens the hub or subscription flow. */
  onPress: () => void;
  /**
   * Opens the membership details page (Pro Hub Membership) for an existing
   * member. Falls back to the Money Account (Money Now) home when the
   * membership page is not available.
   */
  onPressMembership: () => void;
}

/**
 * Shared MetaMask Orange menu entry for Accounts Menu and the profile drawer.
 *
 * Visibility, copy, analytics, and destination stay identical across both
 * surfaces, including the `accounts_menu` navigation source.
 *
 * Routing follows `resolveMoneyAccountPlusEntry`, the rule Pro Hub and the
 * subscription screen also use. A stored membership shows "MetaMask Orange"
 * and opens Pro Hub. A settled non-member, including a leftover entitlement,
 * shows "Join MetaMask Orange" and opens Benefits. Home prefetches
 * subscriptions, so this hook only reads the stored result.
 */
export function useMetamaskOrangeEntry(): UseMetamaskOrangeEntryResult {
  const navigation = useNavigation<AppNavigationProp>();
  const { isProSubscriptionEnabled } = useProSubscriptionEnabled();
  const { access, isSubscriptionsSettled } = useMoneyAccountPlusAccessState();
  const accessBlockReason = useSelector(selectMoneyAccountAccessBlockReason);
  const isAccessOpen = accessBlockReason === undefined;
  const hasMembership = useHasProMembership();
  const { trackButtonClicked } = useMoneyAnalytics({
    screen_name: SCREEN_NAMES.ACCOUNTS_MENU,
  });
  // Home starts the subscriptions query when access is open. A blocked
  // country still fetches here so a restored member is not left hidden.
  useSubscriptions({
    enabled: isProSubscriptionEnabled && !isAccessOpen,
  });
  const entry = isProSubscriptionEnabled
    ? resolveMoneyAccountPlusEntry({
        access,
        hasMembership,
        isSubscriptionsSettled,
      })
    : MoneyAccountPlusEntry.Disabled;
  const isMember = entry === MoneyAccountPlusEntry.Hub;
  // Join stays hidden when Money Account is geo-blocked or turned off.
  const isKnownNonMember = entry === MoneyAccountPlusEntry.Join && isAccessOpen;
  const showOrangeEntry = isMember || isKnownNonMember;
  const labelKey = isKnownNonMember
    ? 'accounts_menu.join_metamask_orange'
    : 'accounts_menu.metamask_orange';

  const onPress = useCallback(() => {
    if (!isMember && !isKnownNonMember) {
      return;
    }

    // Members open the hub, including in a blocked country. Only a settled
    // non-member with open access opens Benefits.
    const destination = isKnownNonMember
      ? {
          button_intent: MONEY_BUTTON_INTENTS.GET_PRO,
          redirect_target: SCREEN_NAMES.PRO_SUBSCRIPTION,
          route: Routes.PRO_SUBSCRIPTION.ROOT,
        }
      : {
          button_intent: MONEY_BUTTON_INTENTS.OPEN_PRO_HUB,
          redirect_target: SCREEN_NAMES.PRO_HUB,
          route: Routes.PRO_HUB.ROOT,
        };

    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      component_name: COMPONENT_NAMES.ACCOUNTS_MENU_ORANGE,
      button_intent: destination.button_intent,
      label_key: labelKey,
      redirect_target: destination.redirect_target,
    });

    navigation.navigate(destination.route, {
      source: 'accounts_menu',
    });
  }, [isKnownNonMember, isMember, labelKey, navigation, trackButtonClicked]);

  const onPressMembership = useCallback(() => {
    if (!isMember) {
      return;
    }

    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      component_name: COMPONENT_NAMES.ACCOUNTS_MENU_ORANGE,
      button_intent: MONEY_BUTTON_INTENTS.OPEN_PRO_HUB,
      label_key: 'accounts_menu.membership',
      redirect_target: SCREEN_NAMES.PRO_HUB,
    });

    // Membership details lives on Pro Hub; fall back to Money (Money Now)
    // home when the membership page is unavailable.
    const membershipRoute = Routes.PRO_HUB?.MEMBERSHIP;
    if (membershipRoute) {
      navigation.navigate(membershipRoute, {
        source: 'accounts_menu',
      });
    } else {
      navigation.navigate(Routes.MONEY.HOME, {
        source: 'accounts_menu',
      });
    }
  }, [isMember, navigation, trackButtonClicked]);

  return {
    showOrangeEntry,
    isMember,
    label: strings(labelKey),
    onPress,
    onPressMembership,
  };
}
