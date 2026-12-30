import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { strings } from '../../../../locales/i18n';
import RecoverySyncFailedBottomSheet, {
  RECOVERY_SYNC_FAILED_TEST_IDS,
} from './RecoverySyncFailedBottomSheet';

const TITLE = 'Recovery wasn’t updated';

const renderSheet = (
  props: Partial<
    React.ComponentProps<typeof RecoverySyncFailedBottomSheet>
  > = {},
): { onClose: jest.Mock } => {
  const onClose = jest.fn();
  render(
    <RecoverySyncFailedBottomSheet
      title={TITLE}
      errorCode="incomplete_mutation"
      onClose={onClose}
      {...props}
    />,
  );
  return { onClose };
};

describe('RecoverySyncFailedBottomSheet', () => {
  it('renders the title, description and error code', () => {
    renderSheet();

    expect(
      screen.getByTestId(RECOVERY_SYNC_FAILED_TEST_IDS.SHEET),
    ).toBeOnTheScreen();
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(
      screen.getByText(strings('mfa.settings.recovery_failed_description')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('mfa.settings.recovery_failed_error_code', {
          code: 'incomplete_mutation',
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('makes the error code selectable so it can be copied', () => {
    renderSheet();

    expect(
      screen.getByTestId(RECOVERY_SYNC_FAILED_TEST_IDS.ERROR_CODE).props
        .selectable,
    ).toBe(true);
  });

  it('announces the title to screen readers', () => {
    const announceSpy = jest.spyOn(
      AccessibilityInfo,
      'announceForAccessibility',
    );

    renderSheet();

    expect(announceSpy).toHaveBeenCalledWith(TITLE);
    announceSpy.mockRestore();
  });

  it('calls onClose when the user taps Got it', async () => {
    const { onClose } = renderSheet();

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(RECOVERY_SYNC_FAILED_TEST_IDS.CLOSE_BUTTON),
      );
    });

    expect(onClose).toHaveBeenCalled();
  });
});
