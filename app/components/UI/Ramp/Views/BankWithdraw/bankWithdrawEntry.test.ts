import {
  AutorampStatus,
  type AutorampAccount,
  type WithdrawalAccount,
  type WithdrawalAutoramp,
} from '@metamask/ramps-controller';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Engine from '../../../../../core/Engine';
import {
  getBankWithdrawDestination,
  getBankWithdrawRecipientDestination,
  navigateToBankWithdraw,
  resolveBankWithdrawDestination,
  selectBankWithdrawEntryVisibility,
} from './bankWithdrawEntry';
import { selectUsableVbaAutoramp } from '../../../../../selectors/rampsController';
import type { RootState } from '../../../../../reducers';
import { selectVbaOfframpMarket } from '../VirtualBankAccount/vbaMarket';
import { BankWithdrawRoutes } from './routes';

jest.mock('../../../../../core/Engine', () => ({
  context: { RampsController: { loadWithdrawalState: jest.fn() } },
}));
jest.mock('../../../../../selectors/rampsController', () => ({
  ...jest.requireActual('../../../../../selectors/rampsController'),
  selectUsableVbaAutoramp: jest.fn(),
}));
jest.mock('../VirtualBankAccount/vbaMarket', () => ({
  selectVbaOfframpMarket: jest.fn(),
}));

const usdMarket = { currency: 'USD' as const, regions: ['US'] };
const usableAutoramp: AutorampAccount = {
  id: 'autoramp-1',
  customerId: 'customer-1',
  walletAddress: '0x1',
  status: AutorampStatus.Approved,
  lastSeenStatus: AutorampStatus.Approved,
  updatedAt: 0,
};

describe('selectBankWithdrawEntryVisibility', () => {
  it('is enabled when the market serving the user is open and they have a VBA', () => {
    expect(
      selectBankWithdrawEntryVisibility.resultFunc(usdMarket, usableAutoramp),
    ).toBe('enabled');
  });

  it('is coming soon when no open market serves the user', () => {
    expect(
      selectBankWithdrawEntryVisibility.resultFunc(undefined, usableAutoramp),
    ).toBe('coming-soon');
  });

  it('is coming soon when the user has no VBA', () => {
    expect(
      selectBankWithdrawEntryVisibility.resultFunc(usdMarket, undefined),
    ).toBe('coming-soon');
  });
});

describe('getBankWithdrawDestination', () => {
  it('asks whose account it goes to when payouts are active', () => {
    expect(getBankWithdrawDestination({ status: 'ready' })).toStrictEqual({
      to: 'recipient',
    });
  });

  it('explains why when the payout ability is not active', () => {
    expect(
      getBankWithdrawDestination({
        status: 'payout-unavailable',
        reason: 'pending',
      }),
    ).toStrictEqual({ to: 'unavailable-sheet', reason: 'pending' });
  });

  it('falls back to the saved accounts when the state could not load', () => {
    expect(getBankWithdrawDestination({ status: 'loading' })).toStrictEqual({
      to: 'accounts',
      recipient: 'own',
    });
  });

  it.each(['not-eligible', 'no-vba'] as const)(
    'goes nowhere when %s',
    (status) => {
      expect(getBankWithdrawDestination({ status })).toBeUndefined();
    },
  );
});

describe('resolveBankWithdrawDestination', () => {
  const load = jest.mocked(Engine.context.RampsController.loadWithdrawalState);
  const loaded = {
    vbaCustomerAbilities: {
      fiat_deposit: {},
      fiat_payout: { usd: { ach: 'Active' } },
      currencies: [
        {
          currency: { type: 'Crypto', token: 'mUSD', blockchain: 'Monad' },
          flows: ['Onramp', 'Offramp'],
          counterparts: [],
        },
      ],
      blocking_abilities: {},
    },
    withdrawalAccounts: [],
    withdrawalAutoramps: [],
    withdrawalStateFetchedAt: 1 as number | null,
  };
  let rampsState: object;
  const getState = () =>
    ({
      engine: { backgroundState: { RampsController: rampsState } },
    }) as unknown as RootState;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(selectVbaOfframpMarket).mockReturnValue(usdMarket);
    jest.mocked(selectUsableVbaAutoramp).mockReturnValue(usableAutoramp);
    rampsState = {};
  });

  it('answers without a load when the withdraw state is loaded', async () => {
    rampsState = loaded;

    expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
      to: 'recipient',
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the market currency first when the state is not loaded', async () => {
    load.mockImplementation(async () => {
      rampsState = loaded;
      return { skipped: false, failed: [] };
    });

    expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
      to: 'recipient',
    });
    expect(load).toHaveBeenCalledWith({ payoutCurrencies: ['USD'] });
  });

  it('routes on the accounts when only the limit failed to load', async () => {
    load.mockImplementation(async () => {
      rampsState = { ...loaded, withdrawalStateFetchedAt: null };
      return { skipped: false, failed: ['limit'] };
    });

    expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
      to: 'recipient',
    });
  });

  it.each(['accounts', 'abilities'] as const)(
    'opens the saved accounts when the %s failed to load',
    async (part) => {
      rampsState = { ...loaded, withdrawalStateFetchedAt: null };
      load.mockResolvedValue({ skipped: false, failed: [part] });

      expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
        to: 'accounts',
        recipient: 'own',
      });
    },
  );

  it('opens the saved accounts when the load rejects', async () => {
    load.mockRejectedValue(new Error('offline'));

    expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
      to: 'accounts',
      recipient: 'own',
    });
  });
});

