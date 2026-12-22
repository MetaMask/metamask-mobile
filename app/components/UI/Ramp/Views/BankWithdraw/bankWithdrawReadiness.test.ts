import {
  AutorampStatus,
  getWithdrawalPayoutReadiness,
  type AutorampAccount,
  type NeoBankAbilityStatus,
  type NeoBankCustomerAbilities,
  type RampsControllerState,
  type WithdrawalAccount,
  type WithdrawalAutoramp,
} from '@metamask/ramps-controller';
import { selectBankWithdrawReadiness } from './bankWithdrawReadiness';

const usdMarket = { currency: 'USD' as const, regions: ['US'] };
const vba: AutorampAccount = {
  id: 'vba-1',
  customerId: 'customer-1',
  walletAddress: '0x1',
  status: AutorampStatus.Approved,
  lastSeenStatus: AutorampStatus.Approved,
  updatedAt: 0,
};

const usdPayoutAbilities = (
  ach: NeoBankAbilityStatus = 'Active',
): NeoBankCustomerAbilities => ({
  fiat_deposit: {},
  fiat_payout: { usd: { ach } },
  currencies: [
    {
      currency: { type: 'Crypto', token: 'mUSD', blockchain: 'Monad' },
      flows: ['Onramp', 'Offramp'],
      counterparts: [],
    },
  ],
  blocking_abilities: {},
});

const ownAccount = (id: string): WithdrawalAccount => ({
  id,
  currency: 'USD',
  status: 'Registered',
  isThirdParty: false,
  accountNumberLast4: '1234',
});
const readyAutoramp = (accountId: string): WithdrawalAutoramp => ({
  id: `autoramp-${accountId}`,
  status: 'Approved',
  currency: 'USD',
  depositAddress: '0xdeposit',
  accountId,
});

const withdrawState = ({
  abilities = usdPayoutAbilities(),
  accounts = [],
  autoramps = [],
  fetchedAt = 1,
}: {
  abilities?: NeoBankCustomerAbilities | null;
  accounts?: WithdrawalAccount[];
  autoramps?: WithdrawalAutoramp[];
  fetchedAt?: number | null;
} = {}) =>
  // Only the withdraw fields matter to the selector.
  ({
    vbaCustomerAbilities: abilities,
    withdrawalAccounts: accounts,
    withdrawalAutoramps: autoramps,
    withdrawalStateFetchedAt: fetchedAt,
  }) as unknown as RampsControllerState;

describe('selectBankWithdrawReadiness', () => {
  it('uses payout abilities that core reads as active', () => {
    expect(getWithdrawalPayoutReadiness(usdPayoutAbilities(), 'USD')).toBe(
      'active',
    );
  });

  it('is not eligible when no open market serves the user', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(undefined, vba, withdrawState()),
    ).toStrictEqual({ status: 'not-eligible' });
  });

  it('is not eligible when the market currency cannot be paid out', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(
        { currency: 'EUR', regions: ['DE'] },
        vba,
        withdrawState(),
      ),
    ).toStrictEqual({ status: 'not-eligible' });
  });

  it('is no VBA when the user has no deposit account', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(
        usdMarket,
        undefined,
        withdrawState(),
      ),
    ).toStrictEqual({ status: 'no-vba' });
  });

  it('is loading before the withdraw state has loaded', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(
        usdMarket,
        vba,
        withdrawState({ abilities: null, fetchedAt: null }),
      ),
    ).toStrictEqual({ status: 'loading' });
  });

  it('is loading when only the deposit flow has fetched abilities', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(
        usdMarket,
        vba,
        withdrawState({ fetchedAt: null }),
      ),
    ).toStrictEqual({ status: 'loading' });
  });

  it.each([
    ['pending', 'Pending'],
    ['blocked', 'Blocked'],
  ] as const)(
    'is payout unavailable (%s) when the ACH payout ability is %s',
    (reason, ach) => {
      expect(
        selectBankWithdrawReadiness.resultFunc(
          usdMarket,
          vba,
          withdrawState({
            abilities: usdPayoutAbilities(ach),
            accounts: [ownAccount('a')],
          }),
        ),
      ).toStrictEqual({ status: 'payout-unavailable', reason });
    },
  );

  it('asks to add an account when the user has no own account in the market currency', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(
        usdMarket,
        vba,
        withdrawState({
          accounts: [{ ...ownAccount('other'), isThirdParty: true }],
        }),
      ),
    ).toStrictEqual({ status: 'add-account' });
  });

  it('is ready with the account when the user has one withdrawable own account', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(
        usdMarket,
        vba,
        withdrawState({
          accounts: [ownAccount('a')],
          autoramps: [readyAutoramp('a')],
        }),
      ),
    ).toStrictEqual({ status: 'ready', accountId: 'a' });
  });

  it('is ready for the list when the user has two own accounts', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(
        usdMarket,
        vba,
        withdrawState({
          accounts: [ownAccount('a'), ownAccount('b')],
          autoramps: [readyAutoramp('a'), readyAutoramp('b')],
        }),
      ),
    ).toStrictEqual({ status: 'ready' });
  });

  it('is ready for the list when the only own account is still being saved', () => {
    expect(
      selectBankWithdrawReadiness.resultFunc(
        usdMarket,
        vba,
        withdrawState({ accounts: [ownAccount('a')] }),
      ),
    ).toStrictEqual({ status: 'ready' });
  });
});
