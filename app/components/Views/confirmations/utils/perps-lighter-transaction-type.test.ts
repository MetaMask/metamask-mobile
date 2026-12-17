import { TransactionType } from '@metamask/transaction-controller';
import {
  getPerpsWithdrawType,
  isLighterPerpsDeposit,
  isLighterPerpsTransaction,
  perpsProviderSelectionForType,
  perpsTransactionTypeForSelection,
  toPerpsEvmCalls,
} from './perps-lighter-transaction-type';

describe('perpsTransactionTypeForSelection', () => {
  it('switches a deposit to the Lighter type', () => {
    const nextType = perpsTransactionTypeForSelection({
      currentType: TransactionType.perpsDeposit,
      destination: 'lighter',
      source: 'hyperliquid',
    });

    expect(nextType).toBe(TransactionType.perpsLighterDeposit);
    expect(nextType).toBe('perpsLighterDeposit');
  });

  it('restores a Hyperliquid deposit from the Lighter type', () => {
    const nextType = perpsTransactionTypeForSelection({
      currentType: TransactionType.perpsLighterDeposit,
      destination: 'hyperliquid',
      source: 'lighter',
    });

    expect(nextType).toBe(TransactionType.perpsDeposit);
  });

  it('switches a withdraw from the From selector and ignores the deposit destination', () => {
    const nextType = perpsTransactionTypeForSelection({
      currentType: TransactionType.perpsWithdraw,
      destination: 'hyperliquid',
      source: 'lighter',
    });

    expect(nextType).toBe(TransactionType.perpsLighterWithdraw);
  });

  it('restores a Hyperliquid withdraw', () => {
    const nextType = perpsTransactionTypeForSelection({
      currentType: TransactionType.perpsLighterWithdraw,
      destination: 'lighter',
      source: 'hyperliquid',
    });

    expect(nextType).toBe(TransactionType.perpsWithdraw);
  });

  it('switches a deposit-and-order to the Lighter type', () => {
    const nextType = perpsTransactionTypeForSelection({
      currentType: TransactionType.perpsDepositAndOrder,
      destination: 'lighter',
      source: 'hyperliquid',
    });

    expect(nextType).toBe(TransactionType.perpsLighterDepositAndOrder);
  });

  it('leaves the current type when the selection already matches', () => {
    const nextType = perpsTransactionTypeForSelection({
      currentType: TransactionType.perpsDeposit,
      destination: 'hyperliquid',
      source: 'lighter',
    });

    expect(nextType).toBe(TransactionType.perpsDeposit);
  });

  it('returns undefined for a transaction that is not a Perps transfer', () => {
    const nextType = perpsTransactionTypeForSelection({
      currentType: TransactionType.simpleSend,
      destination: 'lighter',
      source: 'lighter',
    });

    expect(nextType).toBeUndefined();
  });
});

describe('perpsProviderSelectionForType', () => {
  it('selects Lighter for a Lighter deposit, withdraw, or deposit-and-order', () => {
    expect(
      perpsProviderSelectionForType(TransactionType.perpsLighterDeposit),
    ).toBe('lighter');
    expect(
      perpsProviderSelectionForType(TransactionType.perpsLighterWithdraw),
    ).toBe('lighter');
    expect(
      perpsProviderSelectionForType(
        TransactionType.perpsLighterDepositAndOrder,
      ),
    ).toBe('lighter');
  });

  it('selects Hyperliquid for the existing Perps types', () => {
    expect(perpsProviderSelectionForType(TransactionType.perpsDeposit)).toBe(
      'hyperliquid',
    );
    expect(perpsProviderSelectionForType(TransactionType.perpsWithdraw)).toBe(
      'hyperliquid',
    );
    expect(perpsProviderSelectionForType(undefined)).toBe('hyperliquid');
  });
});

describe('getPerpsWithdrawType', () => {
  it('reads the type from a batch whose nested transaction is the withdraw', () => {
    expect(
      getPerpsWithdrawType({
        type: TransactionType.batch,
        nestedTransactions: [{ type: TransactionType.perpsWithdraw }],
      }),
    ).toBe(TransactionType.perpsWithdraw);
    expect(
      getPerpsWithdrawType({
        type: TransactionType.batch,
        nestedTransactions: [{ type: TransactionType.perpsLighterWithdraw }],
      }),
    ).toBe(TransactionType.perpsLighterWithdraw);
  });

  it('reads the type from the confirmation itself', () => {
    expect(
      getPerpsWithdrawType({ type: TransactionType.perpsLighterWithdraw }),
    ).toBe(TransactionType.perpsLighterWithdraw);
  });

  it('returns undefined for anything that is not a withdraw', () => {
    expect(
      getPerpsWithdrawType({ type: TransactionType.perpsDeposit }),
    ).toBeUndefined();
    expect(
      getPerpsWithdrawType({
        type: TransactionType.batch,
        nestedTransactions: [{ type: TransactionType.perpsDeposit }],
      }),
    ).toBeUndefined();
    expect(getPerpsWithdrawType(undefined)).toBeUndefined();
  });
});

describe('isLighterPerpsDeposit', () => {
  it.each([
    [TransactionType.perpsLighterDeposit, true],
    [TransactionType.perpsLighterDepositAndOrder, true],
    [TransactionType.perpsDeposit, false],
    [TransactionType.perpsLighterWithdraw, false],
    [undefined, false],
  ])('returns %s for %s', (type, expected) => {
    expect(isLighterPerpsDeposit(type)).toBe(expected);
  });
});

describe('isLighterPerpsTransaction', () => {
  it('detects Lighter deposits, deposit-and-orders, and batch withdraws', () => {
    expect(
      isLighterPerpsTransaction({ type: TransactionType.perpsLighterDeposit }),
    ).toBe(true);
    expect(
      isLighterPerpsTransaction({
        type: TransactionType.perpsLighterDepositAndOrder,
      }),
    ).toBe(true);
    expect(
      isLighterPerpsTransaction({
        type: TransactionType.batch,
        nestedTransactions: [{ type: TransactionType.perpsLighterWithdraw }],
      }),
    ).toBe(true);
    expect(
      isLighterPerpsTransaction({ type: TransactionType.perpsDeposit }),
    ).toBe(false);
  });
});

describe('toPerpsEvmCalls', () => {
  it('preserves the input order for indexed controller updates', () => {
    expect(
      toPerpsEvmCalls([
        { data: '0x02', to: '0x01', value: '0x0' },
        { data: '0x04', to: '0x03', value: '0x0' },
      ]),
    ).toStrictEqual([
      { data: '0x02', to: '0x01', value: '0x0' },
      { data: '0x04', to: '0x03', value: '0x0' },
    ]);
  });

  it('rejects a nested call without calldata', () => {
    expect(toPerpsEvmCalls([{ to: '0x03', value: '0x0' }])).toBeUndefined();
  });
});
