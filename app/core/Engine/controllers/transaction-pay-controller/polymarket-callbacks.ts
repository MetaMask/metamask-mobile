import {
  SignTypedDataVersion,
  type PersonalMessageParams,
  type TypedMessageParams,
} from '@metamask/keyring-controller';
import type { PolymarketCallbacks } from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/utils';

import {
  executeDepositWalletBatchAndWaitForCompletion,
  resolveDepositWalletAddress,
} from '../../../../components/UI/Predict/providers/polymarket/depositWallet';
import { withWalletBusyRetry } from '../../../../components/UI/Predict/providers/polymarket/walletBusyRetry';
import type { Signer } from '../../../../components/UI/Predict/providers/types';
import type { TransactionPayControllerInitMessenger } from '../../messengers/transaction-pay-controller-messenger';

export function createPolymarketCallbacks(
  initMessenger: TransactionPayControllerInitMessenger,
): PolymarketCallbacks {
  return {
    getDepositWalletAddress: ({ eoa }) => getDepositWalletAddress(eoa),

    submitDepositWalletBatch: ({ eoa, depositWallet, calls }) =>
      submitDepositWalletBatch(initMessenger, { eoa, depositWallet, calls }),
  };
}

async function getDepositWalletAddress(eoa: Hex): Promise<Hex> {
  return resolveDepositWalletAddress({ ownerAddress: eoa });
}

async function submitDepositWalletBatch(
  initMessenger: TransactionPayControllerInitMessenger,
  {
    eoa,
    depositWallet,
    calls,
  }: {
    eoa: Hex;
    depositWallet: Hex;
    calls: { target: Hex; data: Hex; value: string }[];
  },
): Promise<{ sourceHash: Hex }> {
  return withWalletBusyRetry(async () => {
    const sourceHash = await executeDepositWalletBatchAndWaitForCompletion({
      signer: createSigner(initMessenger, eoa),
      walletAddress: depositWallet,
      calls,
    });
    return { sourceHash };
  });
}

function createSigner(
  initMessenger: TransactionPayControllerInitMessenger,
  address: Hex,
): Signer {
  return {
    address,
    signTypedMessage: (
      params: TypedMessageParams,
      version: SignTypedDataVersion,
    ) =>
      initMessenger.call('KeyringController:signTypedMessage', params, version),
    signPersonalMessage: (params: PersonalMessageParams) =>
      initMessenger.call('KeyringController:signPersonalMessage', params),
  };
}
