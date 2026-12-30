import '../../../../../../tests/component-view/mocks';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import Engine from '../../../../../core/Engine';
import Routes from '../../../../../constants/navigation/Routes';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import {
  clearPendingTransactions,
  pendingTransaction,
  PREDICT_FUNDING_PENDING_TX_ID,
  PredictFundingRendererTestIds,
  renderMoneyTransferSheetView,
  restorePredictFundingEngine,
  seedEngineTransactions,
  switchPredictVenue,
  type PredictFundingVenue,
} from '../../../../../../tests/component-view/renderers/predictFunding';
import { MoneyTransferSheetTestIds } from './MoneyTransferSheet.testIds';
import { BankWithdrawRecipientOptionsTestIds } from '../../../Ramp/Views/BankWithdraw/BankWithdrawRecipientOptions.testIds';
import { BankWithdrawRoutes } from '../../../Ramp/Views/BankWithdraw/routes';
import {
  MoneyTransferHostTestIds,
  renderMoneyTransferSheetForBankWithdraw,
} from '../../../../../../tests/component-view/renderers/bankWithdraw';
import NavigationService from '../../../../../core/NavigationService';
import { strings } from '../../../../../../locales/i18n';
import {
  subscribeToDesignSystemToast,
  type DesignSystemToastCopy,
} from '../../../../../../tests/component-view/designSystemToastBridge';
import {
  MONEY_TEST_EVM_ACCOUNT_ADDRESS,
  withMoneyWithdrawState,
} from '../../../../../../tests/component-view/presets/moneyAccount';

const routeProbe = (routeName: string) => `route-${routeName}`;

const mockDepositWithConfirmation = jest.mocked(
  Engine.context.PredictController.depositWithConfirmation,
);

const openSheet = async (
  venue: PredictFundingVenue,
  options: { pending?: boolean; predictTradingEnabled?: boolean } = {},
) => {
  const transactions = options.pending ? [pendingTransaction()] : [];
  const rejectRequest = seedEngineTransactions(transactions);
  const view = renderMoneyTransferSheetView({
    venue,
    transactions,
    predictTradingEnabled: options.predictTradingEnabled,
  });
  fireEvent.press(
    await view.findByTestId(PredictFundingRendererTestIds.OPEN_SHEET),
  );
  await view.findByTestId(MoneyTransferSheetTestIds.CONTAINER);
  return { ...view, rejectRequest };
};

describeForPlatforms('MoneyTransferSheet Predict funding gate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset first so a previous test's queued mockResolvedValueOnce cannot
    // pre-empt this test's base implementation.
    mockDepositWithConfirmation
      .mockReset()
      .mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    restorePredictFundingEngine();
  });

  describe('while Polymarket is active', () => {
    it('offers the Predictions account transfer', async () => {
      const { getByTestId } = await openSheet('polymarket');

      expect(
        getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      ).toBeEnabled();
      expect(
        getByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
      ).toBeOnTheScreen();
    });

    it('opens the Predict deposit confirmation and starts the deposit', async () => {
      const { getByTestId, findByTestId } = await openSheet('polymarket');

      fireEvent.press(
        getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      );

      expect(
        await findByTestId(routeProbe(Routes.PREDICT.ROOT)),
      ).toBeOnTheScreen();
      await waitFor(() =>
        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1),
      );
    });

    it('still lands on the confirmation when the deposit fails to start', async () => {
      mockDepositWithConfirmation.mockRejectedValueOnce(
        new Error('deposit failed'),
      );
      const { getByTestId, findByTestId, queryByTestId } =
        await openSheet('polymarket');

      fireEvent.press(
        getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      );

      expect(
        await findByTestId(routeProbe(Routes.PREDICT.ROOT)),
      ).toBeOnTheScreen();
      await waitFor(() =>
        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1),
      );
      expect(queryByTestId(MoneyTransferSheetTestIds.CONTAINER)).toBeNull();
    });

    it('does not render the Predictions account transfer while Predict trading is off', async () => {
      const { queryByTestId, getByTestId } = await openSheet('polymarket', {
        predictTradingEnabled: false,
      });

      expect(
        getByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      ).toBeNull();
    });
  });

  describe('while Kalshi is active without a funding implementation', () => {
    it('does not render the Predictions account transfer', async () => {
      const { queryByTestId, getByTestId } = await openSheet('kalshi');

      expect(
        queryByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      ).toBeNull();
      expect(
        getByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
      ).toBeOnTheScreen();
    });

    it('removes the transfer when the Active Venue moves to Kalshi while the sheet is open', async () => {
      const view = await openSheet('polymarket');
      expect(
        view.getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      ).toBeOnTheScreen();

      await switchPredictVenue(view, 'kalshi');

      expect(
        view.getByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(
          MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION,
        ),
      ).toBeNull();
    });
  });

  describe('a transfer deferred behind a pending confirmation', () => {
    it('starts the Polymarket deposit once the rejected confirmation clears', async () => {
      const view = await openSheet('polymarket', { pending: true });

      fireEvent.press(
        view.getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      );
      expect(view.rejectRequest).toHaveBeenCalledWith(
        PREDICT_FUNDING_PENDING_TX_ID,
        expect.anything(),
      );
      expect(mockDepositWithConfirmation).not.toHaveBeenCalled();

      await clearPendingTransactions(view);

      expect(
        await view.findByTestId(routeProbe(Routes.PREDICT.ROOT)),
      ).toBeOnTheScreen();
      await waitFor(() =>
        expect(mockDepositWithConfirmation).toHaveBeenCalledTimes(1),
      );
    });

    it('starts nothing when the Active Venue moves to Kalshi before the rejection clears', async () => {
      const view = await openSheet('polymarket', { pending: true });

      fireEvent.press(
        view.getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      );
      expect(view.rejectRequest).toHaveBeenCalledWith(
        PREDICT_FUNDING_PENDING_TX_ID,
        expect.anything(),
      );

      await switchPredictVenue(view, 'kalshi');
      await clearPendingTransactions(view);

      expect(mockDepositWithConfirmation).not.toHaveBeenCalled();
      expect(view.queryByTestId(routeProbe(Routes.PREDICT.ROOT))).toBeNull();
      expect(
        view.getByTestId(MoneyTransferSheetTestIds.CONTAINER),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(
          MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION,
        ),
      ).toBeNull();
    });
  });
});

