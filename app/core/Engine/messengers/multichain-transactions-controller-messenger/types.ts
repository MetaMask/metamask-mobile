import {
  AccountsControllerAccountAddedEvent,
  AccountsControllerAccountRemovedEvent,
  AccountsControllerListMultichainAccountsAction,
  AccountsControllerAccountTransactionsUpdatedEvent,
} from '@metamask/accounts-controller';
import { AccountActivityServiceTransactionUpdatedEvent } from '@metamask/core-backend';
import { KeyringControllerGetStateAction } from '@metamask/keyring-controller';
import { Messenger } from '@metamask/messenger';
import {
  MultichainTransactionsControllerGetStateAction,
  MultichainTransactionsControllerStateChange,
  MultichainTransactionsControllerTransactionConfirmedEvent,
  MultichainTransactionsControllerTransactionFailedEvent,
  MultichainTransactionsControllerTransactionSubmittedEvent,
} from '@metamask/multichain-transactions-controller';
import { SnapControllerHandleRequestAction } from '@metamask/snaps-controllers';

export type MultichainTransactionsControllerActions =
  | MultichainTransactionsControllerGetStateAction
  | AccountsControllerListMultichainAccountsAction
  | SnapControllerHandleRequestAction
  | KeyringControllerGetStateAction;

export type MultichainTransactionsControllerEvents =
  | MultichainTransactionsControllerStateChange
  | MultichainTransactionsControllerTransactionConfirmedEvent
  | MultichainTransactionsControllerTransactionSubmittedEvent
  | MultichainTransactionsControllerTransactionFailedEvent
  | AccountsControllerAccountAddedEvent
  | AccountsControllerAccountRemovedEvent
  | AccountsControllerAccountTransactionsUpdatedEvent
  | AccountActivityServiceTransactionUpdatedEvent;

// TODO: remove once the messenger is exported from the package
export type MultichainTransactionsControllerMessenger = Messenger<
  'MultichainTransactionsController',
  MultichainTransactionsControllerActions,
  MultichainTransactionsControllerEvents
>;
