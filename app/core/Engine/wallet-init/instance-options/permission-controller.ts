import type { WalletOptions } from '@metamask/wallet';
import {
  getCaveatSpecifications,
  unrestrictedMethods,
} from '../../../Permissions/specifications';
import { getSnapPermissionSpecifications } from '../../../Snaps/permissions/specifications';
import type { PermissionControllerInitMessenger } from '../messengers/permission-controller-messenger';
import { CaipChainId } from '@metamask/utils';

type PermissionControllerInstanceOptions = NonNullable<
  WalletOptions['instanceOptions']['permissionController']
>;

export function getPermissionControllerInstanceOptions(
  messenger: PermissionControllerInitMessenger,
): PermissionControllerInstanceOptions {
  return {
    caveatSpecifications: getCaveatSpecifications(),
    permissionSpecifications: getSnapPermissionSpecifications(messenger),
    unrestrictedMethods,
    isNonEvmScopeSupported: (scope) =>
      messenger.call('MultichainRoutingService:isSupportedScope', scope),
    getNonEvmAccountAddresses: (scope) =>
      messenger.call('MultichainRoutingService:getSupportedAccounts', scope),
  };
}
