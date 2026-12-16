import { createSelector } from 'reselect';
import type { MoneyAccountLifecycle } from '@metamask/money-account-lifecycle-controller';
import { RootState } from '../../reducers';
import { selectPrimaryMoneyAccount } from '../moneyAccountController';
import { selectRemoteFeatureFlags } from '../featureFlagController';
import { isMoneyMfaEnabled } from '../../lib/Money/feature-flags';
import { areAddressesEqual } from '../../util/address';

const selectMoneyAccountLifecycles = (state: RootState) =>
  state.engine.backgroundState.MoneyAccountLifecycleController
    ?.moneyAccountLifecycles;

const selectIsMoneyMfaEnabled = createSelector(
  selectRemoteFeatureFlags,
  isMoneyMfaEnabled,
);

/** Selects the `mfa` lifecycle, if the wallet has one and Money 2-step verification is on. */
export const selectMfaMoneyAccountLifecycle = createSelector(
  selectMoneyAccountLifecycles,
  selectIsMoneyMfaEnabled,
  (lifecycles, isEnabled) => {
    if (!isEnabled) {
      return undefined;
    }
    return Object.values(lifecycles ?? {}).find(
      (
        lifecycle,
      ): lifecycle is Exclude<
        MoneyAccountLifecycle,
        { type: 'notInIdentity' }
      > & {
        type: 'mfa';
      } => lifecycle.type === 'mfa',
    );
  },
);

/** Selects the MFA account's address while that account isn't on this device yet. */
export const selectMfaAddressPendingRestore = createSelector(
  selectMfaMoneyAccountLifecycle,
  selectPrimaryMoneyAccount,
  (lifecycle, primaryMoneyAccount) => {
    const mfaAddress = lifecycle?.identity.currentAddress;
    if (
      !mfaAddress ||
      (primaryMoneyAccount &&
        areAddressesEqual(mfaAddress, primaryMoneyAccount.address))
    ) {
      return undefined;
    }
    return mfaAddress;
  },
);

/** Selects the address Money shows: the MFA account's, else the primary Money account's. */
export const selectMoneyAccountDisplayAddress = createSelector(
  selectMfaAddressPendingRestore,
  selectPrimaryMoneyAccount,
  (mfaAddress, primaryMoneyAccount) =>
    mfaAddress ?? primaryMoneyAccount?.address,
);