describe('getBankWithdrawRecipientDestination', () => {
  const account = (
    id: string,
    overrides: Partial<WithdrawalAccount> = {},
  ): WithdrawalAccount => ({
    id,
    currency: 'USD',
    status: 'Registered',
    isThirdParty: false,
    accountNumberLast4: '1234',
    ...overrides,
  });
  const readyAutoramp = (accountId: string): WithdrawalAutoramp => ({
    id: `autoramp-${accountId}`,
    status: 'Approved',
    currency: 'USD',
    depositAddress: '0xdeposit',
    accountId,
  });
  const stateWith = (
    withdrawalAccounts: WithdrawalAccount[],
    withdrawalAutoramps: WithdrawalAutoramp[] = [],
  ) =>
    ({
      engine: {
        backgroundState: {
          RampsController: { withdrawalAccounts, withdrawalAutoramps },
        },
      },
    }) as unknown as RootState;

  beforeEach(() => {
    jest.mocked(selectVbaOfframpMarket).mockReturnValue(usdMarket);
  });

  it('opens the amount for the one own account that can be paid', () => {
    const state = stateWith(
      [account('a'), account('theirs', { isThirdParty: true })],
      [readyAutoramp('a'), readyAutoramp('theirs')],
    );

    expect(getBankWithdrawRecipientDestination(state, 'own')).toStrictEqual({
      to: 'amount',
      accountId: 'a',
    });
  });

  it('opens the list when the only own account cannot be paid yet', () => {
    expect(
      getBankWithdrawRecipientDestination(stateWith([account('a')]), 'own'),
    ).toStrictEqual({ to: 'accounts', recipient: 'own' });
  });

  it('opens the list when there are two own accounts', () => {
    const state = stateWith(
      [account('a'), account('b')],
      [readyAutoramp('a'), readyAutoramp('b')],
    );

    expect(getBankWithdrawRecipientDestination(state, 'own')).toStrictEqual({
      to: 'accounts',
      recipient: 'own',
    });
  });

  it('opens the list for the only account of someone else', () => {
    const state = stateWith(
      [account('theirs', { isThirdParty: true })],
      [readyAutoramp('theirs')],
    );

    expect(
      getBankWithdrawRecipientDestination(state, 'someone_else'),
    ).toStrictEqual({ to: 'accounts', recipient: 'someone_else' });
  });

  it.each([
    ['own', account('theirs', { isThirdParty: true })],
    ['someone_else', account('a')],
    ['own', account('pix', { currency: 'BRL' })],
  ] as const)(
    'adds an account for %s when none of theirs is saved in the market currency',
    (recipient, other) => {
      expect(
        getBankWithdrawRecipientDestination(stateWith([other]), recipient),
      ).toStrictEqual({ to: 'add-account', recipient, currency: 'USD' });
    },
  );

  it('goes nowhere when the market closed meanwhile', () => {
    jest.mocked(selectVbaOfframpMarket).mockReturnValue(undefined);

    expect(
      getBankWithdrawRecipientDestination(stateWith([]), 'own'),
    ).toBeUndefined();
  });
});

describe('navigateToBankWithdraw', () => {
  it.each([
    [
      { to: 'amount', accountId: 'a' },
      Routes.RAMP.BANK_WITHDRAW,
      { screen: BankWithdrawRoutes.AMOUNT, params: { accountId: 'a' } },
    ],
    [
      { to: 'accounts', recipient: 'someone_else' },
      Routes.RAMP.BANK_WITHDRAW,
      {
        screen: BankWithdrawRoutes.ACCOUNTS,
        params: { recipient: 'someone_else' },
      },
    ],
    [
      { to: 'add-account', recipient: 'own', currency: 'USD' },
      Routes.RAMP.BANK_WITHDRAW,
      {
        screen: BankWithdrawRoutes.ADD_US_ACCOUNT,
        params: { recipient: 'own' },
      },
    ],
    [
      { to: 'add-account', recipient: 'someone_else', currency: 'BRL' },
      Routes.RAMP.BANK_WITHDRAW,
      {
        screen: BankWithdrawRoutes.ADD_PIX_RECIPIENT,
        params: { recipient: 'someone_else' },
      },
    ],
    [
      { to: 'unavailable-sheet', reason: 'blocked' },
      Routes.MONEY.MODALS.ROOT,
      {
        screen: Routes.MONEY.MODALS.BANK_WITHDRAW_UNAVAILABLE_SHEET,
        params: { reason: 'blocked' },
      },
    ],
  ] as const)('opens %j', (destination, route, params) => {
    const navigate = jest.fn();

    navigateToBankWithdraw(
      { navigate } as unknown as AppNavigationProp,
      destination,
    );

    expect(navigate).toHaveBeenCalledWith(route, params);
  });
});
