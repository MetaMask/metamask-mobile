import React from 'react';
import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from '@testing-library/react-native';

import { strings } from '../../../../../locales/i18n';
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
interface SheetProps {
  onDismiss: () => void;
  walletAddress: string;
}

const mockConfirmActive = jest.fn();
const mockSheet = jest.fn<void, [SheetProps]>();
const mockClient = { activate: jest.fn(), getStatus: jest.fn() };
let mockActivationStep = 'wallet';
let mockOnActivated: () => void = () => undefined;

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
  KalshiWalletActivationSheet: (props: SheetProps) => {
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
  guard: (_: string, action: () => void) => action(),
};
const blockedGuard = { guard: jest.fn() };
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

const HIDDEN = { includeHiddenElements: true };
const COPY = {
  title: strings('predict_next.wallet_activation.card.title'),
  description: strings('predict_next.wallet_activation.card.description'),
  action: strings('predict_next.wallet_activation.card.action'),
};

const dismissSheet = () => {
  const [props] = mockSheet.mock.lastCall ?? [];
  if (!props) {
    throw new Error('Expected the wallet activation sheet to be open');
  }
  act(() => props.onDismiss());
};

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
    expect(view.getByText(COPY.title)).toBeOnTheScreen();
    expect(view.getByText(COPY.description)).toBeOnTheScreen();
    expect(view.getByText(COPY.action, HIDDEN)).toBeOnTheScreen();
    // The description is the instruction, so the row's label carries it, with
    // the description's own period dropped rather than doubled.
    expect(view.getByTestId(TestIds.CARD).props.accessibilityLabel).toBe(
      `${COPY.title}. ${COPY.description.replace(/\.$/, '')}. ${COPY.action}`,
    );
    // The action is part of the row's label, so it must not be a second button.
    expect(view.getAllByRole('button')).toHaveLength(1);
  });

  it('has no close control, so it stays until the wallet is active', () => {
    const view = renderCard();

    expect(view.queryByLabelText(/close/i)).not.toBeOnTheScreen();
  });

  it('never opens setup on its own', () => {
    const view = renderCard();

    expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
    expect(mockSheet).not.toHaveBeenCalled();
  });

  it('opens the sheet from the whole row', () => {
    const view = renderCard();

    fireEvent.press(view.getByTestId(TestIds.CARD));

    expect(mockSheet).toHaveBeenCalledTimes(1);
    expect(mockSheet).toHaveBeenCalledWith(
      expect.objectContaining({ walletAddress: DEMO_PAYOUT_WALLET }),
    );
  });

  it('reopens the sheet from the card after Not now', () => {
    const view = renderCard();
    fireEvent.press(view.getByTestId(TestIds.CARD));
    dismissSheet();
    mockSheet.mockClear();

    fireEvent.press(view.getByTestId(TestIds.CARD));

    expect(mockSheet).toHaveBeenCalledTimes(1);
  });

  it('applies the confirmed activation when the done sheet closes, without another read', () => {
    mockActivationStep = 'done';
    const view = renderCard();
    fireEvent.press(view.getByTestId(TestIds.CARD));

    dismissSheet();

    expect(mockConfirmActive).toHaveBeenCalledTimes(1);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('applies a confirmed activation at once when the sheet is already closed', () => {
    renderCard();

    act(() => mockOnActivated());

    expect(mockConfirmActive).toHaveBeenCalledTimes(1);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  describe('after the KYC decision', () => {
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
