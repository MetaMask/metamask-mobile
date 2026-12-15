import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import CardCashbackPanel from './CardCashbackPanel';
import { CashbackPanelSelectors } from './CashbackPanel.testIds';
import { selectCardActiveProviderId } from '../../../../../selectors/cardController';
import useRedeemableWallet from '../../hooks/useRedeemableWallet';
import useRedeemDestination from '../../hooks/useRedeemDestination';
import useImmersveCashbackWallet from '../../Views/Cashback/useImmersveCashbackWallet';
import {
  ImpactMoment,
  fireImpact,
  playSuccessNotification,
} from '../../../../../util/haptics';

const mockNavigate = jest.fn();
const mockNavigation = {
  navigate: (...args: unknown[]) => mockNavigate(...args),
};
const mockStartLinkFlow = jest.fn();

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

jest.mock('../../../../../selectors/cardController', () => ({
  selectCardHomeDataStatus: () => 'success',
  selectCardActiveProviderId: jest.fn(() => 'baanx'),
}));

const mockAccountByAddress = jest.fn();
jest.mock('../../../../../selectors/accountsController', () => {
  const actual = jest.requireActual(
    '../../../../../selectors/accountsController',
  );
  return {
    ...actual,
    getMemoizedInternalAccountByAddress: (_state: unknown, address: string) =>
      mockAccountByAddress(address),
  };
});

jest.mock('../../hooks/useRedeemableWallet');
jest.mock('../../hooks/useRedeemDestination');
jest.mock('../../Views/Cashback/useImmersveCashbackWallet');
jest.mock('../../hooks/useMoneyAccountCardLinkage', () => ({
  useMoneyAccountCardLinkage: () => ({
    startLinkFlow: mockStartLinkFlow,
    canLink: true,
  }),
}));
jest.mock('../../../../../util/haptics');

const mockWithdraw = jest.fn();
const mockResetWithdraw = jest.fn();
const mockShowToast = jest.mocked(toast);

const walletState = (overrides: Record<string, unknown> = {}) =>
  ({
    wallet: { balance: '12.30', currency: 'musd', isWithdrawable: true },
    isLoading: false,
    error: null,
    estimation: { price: '0', network: 'monad', currency: 'musd' },
    isEstimating: false,
    fetchEstimation: jest.fn(async () => undefined),
    withdraw: mockWithdraw,
    isWithdrawing: false,
    withdrawError: null,
    monitoringStatus: 'idle',
    monitoringError: null,
    resetWithdraw: mockResetWithdraw,
    ...overrides,
  }) as unknown as ReturnType<typeof useRedeemableWallet>;

const destinationState = (
  overrides: Partial<ReturnType<typeof useRedeemDestination>> = {},
) =>
  ({
    caipChainId: 'eip155:143',
    symbol: 'musd',
    isResolved: true,
    isMoneyAccountDestination: true,
    hasApprovedDestination: true,
    delegationToken: null,
    receivingAddress: undefined,
    ...overrides,
  }) as ReturnType<typeof useRedeemDestination>;

const panelTree = (
  props: React.ComponentProps<typeof CardCashbackPanel> = {},
) => <CardCashbackPanel {...props} />;

const renderPanel = (
  props: React.ComponentProps<typeof CardCashbackPanel> = {},
) => render(panelTree(props));

const pressPill = async (
  getByTestId: ReturnType<typeof render>['getByTestId'],
) => {
  await act(async () => {
    fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));
  });
};

