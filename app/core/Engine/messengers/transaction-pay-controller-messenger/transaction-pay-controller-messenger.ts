import { TransactionPayControllerMessenger } from '@metamask/transaction-pay-controller';
import { RootMessenger } from '../../types';
import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import { DelegationControllerSignDelegationAction } from '@metamask/delegation-controller';
import {
  KeyringControllerGetStateAction,
  KeyringControllerSignEip7702AuthorizationAction,
  KeyringControllerSignPersonalMessageAction,
  KeyringControllerSignTypedMessageAction,
  KeyringControllerUnlockEvent,
} from '@metamask/keyring-controller';
import { TransactionControllerIsAtomicBatchSupportedAction } from '@metamask/transaction-controller';
import { NetworkControllerGetNetworkConfigurationByChainIdAction } from '@metamask/network-controller';
import { RemoteFeatureFlagControllerGetStateAction } from '@metamask/remote-feature-flag-controller';

export function getTransactionPayControllerMessenger(
  rootMessenger: RootMessenger<
    Exclude<
      MessengerActions<TransactionPayControllerMessenger>,
      { type: 'SentinelApiService:getVaultWhitelistSignature' }
    >,
    MessengerEvents<TransactionPayControllerMessenger>
  >,
): TransactionPayControllerMessenger {
  const messenger: TransactionPayControllerMessenger = new Messenger({
    namespace: 'TransactionPayController',
    // @ts-expect-error Preview transaction-pay-controller pulls sentinel-api-service 2.4.0 while app uses 2.3.0.
    parent: rootMessenger,
  });

  rootMessenger.delegate({
    actions: [
      'AccountTreeController:getState',
      'AccountsController:getState',
      'AccountTreeController:getAccountContext',
      'AccountTreeController:getAccountGroupObject',
      'AssetsController:getState',
      'GasFeeController:getState',
      'NetworkController:findNetworkClientIdByChainId',
      'NetworkController:getNetworkClientById',
      'NetworkController:getNetworkConfigurationByChainId',
      'NetworkController:getState',
      // TODO: temporary cast. Remove it once this app depends on a
      // `@metamask/transaction-pay-controller` release with MetaMask/core#11730,
      // which adds this action to the controller types.
      'PerpsController:submitLighterTransfer' as never,
      'RampsController:getOrder',
      'RampsController:getQuoteWithFees',
      'RampsController:getState',
      'RemoteFeatureFlagController:getState',
      'SentinelApiService:simulateTransactions',
      'TransactionController:addTransactionBatch',
      'TransactionController:estimateGas',
      'TransactionController:estimateGasBatch',
      'TransactionController:failTransaction',
      'TransactionController:finalizeResumedTransaction',
      'TransactionController:getGasFeeTokens',
      'TransactionController:getState',
      'TransactionController:updateTransaction',
      'KeyringController:getState',
      'KeyringController:signTypedMessage',
    ],
    events: [
      'AssetsController:stateChange',
      'KeyringController:unlock',
      'TransactionController:stateChange',
      'TransactionController:unapprovedTransactionAdded',
    ],
    messenger,
  });

  return messenger;
}

type InitMessengerActions =
  | DelegationControllerSignDelegationAction
  | KeyringControllerGetStateAction
  | KeyringControllerSignEip7702AuthorizationAction
  | KeyringControllerSignPersonalMessageAction
  | KeyringControllerSignTypedMessageAction
  | NetworkControllerGetNetworkConfigurationByChainIdAction
  | RemoteFeatureFlagControllerGetStateAction
  | TransactionControllerIsAtomicBatchSupportedAction;

type InitMessengerEvents = KeyringControllerUnlockEvent;

export type TransactionPayControllerInitMessenger = Messenger<
  'TransactionPayControllerInit',
  InitMessengerActions,
  InitMessengerEvents
>;

export function getTransactionPayControllerInitMessenger(
  rootMessenger: RootMessenger<
    MessengerActions<TransactionPayControllerInitMessenger>,
    MessengerEvents<TransactionPayControllerInitMessenger>
  >,
): TransactionPayControllerInitMessenger {
  const messenger: TransactionPayControllerInitMessenger = new Messenger({
    namespace: 'TransactionPayControllerInit',
    parent: rootMessenger,
  });

  rootMessenger.delegate({
    actions: [
      'DelegationController:signDelegation',
      'KeyringController:getState',
      'KeyringController:signEip7702Authorization',
      'KeyringController:signPersonalMessage',
      'KeyringController:signTypedMessage',
      'NetworkController:getNetworkConfigurationByChainId',
      'RemoteFeatureFlagController:getState',
      'TransactionController:isAtomicBatchSupported',
    ],
    events: ['KeyringController:unlock'],
    messenger,
  });

  return messenger;
}
