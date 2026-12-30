import {
  AutorampStatus,
  type AutorampAccount,
} from '@metamask/ramps-controller';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Engine from '../../../../../core/Engine';
import {
  getBankWithdrawDestination,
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
  it('opens the amount for the one own account that can be paid', () => {
    expect(
      getBankWithdrawDestination({ status: 'ready', accountId: 'a' }),
    ).toStrictEqual({ to: 'amount', accountId: 'a' });
  });

  it('opens the saved accounts when there is more than one', () => {
    expect(getBankWithdrawDestination({ status: 'ready' })).toStrictEqual({
      to: 'accounts',
    });
  });

  it('asks whose account to add when none is saved', () => {
    expect(getBankWithdrawDestination({ status: 'add-account' })).toStrictEqual(
      { to: 'recipient-sheet' },
    );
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
      to: 'recipient-sheet',
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the market currency first when the state is not loaded', async () => {
    load.mockImplementation(async () => {
      rampsState = loaded;
      return { skipped: false, failed: [] };
    });

    expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
      to: 'recipient-sheet',
    });
    expect(load).toHaveBeenCalledWith({ payoutCurrencies: ['USD'] });
  });

  it('routes on the accounts when only the limit failed to load', async () => {
    load.mockImplementation(async () => {
      rampsState = { ...loaded, withdrawalStateFetchedAt: null };
      return { skipped: false, failed: ['limit'] };
    });

    expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
      to: 'recipient-sheet',
    });
  });

  it.each(['accounts', 'abilities'] as const)(
    'opens the saved accounts when the %s failed to load',
    async (part) => {
      rampsState = { ...loaded, withdrawalStateFetchedAt: null };
      load.mockResolvedValue({ skipped: false, failed: [part] });

      expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
        to: 'accounts',
      });
    },
  );

  it('opens the saved accounts when the load rejects', async () => {
    load.mockRejectedValue(new Error('offline'));

    expect(await resolveBankWithdrawDestination(getState)).toStrictEqual({
      to: 'accounts',
    });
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
      { to: 'accounts' },
      Routes.RAMP.BANK_WITHDRAW,
      { screen: BankWithdrawRoutes.ACCOUNTS, params: { recipient: 'own' } },
    ],
    [
      { to: 'recipient-sheet' },
      Routes.MONEY.MODALS.ROOT,
      { screen: Routes.MONEY.MODALS.BANK_WITHDRAW_RECIPIENT_SHEET },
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
