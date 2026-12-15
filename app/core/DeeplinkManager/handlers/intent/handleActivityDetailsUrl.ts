import type { CaipChainId } from '@metamask/utils';
import type { ActivityDetailsParams } from '../../../../components/Views/ActivityDetails/ActivityDetails.types';
import Routes from '../../../../constants/navigation/Routes';
import {
  selectInternalEvmAccounts,
  selectSelectedInternalAccount,
} from '../../../../selectors/accountsController';
import { areAddressesEqual } from '../../../../util/address';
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

  const selectedAccount = selectSelectedInternalAccount(state);
  const prepare =
    selectedAccount?.id !== matchingAccount.id
      ? (): void => {
          Engine.context.AccountTreeController.setSelectedAccountGroupByAccountId(
            matchingAccount.id,
          );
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
