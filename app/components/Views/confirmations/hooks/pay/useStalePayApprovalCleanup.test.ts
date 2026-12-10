import { useNavigation } from '@react-navigation/native';
import {
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, AppStateStatus, Linking } from 'react-native';
import { useSelector } from 'react-redux';

import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import NavigationService from '../../../../../core/NavigationService';
import { selectUnapprovedTransactions } from '../../../../../selectors/transactionController';
import { useStalePayApprovalCleanup } from './useStalePayApprovalCleanup';

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    rejectPendingApproval: jest.fn(),
  },
}));

jest.mock('../../../../../core/NavigationService', () => ({
  __esModule: true,
  default: {
    getCurrentRoute: jest.fn(),
  },
}));

jest.mock('../../../../../selectors/transactionController', () => ({
  selectUnapprovedTransactions: jest.fn(),
}));

function createTransactionMeta(
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta {
  return {
    chainId: '0x1',
    id: 'tx-pay-1',
    networkClientId: 'mainnet',
    origin: 'metamask',
    status: TransactionStatus.unapproved,
    time: 1727282253048,
    txParams: {
      from: '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477',
    },
    type: TransactionType.perpsDeposit,
    ...overrides,
  };
}

function setup({
  routeName = Routes.PERPS.MARKET_DETAILS,
  unapprovedTransactions = [],
}: {
  routeName?: string;
  unapprovedTransactions?: TransactionMeta[];
} = {}) {
  jest.useFakeTimers();
  jest.clearAllMocks();

  let appStateHandler: ((nextAppState: AppStateStatus) => void) | undefined;
  let linkingUrlHandler: ((event: { url: string }) => void) | undefined;
  let navStateHandler: (() => void) | undefined;

  const removeAppState = jest.fn();
  const removeLinking = jest.fn();
  const unsubscribeNavState = jest.fn();
  const addListener = jest.fn((event: string, handler: () => void) => {
    if (event === 'state') {
      navStateHandler = handler;
    }
    return unsubscribeNavState;
  });

  (AppState as { currentState: AppStateStatus }).currentState = 'active';

  const appStateSpy = jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_, handler) => {
      appStateHandler = handler;
      return {
        remove: removeAppState,
      };
    });

  const linkingSpy = jest
    .spyOn(Linking, 'addEventListener')
    .mockImplementation((_, handler) => {
      linkingUrlHandler = handler;
      return {
        remove: removeLinking,
      } as unknown as ReturnType<typeof Linking.addEventListener>;
    });

  jest.mocked(useNavigation).mockReturnValue({
    addListener,
  });

  jest
    .mocked(NavigationService.getCurrentRoute)
    .mockReturnValue(
      routeName ? { key: 'route-key', name: routeName } : undefined,
    );

  jest
    .mocked(selectUnapprovedTransactions)
    .mockReturnValue(unapprovedTransactions);

  jest.mocked(useSelector).mockImplementation((selector) => {
    if (selector === selectUnapprovedTransactions) {
      return selectUnapprovedTransactions({} as never);
    }
    return undefined;
  });

  return {
    appStateSpy,
    emitAppState: (nextState: AppStateStatus) => {
      act(() => {
        appStateHandler?.(nextState);
      });
    },
    emitLinkingUrl: (url = 'metamask://wallet') => {
      act(() => {
        linkingUrlHandler?.({ url });
      });
    },
    emitNavState: (nextRouteName?: string) => {
      jest
        .mocked(NavigationService.getCurrentRoute)
        .mockReturnValue(
          nextRouteName ? { key: 'route-key', name: nextRouteName } : undefined,
        );
      act(() => {
        navStateHandler?.();
      });
    },
    linkingSpy,
    removeAppState,
    removeLinking,
    unsubscribeNavState,
  };
}

