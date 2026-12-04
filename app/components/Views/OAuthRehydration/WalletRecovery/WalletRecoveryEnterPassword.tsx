import React from 'react';
import { strings } from '../../../../../locales/i18n';
import { WalletRecoverySelectorsIDs } from './WalletRecovery.testIds';
import WalletRecoveryPasswordForm from './WalletRecoveryPasswordForm';

export interface WalletRecoveryEnterPasswordProps {
  password: string;
  error?: string | null;
  isLoading?: boolean;
  isDisabled?: boolean;
  keyboardAppearance?: 'light' | 'dark';
  onChangePassword: (password: string) => void;
  onSubmit: () => void;
  onBack: () => void;
  /** Opens Create Password / MFA forgot-password reset. */
  onForgotPassword: () => void;
}

/**
 * Post-MFA unlock password step (Figma "Enter password").
 * Distinct from {@link WalletRecoveryPassword} (picker → Password verify).
 */
const WalletRecoveryEnterPassword = ({
  onForgotPassword,
  ...formProps
}: WalletRecoveryEnterPasswordProps): React.JSX.Element => (
  <WalletRecoveryPasswordForm
    {...formProps}
    title={strings('wallet_recovery_mfa.enter_password_title')}
    description={strings('wallet_recovery_mfa.enter_password_description')}
    testIds={{
      screen: WalletRecoverySelectorsIDs.ENTER_PASSWORD_SCREEN,
      back: WalletRecoverySelectorsIDs.ENTER_PASSWORD_BACK,
      scroll: WalletRecoverySelectorsIDs.ENTER_PASSWORD_SCROLL,
      visibility: WalletRecoverySelectorsIDs.ENTER_PASSWORD_VISIBILITY,
    }}
    onForgotPassword={onForgotPassword}
  />
);

export default WalletRecoveryEnterPassword;
