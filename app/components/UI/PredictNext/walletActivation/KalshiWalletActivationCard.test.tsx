import React from 'react';
import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from '@testing-library/react-native';

import { DEMO_PAYOUT_WALLET } from './walletActivationConfig';
import { KalshiWalletActivationCard } from './KalshiWalletActivationCard';
import { KalshiWalletActivationTestIds as TestIds } from './KalshiWalletActivation.testIds';
import type { KalshiActivationSetup } from './useKalshiActivationSetup';
import type {
  KalshiActivationReadSource,
  KalshiActivationStatus,
  KalshiActivationStatusRead,
} from './useKalshiActivationStatus';

const mockRefresh = jest
  .fn<Promise<undefined>, []>()
  .mockResolvedValue(undefined);
const mockConfirmActive = jest.fn();
let mockActivationStep = 'wallet';
let mockOnActivated: () => void = () => undefined;
const mockSheet = jest.fn();
const mockClient = { activate: jest.fn(), getStatus: jest.fn() };

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      PredictPortfolioService: {
        invalidateQueries: jest.fn().mockResolvedValue(undefined),
      },
    },
  },
}));
jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));
jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => 'HIGH',
}));
jest.mock('./useKalshiWalletActivation', () => ({
  useKalshiWalletActivation: ({ onActivated }: { onActivated: () => void }) => {
    mockOnActivated = onActivated;
    return {
      state: { step: mockActivationStep, busy: false, retryable: false },
      activate: jest.fn(),
      retry: jest.fn(),
    };
  },
}));
jest.mock('./KalshiWalletActivationSheet', () => ({
  KalshiWalletActivationSheet: (props: unknown) => {
    mockSheet(props);
    return null;
  },
}));

const setup: KalshiActivationSetup = {
  client: mockClient,
  walletAddress: DEMO_PAYOUT_WALLET,
  mode: { kind: 'demo', address: DEMO_PAYOUT_WALLET, network: 'base' },
};

const openGuard = {
  isBlocked: false,
  isSettled: true,
  guard: (_: string, action: () => void) => action(),
};
const blockedGuard = { isBlocked: true, isSettled: true, guard: jest.fn() };
const statusRead = (
  status: KalshiActivationStatus = 'approved',
  source: KalshiActivationReadSource = 'focus',
): KalshiActivationStatusRead => ({
  status,
  source,
  refresh: mockRefresh,
  confirmActive: mockConfirmActive,
});

const renderCard = (
  setupGuard = openGuard,
  status?: KalshiActivationStatus,
  source?: KalshiActivationReadSource,
): RenderResult =>
  render(
    <KalshiWalletActivationCard
      setup={setup}
      setupGuard={setupGuard}
      activationStatus={statusRead(status, source)}
    />,
  );

