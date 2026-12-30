import type {
  WithdrawalAccount,
  WithdrawalAutoramp,
} from '@metamask/ramps-controller';
import { getBankWithdrawAccounts } from './savedWithdrawAccounts';

const account = (overrides: Partial<WithdrawalAccount> = {}) => ({
  id: 'account-1',
  currency: 'USD' as const,
  status: 'Registered',
  isThirdParty: false,
  ...overrides,
});

const autoramp = (overrides: Partial<WithdrawalAutoramp> = {}) => ({
  id: 'autoramp-1',
  currency: 'USD' as const,
  status: 'Approved',
  depositAddress: '0xdeposit',
  accountId: 'account-1',
  ...overrides,
});

const statusOf = (
  savedAccount: WithdrawalAccount,
  autoramps: WithdrawalAutoramp[],
) =>
  getBankWithdrawAccounts({
    accounts: [savedAccount],
    autoramps,
    currency: 'USD',
    recipient: 'own',
  }).map(({ status }) => status);

describe('getBankWithdrawAccounts', () => {
  it.each([
    ['own', 'mine'],
    ['someone_else', 'theirs'],
  ] as const)(
    'lists the %s accounts in the payout currency',
    (recipient, id) => {
      const accounts = [
        account({ id: 'mine' }),
        account({ id: 'theirs', isThirdParty: true }),
        account({ id: 'pix', currency: 'BRL' }),
      ];

      const rows = getBankWithdrawAccounts({
        accounts,
        autoramps: [],
        currency: 'USD',
        recipient,
      });

      expect(rows.map((row) => row.account.id)).toStrictEqual([id]);
    },
  );

  it('is ready once the account can be paid', () => {
    expect(statusOf(account(), [autoramp()])).toStrictEqual(['ready']);
  });

  it.each([
    ['is registering', account({ status: 'RegistrationPending' }), []],
    ['has no autoramp yet', account(), []],
    [
      'has no deposit address yet',
      account(),
      [autoramp({ depositAddress: undefined })],
    ],
    [
      'only has a cancelled autoramp',
      account(),
      [autoramp({ status: 'Cancelled' })],
    ],
  ])('is pending while the account %s', (_, savedAccount, autoramps) => {
    expect(statusOf(savedAccount, autoramps)).toStrictEqual(['pending']);
  });

  it.each([
    [
      'failed to register',
      account({ status: 'RegistrationFailed' }),
      [] as WithdrawalAutoramp[],
    ],
    [
      'was not authorized',
      account({ status: 'AuthorizationFailed' }),
      [] as WithdrawalAutoramp[],
    ],
    [
      'had its autoramp rejected',
      account(),
      [autoramp({ status: 'Rejected' })],
    ],
  ])('has failed when the account %s', (_, savedAccount, autoramps) => {
    expect(statusOf(savedAccount, autoramps)).toStrictEqual(['failed']);
  });
});