describe('CardCashbackPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(selectCardActiveProviderId).mockReturnValue('baanx');
    jest.mocked(useRedeemableWallet).mockReturnValue(walletState());
    jest.mocked(useRedeemDestination).mockReturnValue(destinationState());
    jest.mocked(useImmersveCashbackWallet).mockReturnValue(walletState());
    mockAccountByAddress.mockReturnValue(undefined);
  });

  it('reads the Baanx reward wallet when the active card is Baanx', () => {
    renderPanel();

    expect(useRedeemableWallet).toHaveBeenCalledWith('cashback');
    expect(useImmersveCashbackWallet).not.toHaveBeenCalled();
  });

  it('shows the full balance as ready to claim', () => {
    const { getByTestId } = renderPanel();

    expect(getByTestId(CashbackPanelSelectors.PILL)).toHaveTextContent(
      '$12.30',
    );
    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      strings('card.card_home.cashback_panel.ready'),
    );
  });

  it('claims the full balance straight away, with no wallet check', async () => {
    const { getByTestId } = renderPanel();

    await pressPill(getByTestId);

    expect(mockWithdraw).toHaveBeenCalledTimes(1);
    expect(mockWithdraw).toHaveBeenCalledWith('12.30');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('claims a small balance in full, with no minimum', async () => {
    jest.mocked(useRedeemableWallet).mockReturnValue(
      walletState({
        wallet: { balance: '2.30', currency: 'musd', isWithdrawable: true },
      }),
    );
    const { getByTestId } = renderPanel();

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      strings('card.card_home.cashback_panel.ready'),
    );
    await pressPill(getByTestId);

    expect(mockWithdraw).toHaveBeenCalledWith('2.30');
  });

  it('fires one firm haptic when Claim is tapped', async () => {
    const { getByTestId } = renderPanel();

    await pressPill(getByTestId);

    expect(fireImpact).toHaveBeenCalledTimes(1);
    expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
  });

  it.each([
    [100, '1% cashback'],
    [300, '3% cashback'],
  ])('shows the backend rate of %s bps as "%s"', (cashbackRateBps, title) => {
    const { getByTestId } = renderPanel({ cashbackRateBps });

    expect(getByTestId(CashbackPanelSelectors.TITLE)).toHaveTextContent(title);
  });

  it.each([undefined, null])(
    'shows a plain "Cashback" title when the rate is unknown (%s)',
    (cashbackRateBps) => {
      const { getByTestId } = renderPanel({ cashbackRateBps });

      expect(getByTestId(CashbackPanelSelectors.TITLE)).toHaveTextContent(
        strings('card.card_home.cashback_panel.title'),
        { exact: true },
      );
    },
  );

  describe('unclaimable balances', () => {
    const expectNoClaim = () => {
      expect(fireImpact).not.toHaveBeenCalled();
      expect(mockWithdraw).not.toHaveBeenCalled();
      expect(playSuccessNotification).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    };

    it('asks to keep spending when the balance is at or below the fee', () => {
      const onUnclaimable = jest.fn();
      jest.mocked(useRedeemableWallet).mockReturnValue(
        walletState({
          wallet: { balance: '0.04', currency: 'musd', isWithdrawable: true },
          estimation: { price: '0.05', network: 'linea', currency: 'musd' },
        }),
      );
      const { getByTestId } = renderPanel({ onUnclaimable });

      expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
        strings('card.card_home.cashback_panel.keep_spending'),
      );
      fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));

      expect(onUnclaimable).not.toHaveBeenCalled();
      expectNoClaim();
    });

    it('opens the unclaimable sheet when the backend says not withdrawable', () => {
      const onUnclaimable = jest.fn();
      const onCelebrate = jest.fn();
      jest.mocked(useRedeemableWallet).mockReturnValue(
        walletState({
          wallet: { balance: '12.30', currency: 'musd', isWithdrawable: false },
        }),
      );
      const { getByTestId } = renderPanel({ onUnclaimable, onCelebrate });

      expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
        strings('card.card_home.cashback_panel.ready'),
      );
      expect(getByTestId(CashbackPanelSelectors.PILL)).toHaveTextContent(
        '$12.30',
      );
      fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));

      expect(onUnclaimable).toHaveBeenCalledTimes(1);
      expect(onCelebrate).not.toHaveBeenCalled();
      expectNoClaim();
    });

    it('opens the unclaimable sheet when the destination is unresolved', () => {
      const onUnclaimable = jest.fn();
      jest
        .mocked(useRedeemDestination)
        .mockReturnValue(destinationState({ isResolved: false }));
      const { getByTestId } = renderPanel({ onUnclaimable });

      expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
        strings('card.card_home.cashback_panel.ready'),
      );
      fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));

      expect(onUnclaimable).toHaveBeenCalledTimes(1);
      expect(mockStartLinkFlow).not.toHaveBeenCalled();
      expectNoClaim();
    });
  });

  it('names the wallet in the payout toast for Linea and Base', async () => {
    jest.mocked(useRedeemDestination).mockReturnValue(
      destinationState({
        isMoneyAccountDestination: false,
        receivingAddress: '0x924A44B5b4FD33e5C4b14765d7168dFa6fAC4395',
      }),
    );
    mockAccountByAddress.mockReturnValue({ metadata: { name: 'Account 2' } });
    const onCelebrate = jest.fn();
    const { getByTestId, rerender } = renderPanel({ onCelebrate });

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      strings('card.card_home.cashback_panel.ready'),
    );
    await pressPill(getByTestId);
    jest
      .mocked(useRedeemableWallet)
      .mockReturnValue(walletState({ monitoringStatus: 'success' }));
    rerender(panelTree({ onCelebrate }));
    await act(async () => {
      onCelebrate.mock.calls[0][0]();
    });

    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '$12.30 cashback sent to Account 2',
        severity: ToastSeverity.Success,
      }),
    );
  });

  it('shows a spinner state while the payout is in flight', () => {
    jest
      .mocked(useRedeemableWallet)
      .mockReturnValue(walletState({ monitoringStatus: 'monitoring' }));
    const { getByTestId } = renderPanel();

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      strings('card.card_home.cashback_panel.claiming'),
    );
  });

  it('celebrates a successful payout, then toasts once the rain ends', async () => {
    const onCelebrate = jest.fn();
    jest
      .mocked(useRedeemableWallet)
      .mockReturnValue(walletState({ monitoringStatus: 'success' }));

    renderPanel({ onCelebrate });

    expect(playSuccessNotification).toHaveBeenCalled();
    expect(onCelebrate).toHaveBeenCalledTimes(1);
    expect(mockResetWithdraw).toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();

    await act(async () => {
      onCelebrate.mock.calls[0][0]();
    });

    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: strings('card.card_home.cashback_panel.payout_toast_generic'),
        severity: ToastSeverity.Success,
      }),
    );
  });

  it('shows a failure toast when the payout fails', () => {
    jest
      .mocked(useRedeemableWallet)
      .mockReturnValue(walletState({ monitoringStatus: 'failed' }));

    renderPanel();

    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: strings('card.card_home.cashback_panel.payout_failed'),
        severity: ToastSeverity.Danger,
      }),
    );
  });

  it('shimmers the claim pill while a payout is ready', async () => {
    const { findByTestId } = renderPanel();

    expect(
      await findByTestId(CashbackPanelSelectors.PILL_SHIMMER),
    ).toBeOnTheScreen();
  });

  it('starts Money account setup from the pill when it is missing', () => {
    jest
      .mocked(useRedeemDestination)
      .mockReturnValue(destinationState({ hasApprovedDestination: false }));
    const { getByTestId } = renderPanel();

    fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));

    expect(mockStartLinkFlow).toHaveBeenCalled();
  });

  it('opens Linea funding setup when the wallet destination is not approved', () => {
    jest.mocked(useRedeemDestination).mockReturnValue(
      destinationState({
        isMoneyAccountDestination: false,
        hasApprovedDestination: false,
        receivingAddress: '0x924A44B5b4FD33e5C4b14765d7168dFa6fAC4395',
      }),
    );
    const { getByTestId } = renderPanel();

    fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));

    expect(mockNavigate).toHaveBeenCalledWith(
      'CardSpendingLimit',
      expect.objectContaining({ flow: 'enable' }),
    );
  });
});