describe('KalshiWalletActivationCard', () => {
  beforeEach(() => {
    mockRefresh.mockClear();
    mockConfirmActive.mockClear();
    mockSheet.mockClear();
    mockActivationStep = 'wallet';
  });

  it('prompts the verified user to select a withdrawal wallet on one pressable card', () => {
    const view = renderCard();

    expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
    expect(view.getByText('Set up withdrawals')).toBeOnTheScreen();
    expect(
      view.getByText(
        'Your account is now verified. Select your withdrawal wallet to complete setup and start trading.',
      ),
    ).toBeOnTheScreen();
    expect(view.getByText('Select')).toBeOnTheScreen();
  });

  it('has no close control, so it stays until the wallet is active', () => {
    const view = renderCard();

    expect(view.queryByLabelText(/close/i)).toBeNull();
  });

  it('opens the sheet from the whole row', () => {
    const view = renderCard();
    const sheetProps = mockSheet.mock.calls[0][0] as { onDismiss: () => void };
    act(() => sheetProps.onDismiss());
    mockSheet.mockClear();

    fireEvent.press(view.getByTestId(TestIds.CARD));

    expect(mockSheet).toHaveBeenCalledTimes(1);
  });

  it('applies the confirmed activation when the done sheet closes, without another read', () => {
    mockActivationStep = 'done';
    renderCard();
    const sheetProps = mockSheet.mock.calls[0][0] as { onDismiss: () => void };

    act(() => sheetProps.onDismiss());

    expect(mockConfirmActive).toHaveBeenCalledTimes(1);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('applies a confirmed activation at once when the sheet is already closed', () => {
    renderCard();
    const sheetProps = mockSheet.mock.calls[0][0] as { onDismiss: () => void };
    act(() => sheetProps.onDismiss());

    act(() => mockOnActivated());

    expect(mockConfirmActive).toHaveBeenCalledTimes(1);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  describe('after the KYC decision', () => {
    it('shows the card without opening setup for an approval the poll found', () => {
      const view = renderCard(openGuard, 'approved', 'poll');

      expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
      expect(mockSheet).not.toHaveBeenCalled();
    });

    const renderPollApprovalThenFocus = () => {
      const view = renderCard(openGuard, 'approved', 'poll');
      view.rerender(
        <KalshiWalletActivationCard
          setup={setup}
          setupGuard={openGuard}
          activationStatus={statusRead()}
        />,
      );
      return view;
    };

    it('does not open setup on a later focus after the poll showed the card', () => {
      renderPollApprovalThenFocus();

      expect(mockSheet).not.toHaveBeenCalled();
    });

    it('opens setup from the card after the poll showed it', () => {
      const view = renderPollApprovalThenFocus();

      fireEvent.press(view.getByTestId(TestIds.CARD));

      expect(mockSheet).toHaveBeenCalledTimes(1);
    });
  });

  it('opens the sheet automatically with the demo wallet address', () => {
    const view = renderCard();

    expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
    expect(mockSheet).toHaveBeenCalledWith(
      expect.objectContaining({ walletAddress: DEMO_PAYOUT_WALLET }),
    );
  });

  it('does not auto-open again after the user dismisses it', () => {
    const view = renderCard();
    const firstSheetProps = mockSheet.mock.calls[0][0] as {
      onDismiss: () => void;
    };

    act(() => {
      firstSheetProps.onDismiss();
    });

    expect(mockSheet).toHaveBeenCalledTimes(1);

    fireEvent.press(view.getByTestId(TestIds.CARD));

    expect(mockSheet).toHaveBeenCalledTimes(2);
    expect(mockSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ walletAddress: DEMO_PAYOUT_WALLET }),
    );
  });

  it('waits for the location and catalog to settle before opening on its own', () => {
    const view = renderCard({ ...openGuard, isSettled: false });

    expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
    expect(mockSheet).not.toHaveBeenCalled();

    view.rerender(
      <KalshiWalletActivationCard
        setup={setup}
        setupGuard={blockedGuard}
        activationStatus={statusRead()}
      />,
    );
    expect(mockSheet).not.toHaveBeenCalled();
  });

  it('opens on its own once settled and not blocked', () => {
    const view = renderCard({ ...openGuard, isSettled: false });

    view.rerender(
      <KalshiWalletActivationCard
        setup={setup}
        setupGuard={openGuard}
        activationStatus={statusRead()}
      />,
    );

    expect(mockSheet).toHaveBeenCalled();
  });

  describe('where the Venue is blocked', () => {
    beforeEach(() => blockedGuard.guard.mockClear());

    it('keeps the card but never opens the sheet on its own', () => {
      const view = renderCard(blockedGuard);

      expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
      expect(mockSheet).not.toHaveBeenCalled();
      expect(blockedGuard.guard).not.toHaveBeenCalled();
    });

    it('hands the row press to the setup guard', () => {
      const view = renderCard(blockedGuard);

      fireEvent.press(view.getByTestId(TestIds.CARD));

      expect(blockedGuard.guard).toHaveBeenCalledWith(
        'setup',
        expect.any(Function),
      );
      expect(mockSheet).not.toHaveBeenCalled();
    });
  });
});
