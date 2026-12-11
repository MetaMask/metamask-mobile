import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { DEMO_PAYOUT_WALLET } from './walletActivationConfig';
import { KalshiWalletActivationCard } from './KalshiWalletActivationCard';
import { KalshiWalletActivationTestIds as TestIds } from './KalshiWalletActivation.testIds';
import type { useKalshiPayoutDestinationMode } from './useKalshiPayoutDestinationMode';
import type { KalshiWalletActivation } from './useKalshiWalletActivation';

const mockAccountAddress = '0x1234567890AbcdEF1234567890aBcdef12345678';
let mockStatus: 'approved' | 'active' | 'other' = 'approved';
const mockRefresh = jest.fn();
const mockSheet = jest.fn<
  void,
  [{ onDismiss: () => void; walletAddress: string }]
>();
const mockClient = { activate: jest.fn(), getStatus: jest.fn() };
let mockDestination: ReturnType<typeof useKalshiPayoutDestinationMode>;
let mockActivationState: KalshiWalletActivation['state'];

jest.mock('react-redux', () => ({
  useSelector: (selector: () => unknown) => selector(),
}));
jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      PredictPortfolioService: { invalidateQueries: jest.fn() },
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
jest.mock('./useKalshiActivationStatus', () => ({
  useKalshiActivationStatus: () => ({
    status: mockStatus,
    refresh: mockRefresh,
  }),
}));
jest.mock('./useKalshiPayoutDestinationMode', () => ({
  useKalshiPayoutDestinationMode: () => mockDestination,
}));
jest.mock('./useKalshiWalletActivation', () => ({
  useKalshiWalletActivation: () => ({
    state: mockActivationState,
    activate: jest.fn(),
    retry: jest.fn(),
  }),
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

const openGuard = {
  guard: (_: string, action: () => void) => action(),
};
const blockedGuard = { guard: jest.fn() };

const renderCard = (setupGuard = openGuard) =>
  render(
    <KalshiWalletActivationCard
      venueId={KALSHI_VENUE_ID}
      setupGuard={setupGuard}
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
    mockStatus = 'approved';
    mockDestination = {
      status: 'ready',
      mode: { kind: 'demo', address: DEMO_PAYOUT_WALLET, network: 'base' },
    };
    mockActivationState = { step: 'wallet', busy: false, retryable: false };
    mockRefresh.mockClear();
    mockSheet.mockClear();
  });

  it('does not render for another venue', () => {
    const { toJSON } = render(
      <KalshiWalletActivationCard
        venueId={'other' as never}
        setupGuard={openGuard}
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
    mockStatus = 'active';
    const { toJSON } = renderCard();
    expect(toJSON()).toBeNull();
  });

  it('hides the card while the destination or status is unresolved', () => {
    mockStatus = 'other';
    expect(renderCard().toJSON()).toBeNull();
    mockStatus = 'approved';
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

  it('refreshes the status when closing after activation', () => {
    mockActivationState = { step: 'done', busy: false, retryable: false };
    const view = renderCard();
    fireEvent.press(view.getByText('Set up'));

    dismissSheet();

    expect(mockRefresh).toHaveBeenCalledTimes(1);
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
