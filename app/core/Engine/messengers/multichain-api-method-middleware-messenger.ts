import { Messenger } from '@metamask/messenger';
import type { AccountsControllerListAccountsAction } from '@metamask/accounts-controller';
import type { AnalyticsControllerTrackEventAction } from '@metamask/analytics-controller';
import type {
  AccountTreeControllerGetAccountContextByAddressAction,
  AccountTreeControllerGetAccountGroupObjectAction,
} from '@metamask/account-tree-controller';
import type { GetSessionScopesActions } from '@metamask/chain-agnostic-permission';
import type {
  NetworkControllerFindNetworkClientIdByChainIdAction,
  NetworkControllerGetNetworkConfigurationByChainIdAction,
  NetworkControllerGetStateAction,
} from '@metamask/network-controller';
import type {
  PermissionControllerGetCaveatAction,
  PermissionControllerRequestPermissionsAction,
  PermissionControllerRevokePermissionAction,
  PermissionControllerUpdateCaveatAction,
} from '@metamask/permission-controller';
import type {
  MultichainRoutingServiceGetSupportedAccountsAction,
  MultichainRoutingServiceGetSupportedMethodsAction,
  MultichainRoutingServiceHandleRequestAction,
  MultichainRoutingServiceIsSupportedScopeAction,
} from '@metamask/snaps-controllers';
import { RootMessenger } from '../types';

/**
 * The actions required by the `@metamask/multichain-api-middleware` method
 * handlers: the actions named by the handlers' `actionNames`, plus the actions
 * `getSessionScopes` resolves non-EVM supported methods and last-selected
 * account order through.
 */
export type MultichainApiMethodMiddlewareActions =
  | AccountsControllerListAccountsAction
  | AnalyticsControllerTrackEventAction
  | AccountTreeControllerGetAccountContextByAddressAction
  | AccountTreeControllerGetAccountGroupObjectAction
  | MultichainRoutingServiceGetSupportedAccountsAction
  | MultichainRoutingServiceGetSupportedMethodsAction
  | MultichainRoutingServiceHandleRequestAction
  | MultichainRoutingServiceIsSupportedScopeAction
  | NetworkControllerFindNetworkClientIdByChainIdAction
  | NetworkControllerGetNetworkConfigurationByChainIdAction
  | NetworkControllerGetStateAction
  | PermissionControllerGetCaveatAction
  | PermissionControllerRequestPermissionsAction
  | PermissionControllerRevokePermissionAction
  | PermissionControllerUpdateCaveatAction
  | GetSessionScopesActions;

/**
 * The messenger used by the `@metamask/multichain-api-middleware` method
 * handlers.
 */
export type MultichainApiMethodMiddlewareMessenger = Messenger<
  'MultichainApiMethodMiddleware',
  MultichainApiMethodMiddlewareActions,
  never
>;

/**
 * Get the messenger for the `@metamask/multichain-api-middleware` method
 * handlers. The handlers resolve every wallet interaction (permissions,
 * accounts, networks, non-EVM routing, analytics) through these delegated
 * actions instead of bound controller methods.
 *
 * @param rootMessenger - The root messenger.
 * @returns The multichain API method middleware messenger.
 */
export function getMultichainApiMethodMiddlewareMessenger(
  rootMessenger: RootMessenger,
): MultichainApiMethodMiddlewareMessenger {
  const messenger: MultichainApiMethodMiddlewareMessenger = new Messenger({
    namespace: 'MultichainApiMethodMiddleware',
    parent: rootMessenger,
  });

  rootMessenger.delegate({
    messenger,
    actions: [
      'AccountsController:listAccounts',
      'AnalyticsController:trackEvent',
      'AccountTreeController:getAccountContextByAddress',
      'AccountTreeController:getAccountGroupObject',
      'MultichainRoutingService:getSupportedAccounts',
      'MultichainRoutingService:getSupportedMethods',
      'MultichainRoutingService:handleRequest',
      'MultichainRoutingService:isSupportedScope',
      'NetworkController:findNetworkClientIdByChainId',
      'NetworkController:getNetworkConfigurationByChainId',
      'NetworkController:getState',
      'PermissionController:getCaveat',
      'PermissionController:requestPermissions',
      'PermissionController:revokePermission',
      'PermissionController:updateCaveat',
    ],
    events: [],
  });

  return messenger;
}
