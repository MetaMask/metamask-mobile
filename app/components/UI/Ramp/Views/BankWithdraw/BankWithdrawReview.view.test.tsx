import '../../../../../../tests/component-view/mocks';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import type { WithdrawalAccount } from '@metamask/ramps-controller';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import {
  BankWithdrawStepsTestIds,
  renderBankWithdrawAmount,
  renderBankWithdrawReview,
} from '../../../../../../tests/component-view/renderers/bankWithdraw';
import { createManagedQueryClient } from '../../../../../../tests/component-view/render';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { KeypadTestIds } from '../../../../Base/Keypad/Keypad.testIds';
import { MoneyAccountBalanceServiceQueryKeys } from '../../../Money/queryKeys';
import {
  BankWithdrawAccountSheetTestIds as SheetTestIds,
  BankWithdrawAmountTestIds,
} from './BankWithdrawAmount.testIds';
import { BankWithdrawReviewTestIds as TestIds } from './BankWithdrawReview.testIds';
import { BankWithdrawRoutes } from './routes';

const text = (key: string, params?: Record<string, string>) =>
  strings(`bank_withdraw.${key}`, params);

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const engineContext = Engine.context as unknown as {
  NeoBankService?: {
    getWithdrawalQuotePreview: jest.Mock;
    getDepositInstructions: jest.Mock;
  };
};
const getQuote = jest.fn();

const checking: WithdrawalAccount = {
  id: 'checking',
  currency: 'USD',
  status: 'Registered',
  label: 'Everyday checking',
  bankName: 'Chase',
  isThirdParty: false,
  accountNumberLast4: '4821',
};
const savings: WithdrawalAccount = {
  ...checking,
  id: 'savings',
  label: 'Savings',
  bankName: 'Golden 1 Credit Union',
  accountNumberLast4: '6612',
};
const mom: WithdrawalAccount = {
  ...checking,
  id: 'mom',
  label: 'Mom',
  bankName: 'Wells Fargo',
  isThirdParty: true,
  accountNumberLast4: '3307',
};
const pix: WithdrawalAccount = {
  id: 'pix',
  currency: 'BRL',
  status: 'Registered',
  isThirdParty: false,
};
const accounts = [checking, savings, mom, pix];

const quote = (rate: string, fee: string, received: string) => ({
  amount_in: { amount: '100' },
  amount_out: { amount: received },
  rate,
  customer_fees: { total: { amount: fee } },
});

let disposeClient: (() => void) | undefined;

const openReview = async (accountId: string, saved = accounts) => {
  const { client, dispose } = createManagedQueryClient();
  disposeClient = dispose;
  const view = renderBankWithdrawReview({
    accountId,
    musdAmount: '100',
    withdraw: { accounts: saved },
    queryClient: client,
  });
  fireEvent.press(view.getByTestId(BankWithdrawStepsTestIds.OPEN));
  await view.findByTestId(TestIds.AMOUNT);
  return {
    view,
    /** What the 30 second refresh does. */
    refresh: async () =>
      await act(async () => {
        await client.refetchQueries({ queryKey: ['bank-withdraw', 'quote'] });
      }),
  };
};

type View = Awaited<ReturnType<typeof openReview>>['view'];

const expectRow = (view: View, testID: string, value: string) =>
  expect(within(view.getByTestId(testID)).getByText(value)).toBeOnTheScreen();

