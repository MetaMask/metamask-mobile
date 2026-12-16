import '../../../../../tests/component-view/mocks';
import { fireEvent } from '@testing-library/react-native';
import { describeForPlatforms } from '../../../../../tests/component-view/platform';
import { renderOnboardingSheet } from '../../../../../tests/component-view/renderers/onboardingSheet';
import { strings } from '../../../../../locales/i18n';
import { AuthConnection } from '../../../../core/OAuthService/OAuthInterface';
import { OnboardingSheetSelectorIDs } from './OnboardingSheet.testIds';

describeForPlatforms('OnboardingSheet', () => {
  it('hides import from extension when add-device sync is off', async () => {
    const { findByTestId, findByRole, queryByTestId } = renderOnboardingSheet({
      qrSyncEnabled: false,
    });

    expect(
      await findByTestId(OnboardingSheetSelectorIDs.IMPORT_SEED_BUTTON),
    ).toBeOnTheScreen();
    expect(
      await findByRole('button', { name: strings('onboarding.import_srp') }),
    ).toBeOnTheScreen();
    expect(
      await findByRole('button', {
        name: strings('onboarding.sign_in_with_google'),
      }),
    ).toBeOnTheScreen();
    expect(
      await findByRole('button', {
        name: strings('onboarding.sign_in_with_apple'),
      }),
    ).toBeOnTheScreen();

    expect(
      queryByTestId(OnboardingSheetSelectorIDs.IMPORT_FROM_EXTENSION_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('hides import from extension on the create-wallet sheet', async () => {
    const { findByText, findByRole, queryByTestId } = renderOnboardingSheet({
      qrSyncEnabled: true,
      createWallet: true,
    });

    expect(
      await findByText(strings('onboarding.continue_with_srp')),
    ).toBeOnTheScreen();
    expect(
      await findByRole('button', {
        name: strings('onboarding.continue_with_srp'),
      }),
    ).toBeOnTheScreen();
    expect(
      await findByRole('button', {
        name: strings('onboarding.continue_with_google'),
      }),
    ).toBeOnTheScreen();
    expect(
      await findByRole('button', {
        name: strings('onboarding.continue_with_apple'),
      }),
    ).toBeOnTheScreen();

    expect(
      queryByTestId(OnboardingSheetSelectorIDs.IMPORT_FROM_EXTENSION_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('hides import from extension when no handler is passed', async () => {
    const { findByTestId, queryByTestId } = renderOnboardingSheet({
      qrSyncEnabled: true,
    });

    expect(
      await findByTestId(OnboardingSheetSelectorIDs.IMPORT_SEED_BUTTON),
    ).toBeOnTheScreen();

    expect(
      queryByTestId(OnboardingSheetSelectorIDs.IMPORT_FROM_EXTENSION_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('calls import from extension when the QR sync button is pressed', async () => {
    const onPressImportFromExtension = jest.fn();

    const { findByTestId, findByRole } = renderOnboardingSheet({
      qrSyncEnabled: true,
      onPressImportFromExtension,
    });

    expect(
      await findByRole('button', {
        name: strings('onboarding.import_existing_wallet'),
      }),
    ).toBeOnTheScreen();

    fireEvent.press(
      await findByTestId(OnboardingSheetSelectorIDs.IMPORT_OPTIONS_BUTTON),
    );
    fireEvent.press(
      await findByTestId(
        OnboardingSheetSelectorIDs.IMPORT_FROM_EXTENSION_BUTTON,
      ),
    );

    expect(onPressImportFromExtension).toHaveBeenCalledTimes(1);
  });

  it('disables import options while social login is loading', async () => {
    const onPressImportFromExtension = jest.fn();

    const { findByTestId, findByRole } = renderOnboardingSheet({
      qrSyncEnabled: true,
      loadingProvider: AuthConnection.Google,
      onPressImportFromExtension,
      onPressContinueWithTelegram: jest.fn(),
    });

    const importOptionsButton = await findByTestId(
      OnboardingSheetSelectorIDs.IMPORT_OPTIONS_BUTTON,
    );

    expect(
      await findByRole('button', {
        name: strings('onboarding.sign_in_with_telegram'),
      }),
    ).toBeOnTheScreen();
    expect(importOptionsButton).toBeDisabled();

    fireEvent.press(importOptionsButton);

    expect(onPressImportFromExtension).not.toHaveBeenCalled();
  });
});
