import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { DEMO_PAYOUT_WALLET } from './walletActivationConfig';
import { KalshiWalletActivationCard } from './KalshiWalletActivationCard';
import { KalshiWalletActivationTestIds as TestIds } from './KalshiWalletActivation.testIds';

let mockStatus: 'approved' | 'active' | 'other' = 'approved';
let mockSource: 'focus' | 'poll' | null = 'focus';
let mockKycStatus: string | null = 'approved';
const mockRefresh = jest
  .fn<Promise<undefined>, []>()
  .mockResolvedValue(undefined);
const mockUseStatus = jest.fn();
const mockSheet = jest.fn();
const mockClient = { activate: jest.fn(), getStatus: jest.fn() };
let mockDestination:
  | {
      status: 'ready';
      mode: { kind: 'demo'; address: string; network: 'base' };
    }
  | { status: 'loading' } = {
  status: 'ready',
  mode: { kind: 'demo', address: DEMO_PAYOUT_WALLET, network: 'base' },
};

jest.mock('react-redux', () => ({
  useSelector: (selector: () => unknown) => selector(),
}));
jest.mock('./selectKalshiKycStatus', () => ({
  selectKalshiKycStatus: () => mockKycStatus,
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
  selectEvmAddress: () => '0x1234567890AbcdEF1234567890aBcdef12345678',
  selectInternalEvmAccounts: () => [
    {
      address: '0x1234567890AbcdEF1234567890aBcdef12345678',
      metadata: { name: 'Account 1' },
    },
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
  useKalshiActivationStatus: (options: unknown) => {
    mockUseStatus(options);
    return { status: mockStatus, source: mockSource, refresh: mockRefresh };
  },
}));
jest.mock('./useKalshiPayoutDestinationMode', () => ({
  useKalshiPayoutDestinationMode: () => mockDestination,
}));
jest.mock('./useKalshiWalletActivation', () => ({
  useKalshiWalletActivation: () => ({
    state: { step: 'wallet', busy: false, retryable: false },
    activate: jest.fn(),
    retry: jest.fn(),
  }),
}));
jest.mock('./KalshiWalletActivationSheet', () => ({
  KalshiWalletActivationSheet: (props: unknown) => {
    mockSheet(props);
    return null;
  },
}));

const openGuard = {
  isBlocked: false,
  isSettled: true,
  guard: (_: string, action: () => void) => action(),
};
const blockedGuard = { isBlocked: true, isSettled: true, guard: jest.fn() };

const renderCard = (setupGuard = openGuard) =>
  render(
    <KalshiWalletActivationCard
      venueId={KALSHI_VENUE_ID}
      setupGuard={setupGuard}
    />,
  );

describe('KalshiWalletActivationCard', () => {
  beforeEach(() => {
    mockStatus = 'approved';
    mockSource = 'focus';
    mockKycStatus = 'approved';
    mockDestination = {
      status: 'ready',
      mode: { kind: 'demo', address: DEMO_PAYOUT_WALLET, network: 'base' },
    };
    mockRefresh.mockClear();
    mockSheet.mockClear();
    mockUseStatus.mockClear();
  });

  describe('after the KYC decision', () => {
    it.each([
      ['approved', true],
      ['pending', false],
      [null, false],
    ] as const)(
      'lets the onboarding status poll when KYC is %s: %s',
      (kycStatus, pollEnabled) => {
        mockKycStatus = kycStatus;
        mockStatus = 'other';

        renderCard();

        expect(mockUseStatus).toHaveBeenLastCalledWith(
          expect.objectContaining({ pollEnabled, networkTier: 'WIFI' }),
        );
      },
    );

    it('shows the card without opening setup for an approval the poll found', () => {
      mockSource = 'poll';

      const view = renderCard();

      expect(view.getByTestId(TestIds.CARD)).toBeOnTheScreen();
      expect(mockSheet).not.toHaveBeenCalled();
    });

    const renderPollApprovalThenFocus = () => {
      mockSource = 'poll';
      const view = renderCard();
      mockSource = 'focus';
      view.rerender(
        <KalshiWalletActivationCard
          venueId={KALSHI_VENUE_ID}
          setupGuard={openGuard}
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

    fireEvent.press(view.getByText('Set up'));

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
        venueId={KALSHI_VENUE_ID}
        setupGuard={blockedGuard}
      />,
    );
    expect(mockSheet).not.toHaveBeenCalled();
  });

  it('opens on its own once settled and not blocked', () => {
    const view = renderCard({ ...openGuard, isSettled: false });

    view.rerender(
      <KalshiWalletActivationCard
        venueId={KALSHI_VENUE_ID}
        setupGuard={openGuard}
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
