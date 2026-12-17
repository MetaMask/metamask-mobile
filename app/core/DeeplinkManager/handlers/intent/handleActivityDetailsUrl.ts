import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import type { CaipChainId } from '@metamask/utils';
import { AccessibilityInfo } from 'react-native';
import { strings } from '../../../../../locales/i18n';
import type { ActivityDetailsParams } from '../../../../components/Views/ActivityDetails/ActivityDetails.types';
import Routes from '../../../../constants/navigation/Routes';
import {
  selectInternalEvmAccounts,
  selectSelectedInternalAccount,
} from '../../../../selectors/accountsController';
import {
  selectAccountToGroupMap,
  selectSelectedAccountGroupId,
} from '../../../../selectors/multichainAccounts/accountTreeController';
import {
  areAddressesEqual,
  renderShortAddress,
} from '../../../../util/address';
import { parseHex } from '../../../../util/notifications/pushNotificationDeeplink';
import {
  cancelDeeplinkProcessedTrace,
  type DeeplinkTraceToken,
} from '../../../Performance/DeeplinkPerformance';
import Logger from '../../../../util/Logger';
import Engine from '../../../Engine';
import ReduxService from '../../../redux';
import type { DeeplinkIntent } from '../../types/DeeplinkIntent';
import { executeDeeplinkIntent } from '../../utils/executeDeeplinkIntent';

interface CreateActivityDetailsDeeplinkIntentParams {
  activityDetailsPath: string;
}

interface HandleWalletActivityPushParams {
  activityDetailsPath: string;
  mode: 'execute' | 'resolve';
  handled: () => void;
  processedTraceToken: DeeplinkTraceToken | null;
}

const parseEvmCaipChainId = (rawChainId: string | null): CaipChainId | null => {
  const trimmed = rawChainId?.trim();
  return trimmed && /^eip155:[1-9]\d*$/.test(trimmed)
    ? (trimmed as CaipChainId)
    : null;
};

const showSwitchedAccountToast = (accountName: string): void => {
  const title = strings('notifications.switched_account_toast_title', {
    accountName,
  });
  const description = strings(
    'notifications.switched_account_toast_description',
  );
  try {
    toast({
      title,
      description,
      severity: ToastSeverity.Default,
      hasNoTimeout: false,
      showCloseButton: false,
    });
    AccessibilityInfo.announceForAccessibility(`${title}. ${description}`);
  } catch {
    // Toaster is registered at app root; ignore if it is not mounted yet.
  }
};

/**
 * Push-only intent for EVM transaction Activity Details.
 *
 * Expected query: `?chainId=eip155:137&txHash=0x...&accountAddress=0x...`
 */
export const createActivityDetailsDeeplinkIntent = ({
  activityDetailsPath,
}: CreateActivityDetailsDeeplinkIntentParams): DeeplinkIntent | null => {
  const query = activityDetailsPath?.includes('?')
    ? activityDetailsPath.split('?')[1]
    : '';
  const urlParams = new URLSearchParams(query);

  const chainId = parseEvmCaipChainId(urlParams.get('chainId'));
  const txHash = parseHex(urlParams.get('txHash'), 66);
  const accountAddress = parseHex(urlParams.get('accountAddress'), 42);

  if (!chainId || !txHash || !accountAddress) {
    return null;
  }

  const state = ReduxService.store.getState();
  const matchingAccount = selectInternalEvmAccounts(state).find((account) =>
    areAddressesEqual(account.address, accountAddress),
  );

  if (!matchingAccount) {
    return null;
  }

  const matchingGroup = selectAccountToGroupMap(state)[matchingAccount.id];
  const selectedGroupId = selectSelectedAccountGroupId(state);
  const selectedAccount = selectSelectedInternalAccount(state);
  const shouldSwitch = matchingGroup?.id
    ? selectedGroupId !== matchingGroup.id
    : selectedAccount?.id !== matchingAccount.id;

  const prepare = shouldSwitch
    ? (): void => {
        Engine.context.AccountTreeController.setSelectedAccountGroupByAccountId(
          matchingAccount.id,
        );
        const accountName =
          matchingGroup?.metadata?.name?.trim() ||
          matchingAccount.metadata?.name?.trim() ||
          renderShortAddress(matchingAccount.address);
        showSwitchedAccountToast(accountName);
      }
    : undefined;

  const params: ActivityDetailsParams = {
    chainId,
    txIdentifier: txHash,
  };

  return {
    target: {
      type: 'main-stack',
      routeName: Routes.ACTIVITY_DETAILS,
      params,
    },
    ...(prepare ? { prepare } : {}),
  };
};

export const handleWalletActivityPush = ({
  activityDetailsPath,
  mode,
  handled,
  processedTraceToken,
}: HandleWalletActivityPushParams): boolean | DeeplinkIntent | null => {
  const intent = createActivityDetailsDeeplinkIntent({ activityDetailsPath });
  if (mode === 'resolve') {
    handled();
    return intent;
  }

  if (!intent) {
    cancelDeeplinkProcessedTrace({
      reason: 'unresolved',
      traceToken: processedTraceToken,
    });
    return false;
  }

  executeDeeplinkIntent(intent).catch((error) => {
    Logger.error(
      error as Error,
      'DeepLinkManager: error in wallet activity push flow',
    );
    cancelDeeplinkProcessedTrace({
      reason: 'error',
      traceToken: processedTraceToken,
    });
  });
  handled();
  return true;
};
