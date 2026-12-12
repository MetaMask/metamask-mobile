import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import { PredictControllerMessenger } from '../../../../components/UI/Predict/controllers/PredictController';
import type {
  GlobalActions,
  RootExtendedMessenger,
  RootMessenger,
} from '../../types';

/**
 * Get the PredictControllerMessenger for the PredictController.
 *
 * @param baseControllerMessenger - The base controller messenger.
 * @returns The PredictControllerMessenger.
 */
export function getPredictControllerMessenger(
  rootExtendedMessenger: RootExtendedMessenger,
): PredictControllerMessenger {
  const messenger = new Messenger<
    'PredictController',
    MessengerActions<PredictControllerMessenger>,
    MessengerEvents<PredictControllerMessenger>,
    RootMessenger
  >({
    namespace: 'PredictController',
    parent: rootExtendedMessenger,
  });
  rootExtendedMessenger.delegate({
    actions: [
      'AccountsController:getSelectedAccount',
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
      'NetworkController:getState',
      'NetworkController:findNetworkClientIdByChainId',
      'NetworkController:getNetworkClientById',
      'TransactionController:estimateGas',
      'TransactionController:getGasFeeTokens',
      'KeyringController:signTypedMessage',
      'KeyringController:signPersonalMessage',
      'RemoteFeatureFlagController:getState',
      'SubscriptionController:getBenefits',
    ],
    events: [
      'TransactionController:transactionSubmitted',
      'TransactionController:transactionConfirmed',
      'TransactionController:transactionFailed',
      'TransactionController:transactionRejected',
      'TransactionController:transactionStatusUpdated',
      'RemoteFeatureFlagController:stateChange',
    ],
    messenger,
  });
  return messenger;
}

export type PredictControllerInitMessenger = Messenger<
  'PredictControllerInit',
  Extract<
    GlobalActions,
    {
      type:
        | 'AuthenticationController:getSessionProfile'
        | 'PredictFundingService:getDeposit'
        | 'PredictFundingService:isCurrentDeposit'
        | 'TransactionController:getState';
    }
  >
>;

/** Supplies the funding guard's dependencies without exposing them to wallet hooks. */
export function getPredictControllerInitMessenger(
  rootMessenger: RootMessenger<
    MessengerActions<PredictControllerInitMessenger>
  >,
): PredictControllerInitMessenger {
  const messenger: PredictControllerInitMessenger = new Messenger({
    namespace: 'PredictControllerInit',
    parent: rootMessenger,
  });
  rootMessenger.delegate({
    actions: [
      'AuthenticationController:getSessionProfile',
      'PredictFundingService:getDeposit',
      'PredictFundingService:isCurrentDeposit',
      'TransactionController:getState',
    ],
    messenger,
  });
  return messenger;
}
