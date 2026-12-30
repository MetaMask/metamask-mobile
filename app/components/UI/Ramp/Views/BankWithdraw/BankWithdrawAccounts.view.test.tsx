import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import type { WithdrawalAccount } from '@metamask/ramps-controller';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import {
  BankWithdrawStepsTestIds,
  renderBankWithdrawAccounts,
} from '../../../../../../tests/component-view/renderers/bankWithdraw';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { BankWithdrawAccountsTestIds as TestIds } from './BankWithdrawAccounts.testIds';
import { BankWithdrawAddUsAccountTestIds } from './BankWithdrawAddUsAccount.testIds';
import { BankWithdrawRoutes } from './routes';

const text = (key: string) => strings(`bank_withdraw.accounts.${key}`);

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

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
  label: undefined,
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

const loadWithdrawalState = () =>
  jest.mocked(Engine.context.RampsController.loadWithdrawalState);

const openAccounts = async (
  options: Parameters<typeof renderBankWithdrawAccounts>[0],
) => {
  const view = renderBankWithdrawAccounts(options);
  fireEvent.press(view.getByTestId(BankWithdrawStepsTestIds.OPEN));
  await view.findByText(text(`title.${options.recipient}`));
  return view;
};

type View = Awaited<ReturnType<typeof openAccounts>>;

