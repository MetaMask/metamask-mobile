import { validatedVersionGatedFeatureFlag } from '../../../util/remoteFeatureFlag';

/**
 * LaunchDarkly key `subscription-money-account-orange-enabled`, served to
 * mobile as `subscriptionMoneyAccountOrangeEnabled`.
 *
 * A raw boolean is the live shape and does not carry a minimum version.
 * Card admission adds its own version floor and must not treat a local
 * Subscriptions override as remote Orange access.
 */
export const SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY =
  'subscriptionMoneyAccountOrangeEnabled' as const;

/**
 * Whether Orange is enabled by the remote flag alone.
 *
 * `MM_PRO_SUBSCRIPTION_FLOW_ENABLED` stays in the Subscriptions selector.
 * Card work uses this reader so a local checkout override cannot approve
 * vault tokens or start provider setup.
 *
 * @param remoteFeatureFlags - Resolved remote flag bag.
 * @returns True when the remote Orange flag is on for this binary.
 */
export function readSubscriptionMoneyAccountOrangeRemotelyEnabled(
  remoteFeatureFlags: { [key: string]: unknown } | null | undefined,
): boolean {
  const remoteFlag =
    remoteFeatureFlags?.[SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY];
  if (typeof remoteFlag === 'boolean') {
    return remoteFlag;
  }
  try {
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? false;
  } catch {
    return false;
  }
}
