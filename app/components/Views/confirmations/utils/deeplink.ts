import {
  CHAIN_IDS,
  TransactionType,
  WalletDevice,
  type TransactionParams,
  type SecurityAlertResponse,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import { toHex } from '@metamask/controller-utils';
import { ParseOutput } from 'eth-url-parser';
import { v4 as uuid } from 'uuid';

import { addTransaction } from '../../../../util/transaction-controller';
import {
  generateApprovalData,
  generateTransferData,
} from '../../../../util/transactions';
import { safeToChecksumAddress } from '../../../../util/address';
import { ETH_ACTIONS } from '../../../../constants/deeplinks';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import ppomUtil from '../../../../lib/ppom/ppom-util';

export type DeeplinkRequest = ParseOutput & { origin: string };

const getNetworkClientIdForChainId = (chainId: Hex) => {
  const { NetworkController } = Engine.context;
  const networkClientId =
    NetworkController.findNetworkClientIdByChainId(chainId);
  if (!networkClientId) {
    throw new Error(`Unable to find network with chain id ${chainId}`);
  }
  return networkClientId;
};

/**
 * Chain a deeplink request runs on. Without a chain in the link, approvals
 * keep the selected network and every other request falls back to mainnet.
 */
export function getDeeplinkChainId({
  chain_id,
  function_name,
}: Pick<ParseOutput, 'chain_id' | 'function_name'>): Hex {
  if (chain_id) {
    return toHex(chain_id);
  }

  if (function_name === ETH_ACTIONS.APPROVE) {
    const { NetworkController } = Engine.context;
    return NetworkController.getNetworkClientById(
      NetworkController.state.selectedNetworkClientId,
    ).configuration.chainId;
  }

  return CHAIN_IDS.MAINNET;
}

// This will prevent back to back deeplink requests
// It will be removed once `DeeplinkManager.parse` is called once per request
let isAddingDeeplinkTransaction = false;

export async function addTransactionForDeeplink({
  chain_id,
  function_name,
  parameters,
  target_address,
  origin,
}: DeeplinkRequest) {
  const { AccountsController } = Engine.context;

  // Temporary solution for preventing back to back deeplink requests
  if (isAddingDeeplinkTransaction) {
    Logger.log('Cannot add another deeplink transaction');
    return;
  }

  isAddingDeeplinkTransaction = true;

  try {
    const selectedAccountAddress =
      AccountsController.getSelectedAccount().address;

    const chainId = getDeeplinkChainId({ chain_id, function_name });
    const networkClientId = getNetworkClientIdForChainId(chainId);
    const from = safeToChecksumAddress(selectedAccountAddress) as string;
    const to = safeToChecksumAddress(target_address);
    const checkSummedParamAddress = safeToChecksumAddress(
      parameters?.address ?? '',
    );

    const isApprove = function_name === ETH_ACTIONS.APPROVE;
    const isErc20Transfer = function_name === ETH_ACTIONS.TRANSFER;

    let txParams: TransactionParams;
    let transactionType: TransactionType;
    if (isApprove) {
      txParams = {
        from,
        to,
        value: '0x0',
        data: generateApprovalData({
          spender: checkSummedParamAddress ?? null,
          value: toHex(parameters?.uint256 as string),
        }),
      };
      transactionType = TransactionType.tokenMethodApprove;
    } else if (isErc20Transfer) {
      txParams = {
        from,
        to,
        data: generateTransferData('transfer', {
          toAddress: checkSummedParamAddress,
          amount: toHex(parameters?.uint256 as string),
        }),
      };
      transactionType = TransactionType.tokenMethodTransfer;
    } else {
      txParams = {
        from,
        to,
        value: toHex(parameters?.value as string),
      };
      transactionType = TransactionType.simpleSend;
    }

    const securityAlertResponse = validateWithPPOM({
      txParams,
      origin,
      chainId,
      networkClientId,
    });

    await addTransaction(txParams, {
      ...(isApprove && { deviceConfirmedOn: WalletDevice.MM_MOBILE }),
      networkClientId,
      origin,
      type: transactionType,
      securityAlertResponse,
    });
  } finally {
    isAddingDeeplinkTransaction = false;
  }
}

export function validateWithPPOM({
  txParams,
  origin,
  chainId,
  networkClientId,
}: {
  txParams: TransactionParams;
  origin: string;
  chainId: Hex;
  networkClientId: string;
}) {
  const securityAlertId = uuid();
  ppomUtil.validateRequest(
    {
      id: securityAlertId,
      jsonrpc: '2.0',
      method: 'eth_sendTransaction',
      origin,
      params: [txParams],
    },
    {
      transactionMeta: {
        chainId,
        networkClientId,
        txParams,
      } as TransactionMeta,
      securityAlertId,
    },
  );
  return { securityAlertId } as SecurityAlertResponse;
}
