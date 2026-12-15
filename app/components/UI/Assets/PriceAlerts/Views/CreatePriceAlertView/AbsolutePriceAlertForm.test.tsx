import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  type AbsolutePriceAlert,
  CreatePriceAlertTestIds,
} from '../../constants';
import { type SaveAlertFlowParams } from '../../hooks/useAlertSaveFlow';
import AbsolutePriceAlertForm from './AbsolutePriceAlertForm';

const mockSubmit = jest.fn();
const mockSaveAlert = jest.fn(async ({ submit }: SaveAlertFlowParams) => {
  await submit();
});
const mockUseSubmitPriceAlert = jest.fn((_editingAlert?: unknown) => ({
  submit: mockSubmit,
  isSubmitting: false,
}));

jest.mock('../../api', () => ({
  useSubmitPriceAlert: (editingAlert?: unknown) =>
    mockUseSubmitPriceAlert(editingAlert),
}));

const mockPerpSubmit = jest.fn();
const mockUseSubmitPerpAlert = jest.fn((_editingAlert?: unknown) => ({
  submit: mockPerpSubmit,
  isSubmitting: false,
}));

jest.mock('../../perpApi', () => ({
  useSubmitPerpAlert: (editingAlert?: unknown) =>
    mockUseSubmitPerpAlert(editingAlert),
}));

const baseProps: React.ComponentProps<typeof AbsolutePriceAlertForm> = {
  assetId: 'eip155:1/slip44:60',
  displayTicker: 'ETH',
  currentPrice: 1201.98,
  currentCurrency: 'USD',
  saveAlert: mockSaveAlert,
};

const editingAlert: AbsolutePriceAlert = {
  id: 'alert-42',
  userId: 'user-1',
  asset: 'eip155:1/slip44:60',
  type: 'absolute_price',
  threshold: 1500,
  recurring: true,
  active: true,
  createdAt: '2025-01-01T00:00:00.000Z',
};

const absoluteAlertAt = (
  threshold: number,
  overrides: Partial<AbsolutePriceAlert> = {},
): AbsolutePriceAlert => ({
  id: 'other-alert',
  userId: 'user-1',
  asset: 'eip155:1/slip44:60',
  type: 'absolute_price',
  threshold,
  recurring: true,
  active: true,
  createdAt: '2025-01-01T00:00:00.000Z',
  ...overrides,
});

const renderForm = (
  overrides: Partial<React.ComponentProps<typeof AbsolutePriceAlertForm>> = {},
) => render(<AbsolutePriceAlertForm {...baseProps} {...overrides} />);

const clearKeypad = (getByTestId: ReturnType<typeof render>['getByTestId']) => {
  for (let i = 0; i < 10; i++) {
    fireEvent.press(getByTestId('keypad-delete-button'));
  }
};

const enter1500 = (getByTestId: ReturnType<typeof render>['getByTestId']) => {
  clearKeypad(getByTestId);
  fireEvent.press(getByTestId('keypad-key-1'));
  fireEvent.press(getByTestId('keypad-key-5'));
  fireEvent.press(getByTestId('keypad-key-0'));
  fireEvent.press(getByTestId('keypad-key-0'));
};