describe('useStalePayApprovalCleanup', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('registers and removes navigation, AppState, and Linking listeners on unmount', () => {
    const { removeAppState, removeLinking, unsubscribeNavState } = setup();

    const { unmount } = renderHook(() => useStalePayApprovalCleanup());
    unmount();

    expect(unsubscribeNavState).toHaveBeenCalledTimes(1);
    expect(removeAppState).toHaveBeenCalledTimes(1);
    expect(removeLinking).toHaveBeenCalledTimes(1);
  });

  it('rejects stale unapproved pay deposits when outside an active confirmation route', () => {
    const staleTx = createTransactionMeta({
      id: 'stale-perps-deposit',
      type: TransactionType.perpsDeposit,
    });
    setup({
      routeName: Routes.PERPS.MARKET_DETAILS,
      unapprovedTransactions: [staleTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    act(() => {
      jest.runAllTimers();
    });

    expect(Engine.rejectPendingApproval).toHaveBeenCalledTimes(1);
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'stale-perps-deposit',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
  });

  it('does not reject when focused on an active confirmation route', () => {
    const activeTx = createTransactionMeta({
      id: 'active-perps-deposit',
      type: TransactionType.perpsDeposit,
    });
    setup({
      routeName: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
      unapprovedTransactions: [activeTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    act(() => {
      jest.runAllTimers();
    });

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();
  });

  it('does not reject when the current route is not yet mounted', () => {
    const pendingTx = createTransactionMeta({
      id: 'startup-deposit',
      type: TransactionType.moneyAccountDeposit,
    });
    setup({
      unapprovedTransactions: [pendingTx],
    });
    jest.mocked(NavigationService.getCurrentRoute).mockReturnValue(undefined);

    renderHook(() => useStalePayApprovalCleanup());

    act(() => {
      jest.runAllTimers();
    });

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();
  });

  it('cancels deferred cleanup when navigation enters a confirmation route before the next tick', () => {
    const pendingTx = createTransactionMeta({
      id: 'kalshi-deposit',
      type: TransactionType.predictKalshiDeposit,
    });
    setup({
      routeName: Routes.PREDICT.MARKET_LIST,
      unapprovedTransactions: [pendingTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    jest.mocked(NavigationService.getCurrentRoute).mockReturnValue({
      key: 'route-key',
      name: Routes.CONFIRMATION_REQUEST_MODAL,
    });

    act(() => {
      jest.runAllTimers();
    });

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();
  });

  it('preserves prewarmable deposit-and-order transactions while viewing a market screen', () => {
    const prewarmTx = createTransactionMeta({
      id: 'prewarm-order',
      type: TransactionType.perpsDepositAndOrder,
    });
    setup({
      routeName: Routes.PERPS.MARKET_DETAILS,
      unapprovedTransactions: [prewarmTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    act(() => {
      jest.runAllTimers();
    });

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();
  });

  it('rejects all unapproved pay transactions including order transactions when leaving a confirmation flow', () => {
    const orderTx = createTransactionMeta({
      id: 'abandoned-order',
      type: TransactionType.perpsDepositAndOrder,
    });
    const { emitNavState } = setup({
      routeName: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
      unapprovedTransactions: [orderTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    emitNavState(Routes.PERPS.MARKET_DETAILS);

    expect(Engine.rejectPendingApproval).toHaveBeenCalledTimes(1);
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'abandoned-order',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
  });

  it('preserves pay transactions when moving between routes inside an active confirmation flow', () => {
    const depositTx = createTransactionMeta({
      id: 'active-deposit',
      type: TransactionType.perpsDeposit,
    });
    const { emitNavState } = setup({
      routeName: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
      unapprovedTransactions: [depositTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    emitNavState(Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET);

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();
  });

  it('rejects unapproved pay transactions when returning from background outside a confirmation route', () => {
    const orderTx = createTransactionMeta({
      id: 'background-order',
      type: TransactionType.perpsDepositAndOrder,
    });
    const { emitAppState } = setup({
      routeName: Routes.PERPS.MARKET_DETAILS,
      unapprovedTransactions: [orderTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    emitAppState('background');
    emitAppState('active');

    expect(Engine.rejectPendingApproval).toHaveBeenCalledTimes(1);
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'background-order',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
  });

  it('preserves unapproved pay transactions on foreground return inside a confirmation route without a deeplink', () => {
    const depositTx = createTransactionMeta({
      id: 'foreground-deposit',
      type: TransactionType.perpsDeposit,
    });
    const { emitAppState } = setup({
      routeName: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
      unapprovedTransactions: [depositTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    emitAppState('background');
    emitAppState('active');

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();
  });

  it('rejects unapproved pay transactions on foreground return inside a confirmation route when a deeplink arrived', () => {
    const depositTx = createTransactionMeta({
      id: 'deeplink-deposit',
      type: TransactionType.perpsDeposit,
    });
    const { emitAppState, emitLinkingUrl } = setup({
      routeName: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
      unapprovedTransactions: [depositTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    emitAppState('background');
    emitLinkingUrl('metamask://wc');
    emitAppState('active');

    expect(Engine.rejectPendingApproval).toHaveBeenCalledTimes(1);
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'deeplink-deposit',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
  });

  it('ignores inactive to active transitions and non-pay transactions', () => {
    const simpleSendTx = createTransactionMeta({
      id: 'simple-send',
      type: TransactionType.simpleSend,
    });
    const { emitAppState } = setup({
      routeName: Routes.WALLET.HOME,
      unapprovedTransactions: [simpleSendTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    act(() => {
      jest.runAllTimers();
    });
    emitAppState('inactive');
    emitAppState('active');

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();
  });

  it('preserves unapproved pay transactions while in Ramps Buy from CustomAmountBuy and rejects only after leaving confirmation', () => {
    const depositTx = createTransactionMeta({
      id: 'buy-flow-deposit',
      type: TransactionType.perpsDeposit,
    });
    const { emitAppState, emitNavState } = setup({
      routeName: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
      unapprovedTransactions: [depositTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    emitNavState(Routes.RAMP.BUILD_QUOTE);
    act(() => {
      jest.runAllTimers();
    });
    emitNavState(Routes.RAMP.MODALS.PAYMENT_SELECTION);
    emitAppState('background');
    emitAppState('active');
    emitNavState(Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS);

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();

    emitNavState(Routes.PERPS.MARKET_DETAILS);

    expect(Engine.rejectPendingApproval).toHaveBeenCalledTimes(1);
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'buy-flow-deposit',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
  });

  it('preserves unapproved pay deposits across headless fiat buy routes and 3DS background returns, and rejects after leaving confirmation', () => {
    const perpsDepositTx = createTransactionMeta({
      id: 'fiat-perps-deposit',
      type: TransactionType.perpsDeposit,
    });
    const predictDepositTx = createTransactionMeta({
      id: 'fiat-predict-deposit',
      type: TransactionType.predictDeposit,
    });
    const moneyAccountDepositTx = createTransactionMeta({
      id: 'fiat-money-account-deposit',
      type: TransactionType.moneyAccountDeposit,
    });
    const { emitAppState, emitNavState } = setup({
      routeName: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
      unapprovedTransactions: [
        perpsDepositTx,
        predictDepositTx,
        moneyAccountDepositTx,
      ],
    });

    renderHook(() => useStalePayApprovalCleanup());

    emitNavState(Routes.RAMP.HEADLESS_ENTRY);
    act(() => {
      jest.runAllTimers();
    });
    emitNavState(Routes.RAMP.TOKEN_SELECTION_ROOT);
    emitNavState(Routes.RAMP.HEADLESS_HOST);
    emitAppState('background');
    emitAppState('active');
    emitNavState(Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS);

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();

    emitNavState(Routes.PERPS.MARKET_DETAILS);

    expect(Engine.rejectPendingApproval).toHaveBeenCalledTimes(3);
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'fiat-perps-deposit',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'fiat-predict-deposit',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'fiat-money-account-deposit',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
  });

  it('preserves non-pay approvals such as dapp transactions when cleaning up stale pay approvals', () => {
    const dappTx = createTransactionMeta({
      id: 'dapp-contract-tx',
      origin: 'https://app.uniswap.org',
      type: TransactionType.contractInteraction,
    });
    const stalePayTx = createTransactionMeta({
      id: 'stale-pay-tx',
      type: TransactionType.perpsDeposit,
    });
    const { emitAppState, emitNavState } = setup({
      routeName: Routes.WALLET.HOME,
      unapprovedTransactions: [dappTx, stalePayTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    act(() => {
      jest.runAllTimers();
    });
    emitNavState(Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS);
    emitNavState(Routes.WALLET.HOME);
    emitAppState('background');
    emitAppState('active');

    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'stale-pay-tx',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
    expect(Engine.rejectPendingApproval).not.toHaveBeenCalledWith(
      'dapp-contract-tx',
      expect.anything(),
      expect.anything(),
    );
  });

  it('preserves pending perpsDepositAndOrder approvals when navigating to Perps TP/SL or cross-margin warning routes, and rejects after leaving confirmation', () => {
    const orderTx = createTransactionMeta({
      id: 'perps-order-with-tpsl',
      type: TransactionType.perpsDepositAndOrder,
    });
    const { emitAppState, emitNavState } = setup({
      routeName: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
      unapprovedTransactions: [orderTx],
    });

    renderHook(() => useStalePayApprovalCleanup());

    emitNavState(Routes.PERPS.TPSL);
    act(() => {
      jest.runAllTimers();
    });
    emitAppState('background');
    emitAppState('active');
    emitNavState(Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS);
    emitNavState(Routes.PERPS.MODALS.CROSS_MARGIN_WARNING);
    emitNavState(Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS);

    expect(Engine.rejectPendingApproval).not.toHaveBeenCalled();

    emitNavState(Routes.PERPS.MARKET_DETAILS);

    expect(Engine.rejectPendingApproval).toHaveBeenCalledTimes(1);
    expect(Engine.rejectPendingApproval).toHaveBeenCalledWith(
      'perps-order-with-tpsl',
      expect.any(Error),
      { ignoreMissing: true, logErrors: false },
    );
  });
});
