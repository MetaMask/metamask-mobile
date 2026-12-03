import React from 'react';
import { strings } from '../../../../../locales/i18n';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { LoginViewSelectors } from '../../Login/LoginView.testIds';
import { WalletRecoverySelectorsIDs } from './WalletRecovery.testIds';
import WalletRecoveryPasswordForm from './WalletRecoveryPasswordForm';

export interface WalletRecoveryPasswordProps {
  password: string;
  error?: string | null;
  isLoading?: boolean;
  isDisabled?: boolean;
  keyboardAppearance?: 'light' | 'dark';
  onChangePassword: (password: string) => void;
  onSubmit: () => void;
  onBack: () => void;
}

/**
 * MFA method-picker → Password verify ("Verify it's you").
 * No Forgot password — that belongs on {@link WalletRecoveryEnterPassword}.
 */
const WalletRecoveryPassword = (
  formProps: WalletRecoveryPasswordProps,
): React.JSX.Element => (
  <WalletRecoveryPasswordForm
    {...formProps}
    title={strings('wallet_recovery_mfa.verify_title')}
    description={strings('wallet_recovery_mfa.password_description')}
    testIds={{
      screen: LoginViewSelectors.CONTAINER,
      back: WalletRecoverySelectorsIDs.PASSWORD_BACK,
      scroll: WalletRecoverySelectorsIDs.PASSWORD_SCREEN,
      visibility: WalletRecoverySelectorsIDs.PASSWORD_VISIBILITY,
    }}
  />
);

export default WalletRecoveryPassword;
