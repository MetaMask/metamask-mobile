import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { LoginViewSelectors } from '../../Login/LoginView.testIds';
import WalletRecoveryEnterPassword from './WalletRecoveryEnterPassword';
import { WalletRecoverySelectorsIDs } from './WalletRecovery.testIds';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 20, left: 0, right: 0 }),
}));

const renderEnterPassword = (
  overrides: Partial<
    React.ComponentProps<typeof WalletRecoveryEnterPassword>
  > = {},
) => {
  const props = {
    password: '',
    onChangePassword: jest.fn(),
    onSubmit: jest.fn(),
    onBack: jest.fn(),
    onForgotPassword: jest.fn(),
    ...overrides,
  };
  return {
    props,
    ...renderWithProvider(<WalletRecoveryEnterPassword {...props} />),
  };
};

describe('WalletRecoveryEnterPassword', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders enter-password copy and forgot password', () => {
    const { getByTestId, getByText } = renderEnterPassword();

    expect(
      getByTestId(WalletRecoverySelectorsIDs.ENTER_PASSWORD_SCREEN),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('wallet_recovery_mfa.enter_password_title')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('wallet_recovery_mfa.enter_password_description')),
    ).toBeOnTheScreen();
    expect(getByTestId(LoginViewSelectors.RESET_WALLET)).toBeOnTheScreen();
  });

  it('calls onForgotPassword', () => {
    const { getByTestId, props } = renderEnterPassword();

    fireEvent.press(getByTestId(LoginViewSelectors.RESET_WALLET));

    expect(props.onForgotPassword).toHaveBeenCalledTimes(1);
  });

  it('submits when the password is non-empty', () => {
    const { getByTestId, props } = renderEnterPassword({
      password: 'new-password',
    });

    fireEvent.press(getByTestId(LoginViewSelectors.LOGIN_BUTTON_ID));

    expect(props.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('shows an error message when provided', () => {
    const { getByTestId, getByText } = renderEnterPassword({
      password: 'x',
      error: 'Unlock failed',
    });

    expect(getByTestId(LoginViewSelectors.PASSWORD_ERROR)).toBeOnTheScreen();
    expect(getByText('Unlock failed')).toBeOnTheScreen();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Unlock failed',
    );
  });
});
