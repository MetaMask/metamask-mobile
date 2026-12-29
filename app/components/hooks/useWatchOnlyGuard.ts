import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { selectSelectedInternalAccountFormattedAddress } from '../../selectors/accountsController';
import { strings } from '../../../locales/i18n';
import { isWatchOnlyAccount } from '../../util/address';
import { isWatchOnlyAccountsBuildEnabled } from '../../constants/featureFlags';

/**
 * Refuses write actions while the selected account is a dev-only watch-only
 * account: `guard()` shows the watch-only message and returns `true`.
 */
export function useWatchOnlyGuard() {
  const selectedAddress = useSelector(
    selectSelectedInternalAccountFormattedAddress,
  );

  const guard = useCallback(() => {
    if (
      !isWatchOnlyAccountsBuildEnabled() ||
      !selectedAddress ||
      !isWatchOnlyAccount(selectedAddress)
    ) {
      return false;
    }
    toast({
      title: strings('watch_only.blocked_title'),
      description: strings('watch_only.blocked_message'),
      severity: ToastSeverity.Default,
      hasNoTimeout: false,
    });
    return true;
  }, [selectedAddress]);

  return { guard };
}