describe('MoneyTransferSheet withdraw to accounts', () => {
  let toasts: DesignSystemToastCopy[];
  let unsubscribe: () => void;
  let findNetworkClientIdSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    toasts = [];
    unsubscribe = subscribeToDesignSystemToast((toast) => {
      if (toast) toasts.push(toast);
    });
    NavigationService.navigation = {
      navigate: jest.fn(),
      getCurrentRoute: () => ({ name: Routes.MONEY.HOME }),
    } as unknown as typeof NavigationService.navigation;
    findNetworkClientIdSpy = jest
      .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
      .mockReturnValue('network-client-1');
  });

  afterEach(() => {
    unsubscribe();
    findNetworkClientIdSpy.mockRestore();
    NavigationService.resetForTesting();
  });

  const openWithdrawSheet = async (
    options: Parameters<typeof withMoneyWithdrawState>[0] = {},
  ) => {
    const view = renderMoneyTransferSheetView({
      venue: 'polymarket',
      overrides: withMoneyWithdrawState(options),
    });
    fireEvent.press(
      await view.findByTestId(PredictFundingRendererTestIds.OPEN_SHEET),
    );
    await view.findByTestId(MoneyTransferSheetTestIds.CONTAINER);
    fireEvent.press(
      view.getByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
    );
    return view;
  };

  it.each(['evm', 'bitcoin', 'solana'] as const)(
    'opens the withdrawal confirmation with the group EVM recipient when %s is selected',
    async (selection) => {
      const view = await openWithdrawSheet({ selection });

      await view.findByTestId(routeProbe(Routes.MONEY.CONFIRMATIONS_ROOT));
      expect(
        view.getByTestId(routeProbe(Routes.MONEY.CONFIRMATIONS_ROOT)),
      ).toBeOnTheScreen();

      const addTransactionBatch = jest.mocked(
        Engine.context.TransactionController.addTransactionBatch,
      );
      await waitFor(() => expect(addTransactionBatch).toHaveBeenCalledTimes(1));

      const [batch] = addTransactionBatch.mock.calls[0];
      expect(batch.transactions[1]?.params.data?.toLowerCase()).toContain(
        MONEY_TEST_EVM_ACCOUNT_ADDRESS.slice(2),
      );
      expect(toasts).toHaveLength(0);
    },
  );

  it('shows the withdrawal failed toast when a pre-navigation check fails', async () => {
    const view = await openWithdrawSheet({ vaultConfig: null });

    expect(
      view.queryByTestId(routeProbe(Routes.MONEY.CONFIRMATIONS_ROOT)),
    ).toBeNull();

    await waitFor(() => {
      expect(toasts.at(-1)?.title).toBe(
        strings('money.toasts.withdraw_failed_title'),
      );
      expect(toasts.at(-1)?.description).toBe(
        strings('money.toasts.withdraw_failed_body'),
      );
    });
  });
});

