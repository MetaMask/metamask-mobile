import { useSelector } from 'react-redux';
import type { MoneyAccount } from '@metamask/money-account-controller';
import { isMnemonicMoneyAccount } from '../../../../lib/Money/money-accounts';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectSeedlessOnboardingLoginFlow } from '../../../../selectors/seedlessOnboardingController';
import {
  selectMoneyAccountSrpBackupBannerDismissed,
  selectSeedphraseBackedUp,
} from '../../../../reducers/user/selectors';
import { selectIsMoneySrpBackUpBannerEnabled } from '../selectors/featureFlags';
import type { MoneyMfaStatus } from './useMoneyMfa';

interface MoneySrpBackupBannerEligibilityInputs {
  isFeatureEnabled: boolean;
  moneyAccount?: MoneyAccount;
  isSocialLogin: boolean;
  isPrimarySrpBackedUp: boolean;
  isMoneyAccountFunded: boolean;
  isDismissed: boolean;
  mfaStatus: MoneyMfaStatus;
}

interface UseMoneySrpBackupBannerEligibilityParams {
  isMoneyAccountFunded: boolean;
  mfaStatus: MoneyMfaStatus;
}

export const isMoneySrpBackupBannerEligible = ({
  isFeatureEnabled,
  moneyAccount,
  isSocialLogin,
  isPrimarySrpBackedUp,
  isMoneyAccountFunded,
  isDismissed,
  mfaStatus,
}: MoneySrpBackupBannerEligibilityInputs): boolean =>
  Boolean(
    isFeatureEnabled &&
      moneyAccount &&
      // SFA account derives from primary SRP.
      isMnemonicMoneyAccount(moneyAccount) &&
      !isSocialLogin &&
      !isPrimarySrpBackedUp &&
      isMoneyAccountFunded &&
      !isDismissed &&
      mfaStatus !== 'not_set_up',
  );

const useMoneySrpBackupBannerEligibility = ({
  isMoneyAccountFunded,
  mfaStatus,
}: UseMoneySrpBackupBannerEligibilityParams): boolean => {
  const isFeatureEnabled = useSelector(selectIsMoneySrpBackUpBannerEnabled);
  const moneyAccount = useSelector(selectPrimaryMoneyAccount);
  const isSocialLogin = useSelector(selectSeedlessOnboardingLoginFlow);
  // Primary SRP is the one used during initial app onboarding.
  const isPrimarySrpBackedUp = useSelector(selectSeedphraseBackedUp);
  const isDismissed = useSelector(selectMoneyAccountSrpBackupBannerDismissed);

  return isMoneySrpBackupBannerEligible({
    isFeatureEnabled,
    moneyAccount,
    isSocialLogin,
    isPrimarySrpBackedUp,
    isMoneyAccountFunded,
    isDismissed,
    mfaStatus,
  });
};

export default useMoneySrpBackupBannerEligibility;