describe('CardCashbackPanel Immersve', () => {
  const immersveSource = (overrides: Record<string, unknown> = {}) =>
    walletState({
      destination: destinationState(),
      ...overrides,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(selectCardActiveProviderId).mockReturnValue('immersve');
    jest.mocked(useRedeemableWallet).mockReturnValue(walletState());
    jest.mocked(useRedeemDestination).mockReturnValue(destinationState());
    jest.mocked(useImmersveCashbackWallet).mockReturnValue(immersveSource());
    mockAccountByAddress.mockReturnValue(undefined);
  });

  it('reads Rewards Money instead of the Baanx wallet', () => {
    renderPanel();

    expect(useImmersveCashbackWallet).toHaveBeenCalled();
    expect(useRedeemableWallet).not.toHaveBeenCalled();
  });

  it('claims a claimable balance and celebrates the payout', async () => {
    const onCelebrate = jest.fn();
    const { getByTestId, rerender } = renderPanel({ onCelebrate });

    await pressPill(getByTestId);

    expect(mockWithdraw).toHaveBeenCalledWith('12.30');
    jest
      .mocked(useImmersveCashbackWallet)
      .mockReturnValue(immersveSource({ monitoringStatus: 'success' }));
    rerender(panelTree({ onCelebrate }));

    expect(onCelebrate).toHaveBeenCalledTimes(1);
    expect(playSuccessNotification).toHaveBeenCalled();
  });

  it('shows the source failure copy when the claim fails', () => {
    jest.mocked(useImmersveCashbackWallet).mockReturnValue(
      immersveSource({
        monitoringStatus: 'failed',
        labels: { failure: 'Your Money account cannot sign this claim' },
      }),
    );

    renderPanel();

    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Your Money account cannot sign this claim',
        severity: ToastSeverity.Danger,
      }),
    );
  });

  it('shows blocked funds that are not claimable yet and explains why', () => {
    const onUnclaimable = jest.fn();
    const notice =
      "Claiming mUSD back isn't available yet. Your balance is safe, and you can claim it once claiming opens.";
    jest.mocked(useImmersveCashbackWallet).mockReturnValue(
      immersveSource({
        wallet: { balance: '0', currency: 'musd', isWithdrawable: false },
        awaitingBalance: '4.65',
        notice: { severity: 'info', description: notice },
        labels: { actionUnavailable: 'Claiming not available yet' },
      }),
    );
    const { getByTestId, queryByTestId } = renderPanel({ onUnclaimable });

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      strings('card.card_home.cashback_panel.not_yet_claimable'),
    );
    expect(getByTestId(CashbackPanelSelectors.PILL)).toHaveTextContent('$4.65');
    expect(queryByTestId(CashbackPanelSelectors.PILL_SHIMMER)).toBeNull();
    fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));

    expect(onUnclaimable).toHaveBeenCalledWith(notice);
    expect(mockWithdraw).not.toHaveBeenCalled();
    expect(fireImpact).not.toHaveBeenCalled();
  });

  it('shows only the claimable amount when some cashback can be claimed', () => {
    jest.mocked(useImmersveCashbackWallet).mockReturnValue(
      immersveSource({
        wallet: { balance: '1.25', currency: 'musd', isWithdrawable: true },
        awaitingBalance: '4.65',
      }),
    );
    const { getByTestId } = renderPanel();

    expect(getByTestId(CashbackPanelSelectors.PILL)).toHaveTextContent('$1.25');
    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      strings('card.card_home.cashback_panel.ready'),
    );
  });

  it('shows the lifetime total when nothing is waiting to be claimed', () => {
    jest.mocked(useImmersveCashbackWallet).mockReturnValue(
      immersveSource({
        wallet: { balance: '0', currency: 'musd', isWithdrawable: false },
        awaitingBalance: '0',
        lifetimeEarned: '3.40',
      }),
    );
    const { getByTestId } = renderPanel();

    expect(getByTestId(CashbackPanelSelectors.SUBLABEL)).toHaveTextContent(
      '$3.40 lifetime',
    );
  });

  it('passes the blocked-claim reason when the balance cannot be claimed', () => {
    const onUnclaimable = jest.fn();
    jest
      .mocked(useRedeemDestination)
      .mockReturnValue(destinationState({ isResolved: false }));
    jest.mocked(useImmersveCashbackWallet).mockReturnValue(
      immersveSource({
        wallet: { balance: '12.30', currency: 'musd', isWithdrawable: false },
        labels: {
          actionUnavailable: 'Your Money account cannot sign this claim',
        },
      }),
    );
    const { getByTestId } = renderPanel({ onUnclaimable });

    fireEvent.press(getByTestId(CashbackPanelSelectors.PILL));

    expect(onUnclaimable).toHaveBeenCalledWith(
      'Your Money account cannot sign this claim',
    );
    expect(mockWithdraw).not.toHaveBeenCalled();
    expect(fireImpact).not.toHaveBeenCalled();
  });

  it('claims from the source destination when Baanx has none', async () => {
    jest.mocked(useRedeemDestination).mockReturnValue(
      destinationState({
        isResolved: false,
        hasApprovedDestination: false,
      }),
    );
    const { getByTestId } = renderPanel();

    await pressPill(getByTestId);

    expect(mockWithdraw).toHaveBeenCalledWith('12.30');
    expect(mockStartLinkFlow).not.toHaveBeenCalled();
  });
});
