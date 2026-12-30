import '../../../../../../tests/component-view/mocks';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import type { WithdrawalAccount } from '@metamask/ramps-controller';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import {
  BankWithdrawStepsTestIds,
  fillUsBankAndAddress,
  renderBankWithdrawAccounts,
  renderBankWithdrawAmount,
} from '../../../../../../tests/component-view/renderers/bankWithdraw';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { KeypadTestIds } from '../../../../Base/Keypad/Keypad.testIds';
import { MoneyAccountBalanceServiceQueryKeys } from '../../../Money/queryKeys';
import {
  BankWithdrawAccountSheetTestIds as SheetTestIds,
  BankWithdrawAmountTestIds as TestIds,
} from './BankWithdrawAmount.testIds';
import { BankWithdrawAccountsTestIds } from './BankWithdrawAccounts.testIds';
import { BankWithdrawAddUsAccountTestIds } from './BankWithdrawAddUsAccount.testIds';
import { BankWithdrawRoutes } from './routes';

const text = (key: string, params?: Record<string, string>) =>
  strings(`bank_withdraw.amount.${key}`, params);

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const engineContext = Engine.context as unknown as {
  NeoBankService?: {
    getWithdrawalQuotePreview: jest.Mock;
    getDepositInstructions: jest.Mock;
  };
  RampsController: { addUsBankWithdrawalAccount?: jest.Mock };
};
const mockGetQuote = jest.fn();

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

const givenRate = (rate: string) =>
  mockGetQuote.mockImplementation(async ({ amountIn }) => {
    if (Number(amountIn) < 1.1) {
      throw new Error('failed with status 400 - {"code":"AMOUNT_TOO_LOW"}');
    }
    return {
      amount_in: { amount: amountIn },
      amount_out: { amount: '1' },
      rate,
      customer_fees: { total: { amount: '0' } },
    };
  });

const fillAndSubmitAccount = async (
  view: ReturnType<typeof renderBankWithdrawAmount>,
) => {
  fireEvent.changeText(
    await view.findByTestId(
      BankWithdrawAddUsAccountTestIds.field('holderName'),
    ),
    'Alex Chen',
  );
  await fillUsBankAndAddress(view);
  fireEvent.press(
    view.getByTestId(BankWithdrawAddUsAccountTestIds.CONTINUE_BUTTON),
  );
};

const openAmount = async (
  accountId: string,
  accounts: WithdrawalAccount[] = [checking, savings, mom],
) => {
  const view = renderBankWithdrawAmount({ accountId, withdraw: { accounts } });
  fireEvent.press(view.getByTestId(BankWithdrawStepsTestIds.OPEN));
  await view.findByText(text('title'));
  return view;
};

type View = Awaited<ReturnType<typeof openAmount>>;

const KEYS: Record<string, string> = {
  '.': KeypadTestIds.KEY_DOT,
  '<': KeypadTestIds.DELETE_BUTTON,
};

const type = (view: View, keys: string) => {
  for (const key of keys) {
    fireEvent.press(
      view.getByTestId(
        KEYS[key] ?? KeypadTestIds[`KEY_${key}` as keyof typeof KeypadTestIds],
      ),
    );
  }
};

const expectAmount = (view: View, amount: string) =>
  expect(view.getByTestId(TestIds.AMOUNT)).toHaveProp(
    'accessibilityLabel',
    amount,
  );

const expectCanContinue = async (view: View) =>
  await waitFor(() =>
    expect(view.getByTestId(TestIds.CONTINUE_BUTTON)).toBeEnabled(),
  );

