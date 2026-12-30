import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import { WithdrawalAccountError } from '@metamask/ramps-controller';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import {
  BankWithdrawStepsTestIds,
  renderBankWithdrawAccounts,
  renderBankWithdrawAddUsAccount,
} from '../../../../../../tests/component-view/renderers/bankWithdraw';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { clearCachedDepositInstructions } from '../VirtualBankAccount/vbaDepositInstructionsCache';
import { BankWithdrawAccountsTestIds } from './BankWithdrawAccounts.testIds';
import { BankWithdrawAddUsAccountTestIds as TestIds } from './BankWithdrawAddUsAccount.testIds';
import { BankWithdrawRoutes, type BankWithdrawRecipient } from './routes';

const text = (key: string) => strings(`bank_withdraw.add_us_account.${key}`);

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const engineContext = Engine.context as unknown as {
  NeoBankService?: { getDepositInstructions: jest.Mock };
  RampsController: { addUsBankWithdrawalAccount?: jest.Mock };
};
const mockAddAccount = jest.fn();
const mockGetDepositInstructions = jest.fn();

const openForm = async (recipient: BankWithdrawRecipient) => {
  const view = renderBankWithdrawAddUsAccount(recipient);
  fireEvent.press(view.getByTestId(BankWithdrawStepsTestIds.OPEN));
  await view.findByText(text(`title.${recipient}`));
  return view;
};

type Form = Awaited<ReturnType<typeof openForm>>;

const type = (view: Form, label: string, value: string) => {
  const input = view.getByLabelText(text(`labels.${label}`));
  fireEvent.changeText(input, value);
  fireEvent(input, 'blur');
};

const fillBankAndAddress = async (view: Form) => {
  type(view, 'street', '2 Main St');
  type(view, 'city', 'Oakland');
  type(view, 'postalCode', '94607');
  type(view, 'routingNumber', '026009593');
  type(view, 'accountNumber', '4430087390');
  type(view, 'bankName', 'Bank of America');
  fireEvent.press(view.getByTestId(TestIds.field('state')));
  fireEvent.changeText(
    await view.findByPlaceholderText(
      strings('deposit.option_selector_modal.search'),
    ),
    'New York',
  );
  fireEvent.press(await view.findByText('New York'));
  await view.findByLabelText(`${text('labels.state')}, New York`);
};