describeForPlatforms('MoneyTransferSheet withdraw to bank', () => {
  const openTransferSheet = async (
    options: Parameters<typeof renderMoneyTransferSheetForBankWithdraw>[0],
  ) => {
    const view = renderMoneyTransferSheetForBankWithdraw(options);
    fireEvent.press(view.getByTestId(MoneyTransferHostTestIds.OPEN_SHEET));
    await view.findByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW);
    return view;
  };

  const expectComingSoon = (
    view: Awaited<ReturnType<typeof openTransferSheet>>,
  ) => {
    const row = view.getByTestId(
      MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW,
    );
    expect(
      within(row).getByText(strings('money.transfer_sheet.bank_withdraw')),
    ).toBeOnTheScreen();
    expect(
      within(row).getByText(strings('money.add_money_sheet.coming_soon')),
    ).toBeOnTheScreen();
    expect(row).toBeDisabled();
  };

  it('keeps the row coming soon while the off-ramp flag is off', async () => {
    const view = await openTransferSheet({ offrampUsd: false, hasVba: true });

    expectComingSoon(view);
  });

  it('does nothing when the coming soon row is pressed', async () => {
    const view = await openTransferSheet({ offrampUsd: false, hasVba: true });

    fireEvent.press(
      view.getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
    );
    // Opening runs in a close callback, so let a late one run first.
    await act(
      async () => await new Promise((resolve) => setTimeout(resolve, 0)),
    );

    expect(
      view.getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_LOADING),
    ).not.toBeOnTheScreen();
  });

  it('keeps the row coming soon for a user without a VBA', async () => {
    const view = await openTransferSheet({ offrampUsd: true, hasVba: false });

    expectComingSoon(view);
  });

  it('keeps the row coming soon outside the open market’s regions', async () => {
    const view = await openTransferSheet({
      offrampUsd: true,
      hasVba: true,
      location: 'BR',
    });

    expectComingSoon(view);
  });

  it('opens the saved accounts when the withdraw state cannot load', async () => {
    const view = await openTransferSheet({ offrampUsd: true, hasVba: true });
    const row = view.getByTestId(
      MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW,
    );

    expect(
      within(row).queryByText(strings('money.add_money_sheet.coming_soon')),
    ).not.toBeOnTheScreen();
    fireEvent.press(row);

    await waitFor(() =>
      expect(
        view.getByTestId(MoneyTransferHostTestIds.BANK_WITHDRAW_PARAMS),
      ).toBeOnTheScreen(),
    );
  });

  describe('choosing whose account it goes to', () => {
    const ownAccount = {
      id: 'own-1',
      currency: 'USD',
      status: 'Registered',
      isThirdParty: false,
    } as const;

    const openRecipientChoice = async (
      withdraw: NonNullable<
        Parameters<
          typeof renderMoneyTransferSheetForBankWithdraw
        >[0]['withdraw']
      >,
    ) => {
      const view = await openTransferSheet({
        offrampUsd: true,
        hasVba: true,
        withdraw,
      });
      fireEvent.press(
        view.getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
      );
      await view.findByTestId(BankWithdrawRecipientOptionsTestIds.OWN);
      return view;
    };

    it('replaces the Move funds rows in the same sheet', async () => {
      const view = await openRecipientChoice({ thirdPartyPayout: 'Active' });

      expect(
        view.getByTestId(MoneyTransferSheetTestIds.CONTAINER),
      ).toBeOnTheScreen();
      expect(view.getByText(strings('bank_withdraw.title'))).toBeOnTheScreen();
      expect(
        view.queryByText(strings('money.transfer_sheet.move_title')),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
      ).not.toBeOnTheScreen();
    });

    it('offers both options when third-party payouts are active', async () => {
      const view = await openRecipientChoice({ thirdPartyPayout: 'Active' });

      expect(
        view.getByText(strings('bank_withdraw.recipient.own.title')),
      ).toBeOnTheScreen();
      expect(
        view.getByText(strings('bank_withdraw.recipient.someone_else.title')),
      ).toBeOnTheScreen();
    });

    it.each(['Pending', undefined] as const)(
      'offers the own account only when third-party payouts are %s',
      async (thirdPartyPayout) => {
        const view = await openRecipientChoice({ thirdPartyPayout });

        expect(
          view.queryByTestId(BankWithdrawRecipientOptionsTestIds.SOMEONE_ELSE),
        ).not.toBeOnTheScreen();
      },
    );

    it('returns to the Move funds rows on back', async () => {
      const view = await openRecipientChoice({ thirdPartyPayout: 'Active' });

      fireEvent.press(view.getByLabelText(strings('navigation.back')));

      expect(
        await view.findByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(BankWithdrawRecipientOptionsTestIds.OWN),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(MoneyTransferSheetTestIds.BACK_BUTTON),
      ).not.toBeOnTheScreen();
    });

    it.each([
      [
        'the amount for the one saved own account',
        BankWithdrawRecipientOptionsTestIds.OWN,
        [ownAccount],
        {
          screen: BankWithdrawRoutes.AMOUNT,
          params: { accountId: ownAccount.id },
        },
      ],
      [
        'the add account form when no account of someone else is saved',
        BankWithdrawRecipientOptionsTestIds.SOMEONE_ELSE,
        [ownAccount],
        {
          screen: BankWithdrawRoutes.ADD_US_ACCOUNT,
          params: { recipient: 'someone_else' },
        },
      ],
    ])('closes the sheet and opens %s', async (_, option, accounts, params) => {
      const view = await openRecipientChoice({
        thirdPartyPayout: 'Active',
        accounts,
      });

      fireEvent.press(view.getByTestId(option));

      const probe = await view.findByTestId(
        MoneyTransferHostTestIds.BANK_WITHDRAW_PARAMS,
      );
      expect(JSON.parse(probe.props.children)).toStrictEqual(params);
      expect(
        view.queryByTestId(MoneyTransferSheetTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });
  });

  describe('while the withdraw state loads', () => {
    let finishLoad: () => Promise<void>;

    beforeEach(() => {
      jest
        .mocked(Engine.context.RampsController.loadWithdrawalState)
        .mockImplementationOnce(
          async () =>
            await new Promise((resolve) => {
              finishLoad = async () =>
                await act(async () => resolve({ skipped: false, failed: [] }));
            }),
        );
    });

    it('keeps the sheet open with a loading row, then opens the withdrawal', async () => {
      const view = await openTransferSheet({ offrampUsd: true, hasVba: true });

      fireEvent.press(
        view.getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
      );

      await view.findByTestId(
        MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_LOADING,
      );
      expect(
        view.queryByTestId(MoneyTransferHostTestIds.BANK_WITHDRAW_PARAMS),
      ).not.toBeOnTheScreen();

      await finishLoad();

      await waitFor(() =>
        expect(
          view.getByTestId(MoneyTransferHostTestIds.BANK_WITHDRAW_PARAMS),
        ).toBeOnTheScreen(),
      );
    });

    it('stays put when the sheet is closed before the load ends', async () => {
      const view = await openTransferSheet({ offrampUsd: true, hasVba: true });
      fireEvent.press(
        view.getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
      );
      await view.findByTestId(
        MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_LOADING,
      );

      fireEvent.press(view.getByTestId(MoneyTransferSheetTestIds.CLOSE_BUTTON));
      await waitFor(() =>
        expect(
          view.queryByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
        ).not.toBeOnTheScreen(),
      );
      await finishLoad();
      // Opening runs in a close callback, so let a late one run first.
      await act(
        async () => await new Promise((resolve) => setTimeout(resolve, 0)),
      );

      expect(
        view.queryByTestId(MoneyTransferHostTestIds.BANK_WITHDRAW_PARAMS),
      ).not.toBeOnTheScreen();
    });

    it('tells screen readers that the row is loading', async () => {
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      const loading = strings(
        'virtual_bank_account.loading_accessibility_label',
      );
      const view = await openTransferSheet({ offrampUsd: true, hasVba: true });
      const row = view.getByTestId(
        MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW,
      );
      expect(row).not.toBeBusy();

      fireEvent.press(row);

      await waitFor(() => expect(row).toBeBusy());
      expect(within(row).getByLabelText(loading)).toBeOnTheScreen();
      expect(announce).toHaveBeenCalledWith(loading);
      await finishLoad();
    });
  });
});