const expectStep = async (view: View, name: string, params: object) =>
  await waitFor(() =>
    expect(
      // The host is covered by the withdraw stack.
      view.getByTestId(BankWithdrawStepsTestIds.CURRENT_STEP, {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent(JSON.stringify([name, params])),
  );

describeForPlatforms('BankWithdrawAmount', () => {
  let engineCall: jest.SpyInstance;
  let baseEngineCall: ((...args: unknown[]) => unknown) | undefined;
  let getBalance: jest.Mock;

  beforeEach(() => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    mockGetQuote.mockReset();
    givenRate('1');
    engineContext.NeoBankService = {
      getWithdrawalQuotePreview: mockGetQuote,
      getDepositInstructions: jest.fn().mockResolvedValue({}),
    };
    getBalance = jest.fn().mockResolvedValue({
      totalBalance: '2500000000',
      vmusdValueInMusd: '2480529000',
      musdBalance: '19471000',
      source: 'api',
      usedFallback: false,
    });
    engineCall = jest.spyOn(Engine.controllerMessenger, 'call');
    baseEngineCall = engineCall.getMockImplementation();
    engineCall.mockImplementation((action: string, ...args: unknown[]) =>
      action === MoneyAccountBalanceServiceQueryKeys.FETCH_BALANCE_WITH_FALLBACK
        ? getBalance()
        : baseEngineCall?.(action, ...args),
    );
  });

  afterEach(() => {
    if (baseEngineCall) {
      engineCall.mockImplementation(baseEngineCall);
    }
    delete engineContext.NeoBankService;
    delete engineContext.RampsController.addUsBankWithdrawalAccount;
    netInfoMock.__resetMockNetInfo();
  });

  it('starts empty, with the account and what can be withdrawn', async () => {
    const view = await openAmount('checking');

    expect(
      await view.findByText(text('available', { amount: '2,480.52' })),
    ).toBeOnTheScreen();
    expect(view.getByText('Chase •••• 4821')).toBeOnTheScreen();
    expect(view.getByText('≈ 0.00 mUSD')).toBeOnTheScreen();
    expectAmount(view, '$0');
    expect(view.getByTestId(TestIds.CONTINUE_BUTTON)).toBeDisabled();
  });

  it('carries the amount to the review in mUSD', async () => {
    givenRate('1.25');
    const view = await openAmount('checking');
    await view.findByText(text('available', { amount: '2,480.52' }));

    type(view, '1000.50');
    expectAmount(view, '$1,000.50');
    expect(await view.findByText('≈ 800.40 mUSD')).toBeOnTheScreen();
    await expectCanContinue(view);
    fireEvent.press(view.getByTestId(TestIds.CONTINUE_BUTTON));

    await expectStep(view, BankWithdrawRoutes.REVIEW, {
      accountId: 'checking',
      musdAmount: '800.4',
    });
    expect(mockGetQuote).toHaveBeenLastCalledWith({
      destinationCurrency: 'USD',
      isThirdParty: false,
      amountIn: '800.4',
    });
  });

  it('switches to entering mUSD', async () => {
    givenRate('1.25');
    const view = await openAmount('checking');
    type(view, '100');
    await view.findByText('≈ 80.00 mUSD');

    expect(view.getByTestId(TestIds.SWITCH_CURRENCY)).toHaveProp(
      'accessibilityLabel',
      '≈ 80.00 mUSD',
    );
    fireEvent.press(view.getByTestId(TestIds.SWITCH_CURRENCY));

    expectAmount(view, '80 mUSD');
    expect(view.getByText('≈ $100.00')).toBeOnTheScreen();
    type(view, '<4');
    expectAmount(view, '84 mUSD');
    expect(view.getByText('≈ $105.00')).toBeOnTheScreen();
  });

  it('refuses more than the balance, without asking for a quote', async () => {
    const view = await openAmount('checking');
    await view.findByText(text('available', { amount: '2,480.52' }));

    type(view, '3000');

    expect(await view.findByText(text('over_balance'))).toBeOnTheScreen();
    expect(view.queryByText('≈ 3,000.00 mUSD')).not.toBeOnTheScreen();
    expect(view.getByTestId(TestIds.CONTINUE_BUTTON)).toBeDisabled();
    expect(mockGetQuote).not.toHaveBeenCalledWith(
      expect.objectContaining({ amountIn: '3000' }),
    );
  });

  it('does not ask for a quote before the balance is known', async () => {
    getBalance.mockReturnValue(new Promise(() => undefined));
    const view = await openAmount('checking');
    type(view, '3000');
    await view.findByText('≈ 3,000.00 mUSD');

    await expect(
      waitFor(
        () =>
          expect(mockGetQuote).toHaveBeenCalledWith(
            expect.objectContaining({ amountIn: '3000' }),
          ),
        // Past the 300ms debounce of the amount check.
        { timeout: 1000 },
      ),
    ).rejects.toThrow();
  });

  it('refuses an amount typed before a smaller balance loads', async () => {
    let answer: (value: unknown) => void = () => undefined;
    getBalance.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const view = await openAmount('checking');
    type(view, '3000');
    await view.findByText('≈ 3,000.00 mUSD');

    await act(async () =>
      answer({
        totalBalance: '150000000',
        vmusdValueInMusd: '150000000',
        musdBalance: '0',
        source: 'api',
        usedFallback: false,
      }),
    );

    expect(await view.findByText(text('over_balance'))).toBeOnTheScreen();
  });

  it('announces why an amount is refused', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const view = await openAmount('checking');
    await view.findByText(text('available', { amount: '2,480.52' }));
    announce.mockClear();

    type(view, '3000');
    await view.findByText(text('over_balance'));

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(text('over_balance'));
  });

  it('refuses an amount under the minimum until it is raised', async () => {
    const view = await openAmount('checking');
    await view.findByText(text('available', { amount: '2,480.52' }));

    type(view, '1');
    expect(await view.findByText(text('too_low'))).toBeOnTheScreen();
    expect(view.getByTestId(TestIds.CONTINUE_BUTTON)).toBeDisabled();

    type(view, '0');
    await expectCanContinue(view);
    expect(view.queryByText(text('too_low'))).not.toBeOnTheScreen();
  });

  it('loads again when the rate fails', async () => {
    mockGetQuote.mockRejectedValueOnce(new Error('failed with status 503'));
    const view = await openAmount('checking');
    expect(await view.findByText(text('load_failed'))).toBeOnTheScreen();

    fireEvent.press(view.getByTestId(TestIds.RETRY_BUTTON));

    await waitFor(() =>
      expect(view.queryByText(text('load_failed'))).not.toBeOnTheScreen(),
    );
    type(view, '20');
    await expectCanContinue(view);
  });

  it('loads again when the balance fails', async () => {
    getBalance.mockRejectedValue(new Error('no balance'));
    const view = await openAmount('checking');
    expect(await view.findByText(text('load_failed'))).toBeOnTheScreen();
    type(view, '20');
    expect(view.queryByTestId(TestIds.CONTINUE_BUTTON)).not.toBeOnTheScreen();
  });

  it('switches to another saved account and keeps the amount', async () => {
    const view = await openAmount('checking');
    type(view, '20');

    fireEvent.press(view.getByTestId(TestIds.ACCOUNT_ROW));
    expect(await view.findByText(text('withdraw_to'))).toBeOnTheScreen();
    expect(view.getByTestId(SheetTestIds.row('checking'))).toBeSelected();
    expect(view.queryByText('Mom')).not.toBeOnTheScreen();
    fireEvent.press(view.getByTestId(SheetTestIds.row('savings')));

    await expectStep(view, BankWithdrawRoutes.AMOUNT, { accountId: 'savings' });
    expect(
      await view.findByText('Golden 1 Credit Union •••• 6612'),
    ).toBeOnTheScreen();
    expectAmount(view, '$20');
  });

  it('offers only accounts for others, and a form for another one', async () => {
    const view = await openAmount('mom');

    fireEvent.press(view.getByTestId(TestIds.ACCOUNT_ROW));
    expect(await view.findByText('Mom')).toBeOnTheScreen();
    expect(view.queryByText('Everyday checking')).not.toBeOnTheScreen();
    fireEvent.press(view.getByTestId(SheetTestIds.ADD_ROW));

    await expectStep(view, BankWithdrawRoutes.ADD_US_ACCOUNT, {
      recipient: 'someone_else',
    });
    fireEvent.press(
      await view.findByTestId(BankWithdrawAddUsAccountTestIds.BACK_BUTTON),
    );
    await expectStep(view, BankWithdrawRoutes.AMOUNT, { accountId: 'mom' });
  });

  it.each([
    ['ready', true, 'new-account'],
    ['still processing', false, 'mom'],
  ])(
    'comes back to the typed amount after adding an account that is %s',
    async (_, ready, accountId) => {
      engineContext.RampsController.addUsBankWithdrawalAccount = jest
        .fn()
        .mockResolvedValue({ ready, account: { id: 'new-account' } });
      const view = await openAmount('mom');
      type(view, '20');
      fireEvent.press(view.getByTestId(TestIds.ACCOUNT_ROW));
      fireEvent.press(await view.findByTestId(SheetTestIds.ADD_ROW));
      await fillAndSubmitAccount(view);
      if (!ready) {
        fireEvent.press(
          await view.findByTestId(BankWithdrawAccountsTestIds.row('mom')),
        );
      }

      await expectStep(view, BankWithdrawRoutes.AMOUNT, { accountId });
      expectAmount(view, '$20');
      // The amount was the first step, so one press back leaves.
      fireEvent.press(view.getByTestId(TestIds.BACK_BUTTON));
      await waitFor(() =>
        expect(
          view.getByTestId(BankWithdrawStepsTestIds.CURRENT_STEP),
        ).toHaveTextContent('closed'),
      );
    },
  );

  it('keeps the amount typed after the list when the added account is still processing', async () => {
    engineContext.RampsController.addUsBankWithdrawalAccount = jest
      .fn()
      .mockResolvedValue({ ready: false, account: { id: 'new-account' } });
    const view = renderBankWithdrawAccounts({
      recipient: 'someone_else',
      withdraw: { accounts: [mom] },
    });
    fireEvent.press(view.getByTestId(BankWithdrawStepsTestIds.OPEN));
    const momRow = BankWithdrawAccountsTestIds.row('mom');
    fireEvent.press(await view.findByTestId(momRow));
    await view.findByText(text('title'));
    type(view, '20');
    fireEvent.press(view.getByTestId(TestIds.ACCOUNT_ROW));
    fireEvent.press(await view.findByTestId(SheetTestIds.ADD_ROW));
    await fillAndSubmitAccount(view);
    await expectStep(view, BankWithdrawRoutes.ACCOUNTS, {
      recipient: 'someone_else',
    });

    fireEvent.press(await view.findByTestId(momRow));

    await expectStep(view, BankWithdrawRoutes.AMOUNT, { accountId: 'mom' });
    expectAmount(view, '$20');
  });

  it('shows the accounts list once after adding two accounts that are still processing', async () => {
    engineContext.RampsController.addUsBankWithdrawalAccount = jest
      .fn()
      .mockResolvedValue({ ready: false, account: { id: 'new-account' } });
    const view = await openAmount('mom');
    type(view, '20');
    fireEvent.press(view.getByTestId(TestIds.ACCOUNT_ROW));
    fireEvent.press(await view.findByTestId(SheetTestIds.ADD_ROW));
    await fillAndSubmitAccount(view);
    fireEvent.press(
      await view.findByTestId(BankWithdrawAccountsTestIds.ADD_ROW),
    );
    await fillAndSubmitAccount(view);
    await expectStep(view, BankWithdrawRoutes.ACCOUNTS, {
      recipient: 'someone_else',
    });

    fireEvent.press(
      await view.findByTestId(BankWithdrawAccountsTestIds.BACK_BUTTON),
    );

    await expectStep(view, BankWithdrawRoutes.AMOUNT, { accountId: 'mom' });
    expectAmount(view, '$20');
  });

  it('does not continue with an account that is not ready', async () => {
    const view = await openAmount('checking', [
      { ...checking, status: 'RegistrationFailed' },
    ]);
    await view.findByText(text('available', { amount: '2,480.52' }));

    type(view, '20');
    await waitFor(() =>
      expect(mockGetQuote).toHaveBeenCalledWith(
        expect.objectContaining({ amountIn: '20' }),
      ),
    );

    expect(view.getByTestId(TestIds.CONTINUE_BUTTON)).toBeDisabled();
  });
});
