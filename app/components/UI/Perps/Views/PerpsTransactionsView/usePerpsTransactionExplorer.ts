import { useSelector } from 'react-redux';
import { strings } from '../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectSelectedInternalAccountByScope } from '../../../../../selectors/multichainAccounts/accounts';
import { trackBlockExplorerLinkClicked } from '../../../../../util/analytics/externalLinkTracking';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import createWebviewNavDetails from '../../../../Views/SimpleWebview/SimpleWebview.types';
import { usePerpsBlockExplorerUrl } from '../../hooks';

export function usePerpsTransactionExplorer(
  navigation: Pick<AppNavigationProp, 'navigate'>,
): () => void {
  const account = useSelector(selectSelectedInternalAccountByScope)('eip155:1');
  const { getExplorerUrl } = usePerpsBlockExplorerUrl();
  const analytics = useAnalytics();

  return () => {
    if (!account) {
      return;
    }

    const url = getExplorerUrl(account.address);
    if (!url) {
      return;
    }

    trackBlockExplorerLinkClicked(
      analytics.trackEvent.bind(analytics),
      analytics.createEventBuilder.bind(analytics),
      {
        location: 'perps_transaction_details',
        text: strings('perps.transactions.view_on_explorer'),
        url,
      },
    );
    navigation.navigate(...createWebviewNavDetails({ url }));
  };
}
