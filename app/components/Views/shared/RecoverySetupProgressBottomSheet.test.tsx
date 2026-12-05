import React from 'react';
import { AccessibilityInfo, Modal } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { strings } from '../../../../locales/i18n';
import RecoverySetupProgressBottomSheet, {
  RECOVERY_SETUP_PROGRESS_TEST_IDS,
} from './RecoverySetupProgressBottomSheet';

describe('RecoverySetupProgressBottomSheet', () => {
  it('renders the sheet with a spinner, title and description', () => {
    render(<RecoverySetupProgressBottomSheet />);

    expect(
      screen.getByTestId(RECOVERY_SETUP_PROGRESS_TEST_IDS.SHEET),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(RECOVERY_SETUP_PROGRESS_TEST_IDS.SPINNER),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('mfa.settings.recovery_setup_in_progress_title'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('mfa.settings.recovery_setup_in_progress_description'),
      ),
    ).toBeOnTheScreen();
  });

  it('renders the given title instead of the setup title', () => {
    render(<RecoverySetupProgressBottomSheet title="Updating recovery" />);

    expect(screen.getByText('Updating recovery')).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('mfa.settings.recovery_setup_in_progress_title'),
      ),
    ).toBeNull();
  });

  it('renders no close button', () => {
    render(<RecoverySetupProgressBottomSheet />);

    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('keeps the sheet rendered when Android back requests a close', () => {
    render(<RecoverySetupProgressBottomSheet />);
    const { onRequestClose } = screen.UNSAFE_getByType(Modal).props;

    expect(() => onRequestClose()).not.toThrow();

    expect(
      screen.getByTestId(RECOVERY_SETUP_PROGRESS_TEST_IDS.SHEET),
    ).toBeOnTheScreen();
  });

  it('exposes a header role on the title', () => {
    render(<RecoverySetupProgressBottomSheet title="Updating recovery" />);

    expect(
      screen.getByRole('header', { name: 'Updating recovery' }),
    ).toBeOnTheScreen();
  });

  it('exposes progressbar accessibility attributes on the loading indicator', () => {
    render(<RecoverySetupProgressBottomSheet title="Updating recovery" />);

    const spinner = screen.getByTestId(
      RECOVERY_SETUP_PROGRESS_TEST_IDS.SPINNER,
    );
    expect(spinner.props.accessibilityRole).toBe('progressbar');
    expect(spinner.props.accessibilityLabel).toBe(
      strings('mfa.settings.recovery_setup_in_progress_spinner_label'),
    );
  });

  it('does not repeat the title as the spinner label', () => {
    render(<RecoverySetupProgressBottomSheet title="Updating recovery" />);

    const spinner = screen.getByTestId(
      RECOVERY_SETUP_PROGRESS_TEST_IDS.SPINNER,
    );
    expect(spinner.props.accessibilityLabel).not.toBe('Updating recovery');
  });

  it('announces the title to screen readers when mounted', () => {
    const announceSpy = jest.spyOn(
      AccessibilityInfo,
      'announceForAccessibility',
    );
    try {
      render(<RecoverySetupProgressBottomSheet title="Updating recovery" />);

      expect(announceSpy).toHaveBeenCalledWith('Updating recovery');
    } finally {
      announceSpy.mockRestore();
    }
  });
});