const expectStep = async (view: View, name: string, params: object) =>
  await waitFor(() =>
    expect(
      // The host is covered by the withdraw stack.
      view.getByTestId(BankWithdrawStepsTestIds.CURRENT_STEP, {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent(JSON.stringify([name, params])),
  );

describeForPlatforms('BankWithdrawAccounts', () => {
  beforeEach(() => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    loadWithdrawalState()
      .mockReset()
      .mockResolvedValue({ skipped: false, failed: [] });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
  });

  it('lists the own accounts by nickname, bank and last digits', async () => {
    const view = await openAccounts({
      recipient: 'own',
      withdraw: { accounts: [checking, savings, mom] },
    });

    expect(view.getByRole('header', { name: text('saved') })).toBeOnTheScreen();
    const checkingRow = within(view.getByTestId(TestIds.row('checking')));
    expect(checkingRow.getByText('Everyday checking')).toBeOnTheScreen();
    expect(checkingRow.getByText('Chase •••• 4821')).toBeOnTheScreen();
    const savingsRow = within(view.getByTestId(TestIds.row('savings')));
    expect(savingsRow.getByText('Golden 1 Credit Union')).toBeOnTheScreen();
    expect(savingsRow.getByText('•••• 6612')).toBeOnTheScreen();
    expect(view.queryByText('Mom')).not.toBeOnTheScreen();
  });

  it('opens the amount for the account that is picked', async () => {
    const view = await openAccounts({
      recipient: 'own',
      withdraw: { accounts: [checking, savings] },
    });

    fireEvent.press(view.getByTestId(TestIds.row('savings')));

    await expectStep(view, BankWithdrawRoutes.AMOUNT, { accountId: 'savings' });
  });

  it('opens the form for someone else from their list', async () => {
    const view = await openAccounts({
      recipient: 'someone_else',
      withdraw: { accounts: [checking, mom] },
    });
    expect(view.getByText('Mom')).toBeOnTheScreen();
    expect(view.queryByText('Everyday checking')).not.toBeOnTheScreen();

    fireEvent.press(view.getByText(text('add.someone_else')));

    await expectStep(view, BankWithdrawRoutes.ADD_US_ACCOUNT, {
      recipient: 'someone_else',
    });
  });

  it('comes back to the same list from the form', async () => {
    const view = await openAccounts({
      recipient: 'someone_else',
      withdraw: { accounts: [mom] },
    });
    fireEvent.press(view.getByTestId(TestIds.ADD_ROW));

    fireEvent.press(
      await view.findByTestId(BankWithdrawAddUsAccountTestIds.BACK_BUTTON),
    );

    await expectStep(view, BankWithdrawRoutes.ACCOUNTS, {
      recipient: 'someone_else',
    });
  });

  it('does not let the user pick an account that is not ready', async () => {
    const view = await openAccounts({
      recipient: 'own',
      withdraw: {
        accounts: [
          { ...checking, status: 'RegistrationPending' },
          { ...savings, status: 'RegistrationFailed' },
        ],
      },
    });

    expect(view.getByText(text('pending'))).toBeOnTheScreen();
    expect(view.getByText(text('failed'))).toBeOnTheScreen();
    expect(view.getByTestId(TestIds.row('checking'))).toBeDisabled();
    expect(view.getByTestId(TestIds.row('savings'))).toBeDisabled();
  });

  it('offers to add an account when none is saved', async () => {
    const view = await openAccounts({ recipient: 'own', withdraw: {} });

    expect(view.getByText(text('empty'))).toBeOnTheScreen();
    expect(
      view.queryByRole('header', { name: text('empty') }),
    ).not.toBeOnTheScreen();
    expect(view.getByTestId(TestIds.ADD_ROW)).toBeOnTheScreen();
  });

  it('shows a loading state until the accounts load', async () => {
    let finishLoad: () => void = () => undefined;
    loadWithdrawalState().mockReturnValue(
      new Promise((resolve) => {
        finishLoad = () => resolve({ skipped: false, failed: ['limit'] });
      }),
    );
    const view = await openAccounts({
      recipient: 'own',
      withdraw: { accounts: [checking, savings], isLoaded: false },
    });
    expect(view.getByTestId(TestIds.LOADING)).toBeOnTheScreen();
    expect(view.queryByTestId(TestIds.ADD_ROW)).not.toBeOnTheScreen();

    await act(async () => finishLoad());

    expect(await view.findByText('Everyday checking')).toBeOnTheScreen();
    expect(view.queryByTestId(TestIds.LOADING)).not.toBeOnTheScreen();
  });

  it('loads again from the error state', async () => {
    loadWithdrawalState().mockResolvedValueOnce({
      skipped: false,
      failed: ['accounts'],
    });
    const view = await openAccounts({
      recipient: 'own',
      withdraw: { accounts: [checking, savings], isLoaded: false },
    });
    expect(await view.findByText(text('error'))).toBeOnTheScreen();

    fireEvent.press(view.getByTestId(TestIds.RETRY_BUTTON));

    expect(await view.findByText('Everyday checking')).toBeOnTheScreen();
  });

  it('keeps the saved accounts when a refresh fails', async () => {
    loadWithdrawalState().mockRejectedValue(new Error('offline'));

    const view = await openAccounts({
      recipient: 'own',
      withdraw: { accounts: [checking, savings] },
    });
    await waitFor(() => expect(loadWithdrawalState()).toHaveBeenCalled());

    expect(view.getByText('Everyday checking')).toBeOnTheScreen();
    expect(view.queryByText(text('error'))).not.toBeOnTheScreen();
  });

  it('shows the error state without a request while offline', async () => {
    netInfoMock.__setMockNetInfo({ type: 'none', isInternetReachable: false });

    const view = await openAccounts({
      recipient: 'own',
      withdraw: { isLoaded: false },
    });

    expect(await view.findByText(text('error'))).toBeOnTheScreen();
    expect(loadWithdrawalState()).not.toHaveBeenCalled();
  });

  it('offers no accounts when payouts are not active', async () => {
    const view = await openAccounts({
      recipient: 'own',
      withdraw: { accounts: [checking, savings], ownPayout: 'Blocked' },
    });

    expect(
      view.getByRole('header', {
        name: strings('bank_withdraw.unavailable.title'),
      }),
    ).toBeOnTheScreen();
    expect(view.queryByText('Everyday checking')).not.toBeOnTheScreen();
    expect(view.queryByTestId(TestIds.ADD_ROW)).not.toBeOnTheScreen();
  });
});
