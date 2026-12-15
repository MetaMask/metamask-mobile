import React from 'react';
import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from '@testing-library/react-native';

import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { DEMO_PAYOUT_WALLET } from './walletActivationConfig';
import { KalshiWalletActivationCard } from './KalshiWalletActivationCard';
import { KalshiWalletActivationTestIds as TestIds } from './KalshiWalletActivation.testIds';
import type { useKalshiPayoutDestinationMode } from './useKalshiPayoutDestinationMode';
import type {
  KalshiActivationReadSource,
  KalshiActivationStatus,
  KalshiActivationStatusRead,
} from './useKalshiActivationStatus';
import type { KalshiWalletActivation } from './useKalshiWalletActivation';

const mockAccountAddress = '0x1234567890AbcdEF1234567890aBcdef12345678';
const mockRefresh = jest
  .fn<Promise<undefined>, []>()
  .mockResolvedValue(undefined);
const mockConfirmActive = jest.fn();
const mockSheet = jest.fn<
  void,
  [{ onDismiss: () => void; walletAddress: string }]
>();
const mockClient = { activate: jest.fn(), getStatus: jest.fn() };
let mockDestination: ReturnType<typeof useKalshiPayoutDestinationMode>;
let mockActivationState: KalshiWalletActivation['state'];
let mockOnActivated: () => void = () => undefined;

jest.mock('react-redux', () => ({
  useSelector: (selector: () => unknown) => selector(),
}));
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
jest.mock('../../../../selectors/accountsController', () => ({
  selectEvmAddress: () => mockAccountAddress,
  selectInternalEvmAccounts: () => [
    { address: mockAccountAddress, metadata: { name: 'Account 1' } },
  ],
}));
jest.mock('../../../../selectors/identity', () => ({
  selectIsSignedIn: () => true,
}));
jest.mock('../../../../selectors/keyringController', () => ({
  selectIsUnlocked: () => true,
}));
jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => 'HIGH',
}));
jest.mock('../config/predictConfig', () => ({
  resolveVenueAuthProfile: () => ({}),
}));
jest.mock('../selectors/predictConfig', () => ({
  selectPredictConfig: () => ({}),
}));
jest.mock('./createKalshiActivationClient', () => ({
  createKalshiActivationClient: () => mockClient,
}));
jest.mock('./useKalshiPayoutDestinationMode', () => ({
  useKalshiPayoutDestinationMode: () => mockDestination,
}));
jest.mock('./useKalshiWalletActivation', () => ({
  useKalshiWalletActivation: ({ onActivated }: { onActivated: () => void }) => {
    mockOnActivated = onActivated;
    return {
      state: mockActivationState,
      activate: jest.fn(),
      retry: jest.fn(),
    };
  },
}));
jest.mock('./KalshiWalletActivationSheet', () => ({
  KalshiWalletActivationSheet: (props: {
    onDismiss: () => void;
    walletAddress: string;
  }) => {
    mockSheet(props);
    return null;
  },
}));

// `isSettled` and `isBlocked` are not read by the card. They stay on the
// fixture so a returning auto-open effect, which waited for a settled,
// unblocked guard, would open the sheet and fail the mount tests.
const openGuard = {
  isSettled: true,
  isBlocked: false,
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
  setupGuard: Pick<typeof openGuard, 'guard'> = openGuard,
  status?: KalshiActivationStatus,
  source?: KalshiActivationReadSource,
): RenderResult =>
  render(
    <KalshiWalletActivationCard
      venueId={KALSHI_VENUE_ID}
      setupGuard={setupGuard}
      activationStatus={statusRead(status, source)}
    />,
  );

const dismissSheet = () => {
  const [props] = mockSheet.mock.lastCall ?? [];
  if (!props) {
    throw new Error('Expected the wallet activation sheet to be open');
  }
  act(() => props.onDismiss());
};

describe('KalshiWalletActivationCard', () => {
  beforeEach(() => {
    mockDestination = {
      status: 'ready',
      mode: { kind: 'demo', address: DEMO_PAYOUT_WALLET, network: 'base' },
    };
    mockActivationState = { step: 'wallet', busy: false, retryable: false };
    mockRefresh.mockClear();
    mockConfirmActive.mockClear();
    mockSheet.mockClear();
  });

  it('does not render for another venue', () => {
    const { toJSON } = render(
      <KalshiWalletActivationCard
        venueId={'other' as never}
        setupGuard={openGuard}
        activationStatus={statusRead()}
      />,
    );
    expect(toJSON()).toBeNull();
  });

  it('asks the user to set up withdrawals when activation is approved', () => {
    const view = renderCard();
    expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
    expect(view.getByText('Set up withdrawals')).toBeOnTheScreen();
    expect(view.getByText('Set up')).toBeOnTheScreen();
  });

  it('hides the card once the wallet is active', () => {
    const { toJSON } = renderCard(openGuard, 'active');
    expect(toJSON()).toBeNull();
  });

  it('hides the card while the destination or status is unresolved', () => {
    expect(renderCard(openGuard, 'other').toJSON()).toBeNull();
    mockDestination = { status: 'loading' };
    expect(renderCard().toJSON()).toBeNull();
  });

  it('does not open the sheet when Home mounts or remounts', () => {
    const firstView = renderCard();

    expect(firstView.getByTestId(TestIds.CARD)).toBeOnTheScreen();
    expect(mockSheet).not.toHaveBeenCalled();

    firstView.unmount();
    const view = renderCard();

    expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
    expect(mockSheet).not.toHaveBeenCalled();
  });

  it('opens the sheet with the demo wallet address from the card action', () => {
    const view = renderCard();

    fireEvent.press(view.getByText('Set up'));

    expect(mockSheet).toHaveBeenCalledWith(
      expect.objectContaining({ walletAddress: DEMO_PAYOUT_WALLET }),
    );
  });

  it('opens the sheet with the selected account in production', () => {
    mockDestination = {
      status: 'ready',
      mode: { kind: 'production', network: 'base' },
    };
    const view = renderCard();

    fireEvent.press(view.getByText('Set up'));

    expect(mockSheet).toHaveBeenCalledWith(
      expect.objectContaining({ walletAddress: mockAccountAddress }),
    );
  });

  it('keeps the card after Not now and reopens the sheet from it', () => {
    const view = renderCard();
    fireEvent.press(view.getByText('Set up'));

    dismissSheet();
    mockSheet.mockClear();

    expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
    expect(mockSheet).not.toHaveBeenCalled();

    fireEvent.press(view.getByText('Set up'));

    expect(mockSheet).toHaveBeenCalledTimes(1);
  });

  it('applies the confirmed activation when the done sheet closes, without another read', () => {
    mockActivationState = { step: 'done', busy: false, retryable: false };
    const view = renderCard();
    fireEvent.press(view.getByText('Set up'));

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
    it('shows the card without opening setup for an approval the poll found', () => {
      const view = renderCard(openGuard, 'approved', 'poll');

      expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
      expect(mockSheet).not.toHaveBeenCalled();
    });

    const renderPollApprovalThenFocus = () => {
      const view = renderCard(openGuard, 'approved', 'poll');
      view.rerender(
        <KalshiWalletActivationCard
          venueId={KALSHI_VENUE_ID}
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

      fireEvent.press(view.getByText('Set up'));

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

    it('hands the card action to the setup guard', () => {
      const view = renderCard(blockedGuard);

      fireEvent.press(view.getByText('Set up'));

      expect(blockedGuard.guard).toHaveBeenCalledWith(
        'setup',
        expect.any(Function),
      );
      expect(mockSheet).not.toHaveBeenCalled();
    });
  });
});
