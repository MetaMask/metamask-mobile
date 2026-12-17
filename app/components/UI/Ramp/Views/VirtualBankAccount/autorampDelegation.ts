import type { AutorampDestination } from '@metamask/ramps-controller';

/**
 * Whether the Money Account's standing delegation covers an autoramp's
 * destination token.
 *
 * shortcut: TRAM-4578 replaces this with a real delegation reader. Until then
 * the answer is "mUSD only", for two verified reasons:
 * - the upgrade signs one `ERC20TransferAmount` on `musdTokenAddress`
 * (`money-account-upgrade-controller`, `MoneyAccountUpgradeController`);
 * - the MFA whitelist accepts no other standing token
 * (`money-account-mfa-whitelist`, `executions`).
 * When 4578 lands, this function's body is the only thing that changes.
 *
 * @param destination - Token and chain the autoramp delivers to.
 * @returns Whether the standing delegation already covers the token.
 */
export const hasDestinationDelegation = (
  destination: AutorampDestination,
): boolean => destination.token.toLowerCase() === 'musd';