const expectStep = async (view: Form, name: string, params: object) =>
  await waitFor(() =>
    expect(
      // The host is covered by the withdraw stack.
      view.getByTestId(BankWithdrawStepsTestIds.CURRENT_STEP, {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent(JSON.stringify([name, params])),
  );

const submitOwnAccount = async () => {
  const view = await openForm('own');
  await view.findByDisplayValue('Jane Doe');
  await fillBankAndAddress(view);
  fireEvent.press(view.getByTestId(TestIds.CONTINUE_BUTTON));
  return view;
};

describeForPlatforms('BankWithdrawAddUsAccount', () => {
  beforeEach(() => {
    clearCachedDepositInstructions();
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    mockAddAccount.mockReset();
    mockGetDepositInstructions
      .mockReset()
      .mockResolvedValue({ type: 'UsBank', accountHolder: 'Jane Doe' });
    engineContext.NeoBankService = {
      getDepositInstructions: mockGetDepositInstructions,
    };
    engineContext.RampsController.addUsBankWithdrawalAccount = mockAddAccount;
  });

  afterEach(() => {
    clearCachedDepositInstructions();
    netInfoMock.__resetMockNetInfo();
    delete engineContext.NeoBankService;
    delete engineContext.RampsController.addUsBankWithdrawalAccount;
  });

  it('suggests the name on the deposit account after the user changes it', async () => {
    const view = await openForm('own');
    await view.findByDisplayValue('Jane Doe');

    type(view, 'holderName', 'Janet Doe');
    expect(view.getByText(text('name_mismatch'))).toBeOnTheScreen();
    fireEvent.press(view.getByTestId(TestIds.SUGGESTED_NAME));

    expect(view.getByDisplayValue('Jane Doe')).toBeOnTheScreen();
    expect(view.queryByText(text('name_mismatch'))).not.toBeOnTheScreen();
  });

  it('keeps a name typed before the suggestion loads', async () => {
    let resolveInstructions: (value: unknown) => void = () => undefined;
    mockGetDepositInstructions.mockReturnValue(
      new Promise((resolve) => {
        resolveInstructions = resolve;
      }),
    );
    const view = await openForm('own');

    type(view, 'holderName', 'Janet Doe');
    resolveInstructions({ type: 'UsBank', accountHolder: 'Jane Doe' });

    expect(await view.findByTestId(TestIds.SUGGESTED_NAME)).toBeOnTheScreen();
    expect(view.getByDisplayValue('Janet Doe')).toBeOnTheScreen();
  });

  it('warns about someone else’s account and leaves their name empty', async () => {
    const view = await openForm('someone_else');

    expect(view.getByText(text('trust_warning'))).toBeOnTheScreen();
    expect(
      view.getByLabelText(text('labels.recipientName')),
    ).toHaveDisplayValue('');
    expect(mockGetDepositInstructions).not.toHaveBeenCalled();
  });

  it('shows what is wrong with a field once the user leaves it', async () => {
    const view = await openForm('own');

    type(view, 'routingNumber', '12345');

    expect(view.getByText(text('errors.routingNumber'))).toBeOnTheScreen();
    expect(
      view.queryByText(text('errors.accountNumber')),
    ).not.toBeOnTheScreen();
    expect(view.getByTestId(TestIds.CONTINUE_BUTTON)).toBeDisabled();
  });

  it('saves the account and opens the amount for it', async () => {
    mockAddAccount.mockResolvedValue({
      ready: true,
      account: { id: 'account-1' },
    });

    const view = await submitOwnAccount();

    await expectStep(view, BankWithdrawRoutes.AMOUNT, {
      accountId: 'account-1',
    });
    expect(mockAddAccount).toHaveBeenCalledWith({
      holder: { type: 'Individual', givenName: 'Jane', familyName: 'Doe' },
      bankName: 'Bank of America',
      routingNumber: '026009593',
      accountNumber: '4430087390',
      address: {
        street: '2 Main St',
        city: 'Oakland',
        state: 'NY',
        postalCode: '94607',
      },
      isThirdParty: false,
    });
  });

  it('opens the saved accounts when MoonPay is still processing the account', async () => {
    mockAddAccount.mockResolvedValue({
      ready: false,
      account: { id: 'account-1' },
    });

    const view = await submitOwnAccount();

    await expectStep(view, BankWithdrawRoutes.ACCOUNTS, { recipient: 'own' });
  });

  it('returns to the list it was opened from while the account is processing', async () => {
    mockAddAccount.mockResolvedValue({
      ready: false,
      account: { id: 'account-1' },
    });
    const view = renderBankWithdrawAccounts({ recipient: 'own', withdraw: {} });
    fireEvent.press(view.getByTestId(BankWithdrawStepsTestIds.OPEN));
    fireEvent.press(
      await view.findByTestId(BankWithdrawAccountsTestIds.ADD_ROW),
    );
    await view.findByDisplayValue('Jane Doe');
    await fillBankAndAddress(view);
    fireEvent.press(view.getByTestId(TestIds.CONTINUE_BUTTON));
    await expectStep(view, BankWithdrawRoutes.ACCOUNTS, { recipient: 'own' });

    fireEvent.press(view.getByTestId(BankWithdrawAccountsTestIds.BACK_BUTTON));

    await waitFor(() =>
      expect(
        view.getByTestId(BankWithdrawStepsTestIds.CURRENT_STEP),
      ).toHaveTextContent('closed'),
    );
  });

  it('shows a refused routing number on its field until it is changed', async () => {
    mockAddAccount.mockRejectedValue(
      new WithdrawalAccountError('invalid_details', {
        reason: 'INVALID_ROUTING_NUMBER',
      }),
    );

    const view = await submitOwnAccount();

    expect(
      await view.findByText(text('refused.routingNumber')),
    ).toBeOnTheScreen();
    type(view, 'routingNumber', '021000021');
    expect(
      view.queryByText(text('refused.routingNumber')),
    ).not.toBeOnTheScreen();
    expect(view.getByTestId(TestIds.CONTINUE_BUTTON)).toBeEnabled();
  });

  it('stays on the form with a message when saving fails', async () => {
    mockAddAccount.mockRejectedValue(new Error('offline'));

    const view = await submitOwnAccount();

    expect(await view.findByText(text('refused.unknown'))).toBeOnTheScreen();
    expect(view.getByDisplayValue('4430087390')).toBeOnTheScreen();
  });

  it('moves on when another screen covers the form while it saves', async () => {
    let resolveAdd: (value: unknown) => void = () => undefined;
    mockAddAccount.mockReturnValue(
      new Promise((resolve) => {
        resolveAdd = resolve;
      }),
    );

    const view = await submitOwnAccount();
    fireEvent.press(
      view.getByTestId(BankWithdrawStepsTestIds.COVER, {
        includeHiddenElements: true,
      }),
    );
    resolveAdd({ ready: true, account: { id: 'account-1' } });

    await expectStep(view, BankWithdrawRoutes.AMOUNT, {
      accountId: 'account-1',
    });
  });

  it('saves once when Continue is pressed twice at the same time', async () => {
    mockAddAccount.mockReturnValue(new Promise(() => undefined));
    const view = await openForm('own');
    await view.findByDisplayValue('Jane Doe');
    await fillBankAndAddress(view);
    const button = view.getByTestId(TestIds.CONTINUE_BUTTON);

    // One act, so the second press comes before the form shows it is saving.
    act(() => {
      fireEvent.press(button);
      fireEvent.press(button);
    });
    await view.findByText(text('saving'));

    expect(mockAddAccount).toHaveBeenCalledTimes(1);
  });

  it('reads the state picker as one button', async () => {
    const view = await openForm('own');
    await fillBankAndAddress(view);

    expect(
      view.getByRole('button', { name: `${text('labels.state')}, New York` }),
    ).toBeOnTheScreen();
    expect(
      view.queryByDisplayValue('New York', { includeHiddenElements: false }),
    ).not.toBeOnTheScreen();
  });

  it('locks the suggested name while saving', async () => {
    mockAddAccount.mockReturnValue(new Promise(() => undefined));
    const view = await openForm('own');
    await view.findByDisplayValue('Jane Doe');
    await fillBankAndAddress(view);
    type(view, 'holderName', 'Janet Doe');
    expect(view.getByTestId(TestIds.SUGGESTED_NAME)).toBeEnabled();

    fireEvent.press(view.getByTestId(TestIds.CONTINUE_BUTTON));
    await view.findByText(text('saving'));

    expect(view.getByTestId(TestIds.SUGGESTED_NAME)).toBeDisabled();
  });

  it('locks the form while saving and opens nothing after the user leaves', async () => {
    let resolveAdd: (value: unknown) => void = () => undefined;
    mockAddAccount.mockReturnValue(
      new Promise((resolve) => {
        resolveAdd = resolve;
      }),
    );

    const view = await submitOwnAccount();

    expect(await view.findByText(text('saving'))).toBeOnTheScreen();
    expect(view.getByLabelText(text('labels.accountNumber'))).toBeDisabled();
    fireEvent.press(view.getByTestId(TestIds.BACK_BUTTON));
    await waitFor(() =>
      expect(view.queryByText(text('title.own'))).not.toBeOnTheScreen(),
    );
    resolveAdd({ ready: true, account: { id: 'account-1' } });
    await mockAddAccount.mock.results[0].value;

    await waitFor(() =>
      expect(
        view.getByTestId(BankWithdrawStepsTestIds.CURRENT_STEP),
      ).toHaveTextContent('closed'),
    );
  });
});