describe('AbsolutePriceAlertForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSubmit.mockResolvedValue(undefined);
    mockSaveAlert.mockImplementation(
      async ({ submit }: SaveAlertFlowParams) => {
        await submit();
      },
    );
    mockUseSubmitPriceAlert.mockImplementation(() => ({
      submit: mockSubmit,
      isSubmitting: false,
    }));
  });

  it('renders the absolute price controls', () => {
    const screen = renderForm();

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.TARGET_PRICE_INPUT),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(CreatePriceAlertTestIds.RECURRING_TOGGLE),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-5`,
      ),
    ).toBeOnTheScreen();
  });

  it('renders percentage pickers and an enabled Set button with pre-filled current price', () => {
    const screen = renderForm();

    expect(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-5`,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
    ).not.toBeDisabled();
  });

  it('keeps percentage pickers visible and enables saving after digit input', () => {
    const screen = renderForm();

    fireEvent.press(screen.getByTestId('keypad-key-1'));

    expect(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-5`,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
    ).not.toBeDisabled();
  });

  it('enables saving after a quick-percentage selection', () => {
    const screen = renderForm();

    fireEvent.press(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-10`,
      ),
    );

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
    ).not.toBeDisabled();
  });

  it('updates the displayed price from a quick-percentage selection', () => {
    const screen = renderForm();

    fireEvent.press(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-10`,
      ),
    );

    expect(screen.getByRole('text', { name: '$1,322.18' })).toBeOnTheScreen();
  });

  it('displays pre-filled current price with $ prefix', () => {
    const screen = renderForm();

    expect(screen.getByRole('text', { name: '$1,201.98' })).toBeOnTheScreen();
  });

  it('shows only the $ sign with no digits after fully clearing the input', () => {
    const screen = renderForm();

    clearKeypad(screen.getByTestId);

    expect(screen.getByRole('text', { name: '$' })).toBeOnTheScreen();
    expect(
      screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
    ).toBeDisabled();
  });

  it('displays raw digits without forced decimals after clearing and typing', () => {
    const screen = renderForm();

    clearKeypad(screen.getByTestId);
    fireEvent.press(screen.getByTestId('keypad-key-1'));

    expect(screen.getByRole('text', { name: '$1' })).toBeOnTheScreen();
  });

  it('displays an approximate zero percent before input', () => {
    const screen = renderForm();

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.PERCENT_DIFF),
    ).toHaveTextContent('≈ 0%');
  });

  it('displays positive percentage and above wording for a higher target', () => {
    const screen = renderForm();

    fireEvent.press(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-5`,
      ),
    );

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.PERCENT_DIFF),
    ).toHaveTextContent(/\+5%/);
    expect(screen.getByText(/above current ETH price/)).toBeOnTheScreen();
  });

  it('displays negative percentage and below wording for a lower target', () => {
    const screen = renderForm();

    clearKeypad(screen.getByTestId);
    fireEvent.press(screen.getByTestId('keypad-key-1'));
    fireEvent.press(screen.getByTestId('keypad-key-0'));
    fireEvent.press(screen.getByTestId('keypad-key-0'));
    fireEvent.press(screen.getByTestId('keypad-key-0'));

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.PERCENT_DIFF),
    ).toHaveTextContent(/-17%/);
    expect(screen.getByText(/below current ETH price/)).toBeOnTheScreen();
  });

  it('groups thousands in the percent distance', () => {
    const screen = renderForm();

    clearKeypad(screen.getByTestId);
    fireEvent.press(screen.getByTestId('keypad-key-2'));
    fireEvent.press(screen.getByTestId('keypad-key-0'));
    fireEvent.press(screen.getByTestId('keypad-key-0'));
    fireEvent.press(screen.getByTestId('keypad-key-0'));
    fireEvent.press(screen.getByTestId('keypad-key-0'));

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.PERCENT_DIFF),
    ).toHaveTextContent(/\+1,564%/);
  });

  it('displays signed quick-percentage labels', () => {
    const screen = renderForm();

    expect(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}--10`,
      ),
    ).toHaveTextContent('-10%');
    expect(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}--5`,
      ),
    ).toHaveTextContent('-5%');
    expect(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-5`,
      ),
    ).toHaveTextContent('+5%');
    expect(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-10`,
      ),
    ).toHaveTextContent('+10%');
  });

  describe('saving', () => {
    it('submits the asset, threshold, and recurring values', async () => {
      const screen = renderForm();
      enter1500(screen.getByTestId);

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
        );
      });

      expect(mockSubmit).toHaveBeenCalledWith({
        asset: 'eip155:1/slip44:60',
        threshold: 1500,
        recurring: true,
      });
    });

    it('submits recurring false after the toggle is switched off', async () => {
      const screen = renderForm();
      fireEvent(
        screen.getByTestId(CreatePriceAlertTestIds.RECURRING_TOGGLE),
        'valueChange',
        false,
      );
      fireEvent.press(screen.getByTestId('keypad-key-2'));

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
        );
      });

      expect(mockSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ recurring: false }),
      );
    });

    it('submits once while the first submission remains pending', async () => {
      let resolveFirst!: () => void;
      mockSubmit.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveFirst = resolve;
        }),
      );
      const screen = renderForm();
      fireEvent.press(screen.getByTestId('keypad-key-1'));

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
        );
      });

      await act(async () => {
        resolveFirst();
      });

      expect(mockSubmit).toHaveBeenCalledTimes(1);
    });
  });

  describe('duplicate threshold validation', () => {
    it('displays the duplicate label and disables saving for a matching threshold', () => {
      const screen = renderForm({
        existingAbsoluteAlerts: [absoluteAlertAt(1500)],
      });
      enter1500(screen.getByTestId);

      expect(
        screen.getByText('An alert at this price already exists.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
      ).toBeDisabled();
    });

    it('displays the normal label and enables saving for a different threshold', () => {
      const screen = renderForm({
        existingAbsoluteAlerts: [absoluteAlertAt(1500)],
      });

      clearKeypad(screen.getByTestId);
      fireEvent.press(screen.getByTestId('keypad-key-2'));
      fireEvent.press(screen.getByTestId('keypad-key-0'));
      fireEvent.press(screen.getByTestId('keypad-key-0'));
      fireEvent.press(screen.getByTestId('keypad-key-0'));

      expect(screen.getByText('Set price alert')).toBeOnTheScreen();
      expect(
        screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
      ).not.toBeDisabled();
    });

    it('does not submit a duplicate threshold', async () => {
      const screen = renderForm({
        existingAbsoluteAlerts: [absoluteAlertAt(1500)],
      });
      enter1500(screen.getByTestId);

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
        );
      });

      expect(mockSubmit).not.toHaveBeenCalled();
    });
  });

  describe('editing', () => {
    const renderEditingForm = () =>
      renderForm({
        editingAlert,
        existingAbsoluteAlerts: [editingAlert],
      });

    it('renders the Set button for a prepopulated threshold', () => {
      const screen = renderEditingForm();

      expect(
        screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
      ).toBeOnTheScreen();
    });

    it('displays the update button label', () => {
      const screen = renderEditingForm();

      expect(screen.getByText('Update price alert')).toBeOnTheScreen();
    });

    it('preselects recurring from the existing alert', () => {
      const screen = renderEditingForm();

      expect(
        screen.getByTestId(CreatePriceAlertTestIds.RECURRING_TOGGLE),
      ).toHaveProp('value', true);
    });

    it('disables saving while threshold and recurring remain unchanged', () => {
      const screen = renderEditingForm();

      expect(
        screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
      ).toBeDisabled();
    });

    it('enables saving after the threshold changes', () => {
      const screen = renderEditingForm();

      fireEvent.press(screen.getByTestId('keypad-delete-button'));
      fireEvent.press(screen.getByTestId('keypad-key-2'));

      expect(
        screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
      ).not.toBeDisabled();
    });

    it('enables saving after only recurring changes', () => {
      const screen = renderEditingForm();

      fireEvent(
        screen.getByTestId(CreatePriceAlertTestIds.RECURRING_TOGGLE),
        'valueChange',
        false,
      );

      expect(
        screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
      ).not.toBeDisabled();
    });

    it('excludes the edited alert from duplicate validation by id', () => {
      const screen = renderEditingForm();

      expect(
        screen.queryByText('An alert at this price already exists.'),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
      ).not.toHaveTextContent('An alert at this price already exists.');
    });

    it('flags a duplicate when another absolute alert shares the threshold', () => {
      const screen = renderForm({
        editingAlert,
        existingAbsoluteAlerts: [
          editingAlert,
          absoluteAlertAt(2000, { id: 'alert-other' }),
        ],
      });
      for (let index = 0; index < 4; index++) {
        fireEvent.press(screen.getByTestId('keypad-delete-button'));
      }
      fireEvent.press(screen.getByTestId('keypad-key-2'));
      fireEvent.press(screen.getByTestId('keypad-key-0'));
      fireEvent.press(screen.getByTestId('keypad-key-0'));
      fireEvent.press(screen.getByTestId('keypad-key-0'));

      expect(
        screen.getByText('An alert at this price already exists.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
      ).toBeDisabled();
    });

    it('submits updated threshold and recurring values', async () => {
      const screen = renderEditingForm();
      fireEvent(
        screen.getByTestId(CreatePriceAlertTestIds.RECURRING_TOGGLE),
        'valueChange',
        false,
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
        );
      });

      expect(mockSubmit).toHaveBeenCalledWith({
        asset: 'eip155:1/slip44:60',
        threshold: 1500,
        recurring: false,
      });
    });

    it('passes the edited alert to the submit hook', () => {
      renderEditingForm();

      expect(mockUseSubmitPriceAlert).toHaveBeenCalledWith(editingAlert);
    });
  });

  describe('analytics', () => {
    it('passes threshold-specific properties to saveAlert after creation', async () => {
      const screen = renderForm();
      enter1500(screen.getByTestId);

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
        );
      });

      expect(mockSaveAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          analyticsProperties: expect.objectContaining({
            alert_type: 'threshold',
            alert_value: 1500,
            alert_recurring: true,
          }),
        }),
      );
    });

    it('passes recurring false after creation with recurrence disabled', async () => {
      const screen = renderForm();
      fireEvent(
        screen.getByTestId(CreatePriceAlertTestIds.RECURRING_TOGGLE),
        'valueChange',
        false,
      );
      clearKeypad(screen.getByTestId);
      fireEvent.press(screen.getByTestId('keypad-key-2'));

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
        );
      });

      expect(mockSaveAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          analyticsProperties: expect.objectContaining({
            alert_type: 'threshold',
            alert_value: 2,
            alert_recurring: false,
          }),
        }),
      );
    });

    it('passes threshold properties while editing', async () => {
      const screen = renderForm({
        editingAlert,
        existingAbsoluteAlerts: [editingAlert],
      });
      fireEvent(
        screen.getByTestId(CreatePriceAlertTestIds.RECURRING_TOGGLE),
        'valueChange',
        false,
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
        );
      });

      expect(mockSaveAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          analyticsProperties: expect.objectContaining({
            alert_type: 'threshold',
            alert_value: 1500,
            alert_recurring: false,
          }),
        }),
      );
    });
  });

  it('pre-fills BTC with integer keypad precision in perps mode', () => {
    const screen = renderForm({
      currentPrice: 83714,
      isPerps: true,
      displayTicker: 'BTC',
      marketId: 'btc-hyperliquid-mainnet',
    });

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.TARGET_PRICE_INPUT),
    ).toHaveTextContent('$83,714');
  });

  it('allows 6 keypad decimal places for a sub-cent perps price', () => {
    const screen = renderForm({
      currentPrice: 0.008764,
      isPerps: true,
      displayTicker: 'kPEPE',
    });

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.TARGET_PRICE_INPUT),
    ).toHaveTextContent('$0.008764');
  });

  it('caps ETH at one decimal in perps mode, matching the displayed price', () => {
    const screen = renderForm({
      currentPrice: 2406.64,
      isPerps: true,
      displayTicker: 'ETH',
      marketId: 'eth-hyperliquid-mainnet',
    });

    // Tick precision (szDecimals 4 → 2 decimals) used to prefill $2,406.64;
    // the display rule pre-fills what the market header shows.
    expect(
      screen.getByTestId(CreatePriceAlertTestIds.TARGET_PRICE_INPUT),
    ).toHaveTextContent('$2,406.6');
  });

  it('prefills a legacy finer threshold exactly and keeps Save disabled', () => {
    const screen = renderForm({
      currentPrice: 2406.64,
      isPerps: true,
      displayTicker: 'ETH',
      marketId: 'eth-hyperliquid-mainnet',
      // An alert saved at tick precision (2 decimals), finer than the
      // display cap of 1.
      editingAlert: { ...editingAlert, threshold: 2406.64 },
    });

    // The stored value is shown exactly, not rounded to the display cap…
    expect(
      screen.getByTestId(CreatePriceAlertTestIds.TARGET_PRICE_INPUT),
    ).toHaveTextContent('$2,406.64');
    // …and Save stays disabled: opening the edit form is not a change, so a
    // reflexive tap cannot silently rewrite the stored threshold.
    expect(
      screen.getByTestId(CreatePriceAlertTestIds.SET_ALERT_BUTTON),
    ).toBeDisabled();
  });

  it('caps quick-percentage pills at the displayed decimals in perps mode', () => {
    const screen = renderForm({
      currentPrice: 2406.64,
      isPerps: true,
      displayTicker: 'ETH',
    });

    // +10% of 2406.64 is 2647.304 — the pill must land on the display cap
    // (1 decimal), not tick precision.
    fireEvent.press(
      screen.getByTestId(
        `${CreatePriceAlertTestIds.QUICK_PERCENTAGE_PREFIX}-10`,
      ),
    );

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.TARGET_PRICE_INPUT),
    ).toHaveTextContent('$2,647.3');
  });

  it('rejects a second decimal when typing an ETH target in perps mode', () => {
    const screen = renderForm({
      currentPrice: 2406.64,
      isPerps: true,
      displayTicker: 'ETH',
    });
    const { getByTestId } = screen;

    clearKeypad(getByTestId);
    // Type 2406.64 — the trailing 4 must be dropped by the one-decimal cap.
    for (const digit of ['2', '4', '0', '6']) {
      fireEvent.press(getByTestId(`keypad-key-${digit}`));
    }
    fireEvent.press(getByTestId('keypad-key-dot'));
    fireEvent.press(getByTestId('keypad-key-6'));
    fireEvent.press(getByTestId('keypad-key-4'));

    expect(
      screen.getByTestId(CreatePriceAlertTestIds.TARGET_PRICE_INPUT),
    ).toHaveTextContent('$2,406.6');
  });
});