const expectStep = async (view: View, name: string, params: object) =>
  await waitFor(() =>
    expect(
      // The host is covered by the withdraw stack.
      view.getByTestId(BankWithdrawStepsTestIds.CURRENT_STEP, {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent(JSON.stringify([name, params])),
  );

describeForPlatforms('BankWithdrawReview', () => {
  beforeEach(() => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    getQuote.mockReset().mockResolvedValue(quote('1', '1.20007325', '98.8'));
    engineContext.NeoBankService = {
      getWithdrawalQuotePreview: getQuote,
      getDepositInstructions: jest.fn().mockResolvedValue({}),
    };
  });

  afterEach(() => {
    disposeClient?.();
    disposeClient = undefined;
    delete engineContext.NeoBankService;
    netInfoMock.__resetMockNetInfo();
  });

  it('shows what is sent, what it costs and what arrives', async () => {
    const { view } = await openReview('checking');

    expect(await view.findByText('≈ 100.00 mUSD')).toBeOnTheScreen();
    expect(view.getByTestId(TestIds.AMOUNT)).toHaveProp(
      'accessibilityLabel',
      `${text('review.edit_amount')}, $100`,
    );
    expect(view.getByText('Chase •••• 4821')).toBeOnTheScreen();
    expectRow(view, TestIds.ARRIVAL, text('review.arrival_time.USD'));
    expectRow(view, TestIds.RATE, '1 mUSD = $1.00');
    expectRow(view, TestIds.PROCESSING_FEE, '$1.20');
    expectRow(
      view,
      TestIds.NETWORK_FEE,
      strings('transactions.paid_by_metamask'),
    );
    expectRow(view, TestIds.RECEIVE, '$98.80');
    expect(getQuote).toHaveBeenCalledWith({
      destinationCurrency: 'USD',
      isThirdParty: false,
      amountIn: '100',
    });

    fireEvent.press(view.getByTestId(TestIds.SUBMIT_BUTTON));
    await expectStep(view, BankWithdrawRoutes.SUBMITTED, {
      accountId: 'checking',
      musdAmount: '100',
    });
  });

  it('converts the fee and the amount to the payout currency', async () => {
    getQuote.mockResolvedValue(quote('5.6911', '0.20007325', '567.97'));
    const { view } = await openReview('pix');

    await view.findByText('≈ 100.00 mUSD');
    expect(view.getByTestId(TestIds.AMOUNT)).toHaveProp(
      'accessibilityLabel',
      `${text('review.edit_amount')}, R$569.11`,
    );
    expectRow(view, TestIds.ARRIVAL, text('review.arrival_time.BRL'));
    expectRow(view, TestIds.RATE, '1 mUSD = R$5.6911');
    expectRow(view, TestIds.PROCESSING_FEE, 'R$1.14');
    expectRow(view, TestIds.RECEIVE, 'R$567.97');
  });

  it('cannot submit before there is an estimate', async () => {
    let answer: (value: unknown) => void = () => undefined;
    getQuote.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { view } = await openReview('checking');

    expect(view.getByTestId(TestIds.LOADING)).toBeOnTheScreen();
    expect(view.getByTestId(TestIds.AMOUNT)).toHaveProp(
      'accessibilityLabel',
      `${text('review.edit_amount')}, 100.00 mUSD`,
    );
    expect(view.getByTestId(TestIds.SUBMIT_BUTTON)).toBeDisabled();

    await act(async () => answer(quote('1', '1.2', '98.8')));
    expect(await view.findByTestId(TestIds.RECEIVE)).toBeOnTheScreen();
    expect(view.queryByTestId(TestIds.LOADING)).not.toBeOnTheScreen();
    expect(view.getByTestId(TestIds.SUBMIT_BUTTON)).toBeEnabled();
  });

  it('shows the numbers of a refresh', async () => {
    const { view, refresh } = await openReview('checking');
    await view.findByText('$98.80');
    getQuote.mockResolvedValue(quote('1', '2.5', '97.5'));

    await refresh();

    expect(await view.findByText('$97.50')).toBeOnTheScreen();
    expectRow(view, TestIds.PROCESSING_FEE, '$2.50');
  });

  it('keeps the last estimate and says it is out of date when a refresh fails', async () => {
    const { view, refresh } = await openReview('checking');
    await view.findByText('$98.80');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    getQuote.mockRejectedValueOnce(new Error('failed with status 503'));

    await refresh();

    expect(await view.findByText(text('review.stale'))).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith(text('review.stale'));
    expectRow(view, TestIds.RECEIVE, '$98.80');

    await refresh();
    await waitFor(() =>
      expect(view.queryByText(text('review.stale'))).not.toBeOnTheScreen(),
    );
  });

  it('loads again when there is no estimate to show', async () => {
    getQuote.mockRejectedValueOnce(new Error('failed with status 503'));
    const { view } = await openReview('checking');
    expect(await view.findByText(text('amount.load_failed'))).toBeOnTheScreen();
    expect(view.queryByTestId(TestIds.SUBMIT_BUTTON)).not.toBeOnTheScreen();

    fireEvent.press(view.getByTestId(TestIds.RETRY_BUTTON));

    expect(await view.findByText('$98.80')).toBeOnTheScreen();
    expect(view.getByTestId(TestIds.SUBMIT_BUTTON)).toBeEnabled();
  });

  it('does not submit an amount MoonPay stopped accepting', async () => {
    getQuote.mockRejectedValue(
      new Error('failed with status 400 - {"code":"AMOUNT_TOO_LOW"}'),
    );
    const { view } = await openReview('checking');

    expect(await view.findByText(text('amount.too_low'))).toBeOnTheScreen();
    expect(view.getByTestId(TestIds.SUBMIT_BUTTON)).toBeDisabled();
  });

  it('does not submit to an account that is not ready', async () => {
    const { view } = await openReview('checking', [
      { ...checking, status: 'RegistrationFailed' },
    ]);

    await view.findByText('$98.80');

    expect(view.getByTestId(TestIds.SUBMIT_BUTTON)).toBeDisabled();
  });

  it('explains the processing fee', async () => {
    const { view } = await openReview('checking');
    await view.findByText('$98.80');

    fireEvent.press(
      view.getByRole('button', { name: text('review.processing_fee_title') }),
    );

    expect(
      await view.findByText(text('review.processing_fee_info')),
    ).toBeOnTheScreen();
  });

  describe('opened from the amount step', () => {
    let engineCall: jest.SpyInstance;
    let baseEngineCall: ((...args: unknown[]) => unknown) | undefined;

    beforeEach(() => {
      engineCall = jest.spyOn(Engine.controllerMessenger, 'call');
      baseEngineCall = engineCall.getMockImplementation();
      engineCall.mockImplementation((action: string, ...args: unknown[]) =>
        action ===
        MoneyAccountBalanceServiceQueryKeys.FETCH_BALANCE_WITH_FALLBACK
          ? Promise.resolve({
              totalBalance: '2500000000',
              vmusdValueInMusd: '2500000000',
              musdBalance: '0',
              source: 'api',
              usedFallback: false,
            })
          : baseEngineCall?.(action, ...args),
      );
    });

    afterEach(() => {
      if (baseEngineCall) {
        engineCall.mockImplementation(baseEngineCall);
      }
    });

    const continueWith20 = async () => {
      const view = renderBankWithdrawAmount({
        accountId: 'checking',
        withdraw: { accounts },
      });
      fireEvent.press(view.getByTestId(BankWithdrawStepsTestIds.OPEN));
      await view.findByText(text('amount.available', { amount: '2,500.00' }));
      fireEvent.press(view.getByTestId(KeypadTestIds.KEY_2));
      fireEvent.press(view.getByTestId(KeypadTestIds.KEY_0));
      await waitFor(() =>
        expect(
          view.getByTestId(BankWithdrawAmountTestIds.CONTINUE_BUTTON),
        ).toBeEnabled(),
      );
      fireEvent.press(
        view.getByTestId(BankWithdrawAmountTestIds.CONTINUE_BUTTON),
      );
      await view.findByTestId(TestIds.AMOUNT);
      return view;
    };

    it('shows the estimate at once, without asking again', async () => {
      const view = await continueWith20();

      expect(view.getByTestId(TestIds.RECEIVE)).toBeOnTheScreen();
      expect(
        getQuote.mock.calls.filter(([{ amountIn }]) => amountIn === '20'),
      ).toHaveLength(1);
    });

    it('goes back to the typed amount from the amount', async () => {
      const view = await continueWith20();

      fireEvent.press(
        view.getByRole('button', {
          name: `${text('review.edit_amount')}, $20`,
        }),
      );

      await expectStep(view, BankWithdrawRoutes.AMOUNT, {
        accountId: 'checking',
      });
      expect(view.getByTestId(BankWithdrawAmountTestIds.AMOUNT)).toHaveProp(
        'accessibilityLabel',
        '$20',
      );
    });

    it('keeps an account picked here when going back', async () => {
      const view = await continueWith20();

      fireEvent.press(view.getByTestId(TestIds.ACCOUNT_ROW));
      fireEvent.press(await view.findByTestId(SheetTestIds.row('savings')));
      await expectStep(view, BankWithdrawRoutes.REVIEW, {
        accountId: 'savings',
        musdAmount: '20',
      });
      fireEvent.press(view.getByTestId(TestIds.BACK_BUTTON));

      await expectStep(view, BankWithdrawRoutes.AMOUNT, {
        accountId: 'savings',
      });
    });
  });
});
