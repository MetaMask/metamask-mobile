import { ethers } from 'ethers';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { RootState } from '../../../../reducers';
import { getBankWithdrawDepositAddress } from './bankWithdrawal';

const DEPOSIT_ADDRESS = '0xAbCdefABcDefabcdefabcdefabcdefabcdefabcD';
const OWN_ACCOUNT = '0x3333333333333333333333333333333333333333';

const encodeTransfer = (to: string) =>
  new ethers.utils.Interface([
    'function transfer(address to, uint256 amount)',
  ]).encodeFunctionData('transfer', [to.toLowerCase(), '5']);

const withdrawTo = (to: string, type = TransactionType.moneyAccountWithdraw) =>
  ({
    nestedTransactions: [
      { type, data: '0x' },
      { type: TransactionType.tokenMethodTransfer, data: encodeTransfer(to) },
    ],
  }) as unknown as TransactionMeta;

const stateWith = (withdrawalAutoramps?: object[]) =>
  ({
    engine: { backgroundState: { RampsController: { withdrawalAutoramps } } },
  }) as unknown as RootState;

const saved = stateWith([
  { id: 'pending', status: 'Authorized' },
  { id: 'ready', status: 'Approved', depositAddress: DEPOSIT_ADDRESS },
]);

describe('getBankWithdrawDepositAddress', () => {
  it('reads the deposit address a withdrawal pays, whatever its letter case', () => {
    expect(
      getBankWithdrawDepositAddress(saved, withdrawTo(DEPOSIT_ADDRESS)),
    ).toBe(DEPOSIT_ADDRESS.toLowerCase());
  });

  it('is undefined for a withdrawal to the user’s own account', () => {
    expect(
      getBankWithdrawDepositAddress(saved, withdrawTo(OWN_ACCOUNT)),
    ).toBeUndefined();
  });

  it('is undefined for another type of transaction', () => {
    expect(
      getBankWithdrawDepositAddress(
        saved,
        withdrawTo(DEPOSIT_ADDRESS, TransactionType.moneyAccountDeposit),
      ),
    ).toBeUndefined();
  });

  it.each([
    ['nothing is saved', stateWith([])],
    ['the saved accounts are not loaded', stateWith()],
    ['there is no controller state', {} as RootState],
  ])('is undefined when %s', (_, state) => {
    expect(
      getBankWithdrawDepositAddress(state, withdrawTo(DEPOSIT_ADDRESS)),
    ).toBeUndefined();
  });
});
