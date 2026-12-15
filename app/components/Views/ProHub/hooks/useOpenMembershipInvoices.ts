import { createWebviewNavDetails } from '../../../../util/navigation/webviewNavigation';
import { useCallback, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import Routes from '../../../../constants/navigation/Routes';
import Engine from '../../../../core/Engine';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { ensureError } from '../../../../util/errorUtils';
import Logger from '../../../../util/Logger';
import { strings } from '../../../../../locales/i18n';

export interface UseOpenMembershipInvoicesResult {
  openInvoices: () => Promise<void>;
  isOpening: boolean;
  errorMessage: string | null;
}

/**
 * True when the billing portal address is an https URL.
 *
 * The subscription API returns a Stripe Billing Portal session URL. Anything
 * else is not opened.
 *
 * @param url - Address returned by `getBillingPortalUrl`.
 * @returns Whether the address can be opened.
 */
const isBillingPortalUrl = (url: string): boolean => {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * Opens the Stripe billing portal for the signed-in subscription customer in
 * the in-app webview. The webview opens over the current screen, so the user
 * stays in the app and Back returns to the membership screen.
 *
 * Uses the same controller call as Shield: `getBillingPortalUrl` requests a
 * portal session and this hook opens the returned https URL.
 *
 * @returns Open callback, in-flight state, and a localized failure message.
 */
export function useOpenMembershipInvoices(): UseOpenMembershipInvoicesResult {
  const navigation = useNavigation<AppNavigationProp>();
  const [isOpening, setIsOpening] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isOpeningRef = useRef(false);

  const openInvoices = useCallback(async () => {
    if (isOpeningRef.current) {
      return;
    }

    isOpeningRef.current = true;
    setIsOpening(true);
    setErrorMessage(null);

    try {
      let url: string;
      try {
        ({ url } =
          await Engine.context.SubscriptionController.getBillingPortalUrl());
      } catch (error) {
        Logger.error(
          ensureError(error, 'useOpenMembershipInvoices.getBillingPortalUrl'),
          {
            tags: {
              feature: 'money_account_plus',
              operation: 'get_billing_portal_url',
            },
          },
        );
        setErrorMessage(strings('pro_hub.membership.invoices_failed'));
        return;
      }

      if (!isBillingPortalUrl(url)) {
        Logger.error(
          ensureError(
            new Error(
              'Membership invoices returned a non-https billing portal URL',
            ),
            'useOpenMembershipInvoices.invalidBillingPortalUrl',
          ),
          {
            tags: {
              feature: 'money_account_plus',
              operation: 'get_billing_portal_url',
            },
          },
        );
        setErrorMessage(strings('pro_hub.membership.invoices_failed'));
        return;
      }

      try {
        navigation.navigate(
          ...createWebviewNavDetails({
            url,
            title: strings('pro_hub.membership.invoices'),
            hideShareButton: true,
            useGlassHeader: true,
          }),
        );
      } catch (error) {
        Logger.error(
          ensureError(error, 'useOpenMembershipInvoices.openBillingPortal'),
          {
            tags: {
              feature: 'money_account_plus',
              operation: 'open_billing_portal',
            },
          },
        );
        setErrorMessage(strings('pro_hub.membership.invoices_failed'));
      }
    } finally {
      isOpeningRef.current = false;
      setIsOpening(false);
    }
  }, [navigation]);

  return { openInvoices, isOpening, errorMessage };
}
