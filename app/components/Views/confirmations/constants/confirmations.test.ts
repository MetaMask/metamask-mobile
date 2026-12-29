import { TransactionType } from '@metamask/transaction-controller';
import {
  BUY_FALLBACK_PAY_TYPES,
  CONFIRMATION_TRANSACTION_TYPES,
  CONVERT_DEPOSIT_TYPES,
  FULL_SCREEN_CONFIRMATIONS,
  HIDE_NETWORK_FILTER_TYPES,
  MM_PAY_TRANSACTION_TYPES,
  PAY_TOKEN_REQUIRED_TRANSACTION_TYPES,
  PAY_TRANSACTION_TYPES,
  PERPS_DEPOSIT_AND_ORDER_TYPES,
  PERPS_DEPOSIT_TYPES,
  PERPS_WITHDRAW_TYPES,
  POST_QUOTE_TRANSACTION_TYPES,
} from './confirmations';

describe('confirmation constants', () => {
  it('includes perps withdraw in full-screen confirmations', () => {
    expect(FULL_SCREEN_CONFIRMATIONS).toContain(TransactionType.perpsWithdraw);
  });

  it('includes perps withdraw in post-quote transaction types', () => {
    expect(POST_QUOTE_TRANSACTION_TYPES).toContain(
      TransactionType.perpsWithdraw,
    );
  });

  it('does not include perps withdraw in confirmation transaction types (uses FULL_SCREEN_CONFIRMATIONS instead)', () => {
    expect(CONFIRMATION_TRANSACTION_TYPES).not.toContain(
      TransactionType.perpsWithdraw,
    );
  });

  it('keeps a Lighter withdraw on the same full-screen confirmation as a Hyperliquid withdraw', () => {
    expect(FULL_SCREEN_CONFIRMATIONS).toContain(
      TransactionType.perpsLighterWithdraw,
    );
    expect(POST_QUOTE_TRANSACTION_TYPES).toContain(
      TransactionType.perpsLighterWithdraw,
    );
    expect(CONFIRMATION_TRANSACTION_TYPES).not.toContain(
      TransactionType.perpsLighterWithdraw,
    );
  });

  it('keeps a Lighter deposit on the confirmation screen', () => {
    expect(CONFIRMATION_TRANSACTION_TYPES).toContain(
      TransactionType.perpsLighterDeposit,
    );
    expect(FULL_SCREEN_CONFIRMATIONS).toContain(
      TransactionType.perpsLighterDeposit,
    );
    expect(BUY_FALLBACK_PAY_TYPES).toContain(
      TransactionType.perpsLighterDeposit,
    );
  });

  it('registers Lighter deposit-and-order across the confirmation and Perps constants', () => {
    expect(PERPS_DEPOSIT_TYPES).toEqual([
      TransactionType.perpsDeposit,
      TransactionType.perpsLighterDeposit,
    ]);
    expect(PERPS_DEPOSIT_AND_ORDER_TYPES).toEqual([
      TransactionType.perpsDepositAndOrder,
      TransactionType.perpsLighterDepositAndOrder,
    ]);
    expect(PERPS_WITHDRAW_TYPES).toEqual([
      TransactionType.perpsWithdraw,
      TransactionType.perpsLighterWithdraw,
    ]);
    expect(HIDE_NETWORK_FILTER_TYPES).toContain(
      TransactionType.perpsLighterDepositAndOrder,
    );
    expect(CONFIRMATION_TRANSACTION_TYPES).toContain(
      TransactionType.perpsLighterDepositAndOrder,
    );
    expect(FULL_SCREEN_CONFIRMATIONS).toContain(
      TransactionType.perpsLighterDepositAndOrder,
    );
    expect(PAY_TRANSACTION_TYPES).toContain(
      TransactionType.perpsLighterDepositAndOrder,
    );
    expect(MM_PAY_TRANSACTION_TYPES).toContain(
      TransactionType.perpsLighterDepositAndOrder,
    );
    expect(PAY_TOKEN_REQUIRED_TRANSACTION_TYPES).toContain(
      TransactionType.perpsLighterDepositAndOrder,
    );
  });

  it('registers predictKalshiDeposit across the MetaMask Pay confirmation lists', () => {
    expect(CONFIRMATION_TRANSACTION_TYPES).toContain(
      TransactionType.predictKalshiDeposit,
    );
    expect(FULL_SCREEN_CONFIRMATIONS).toContain(
      TransactionType.predictKalshiDeposit,
    );
    expect(PAY_TRANSACTION_TYPES).toContain(
      TransactionType.predictKalshiDeposit,
    );
    expect(MM_PAY_TRANSACTION_TYPES).toContain(
      TransactionType.predictKalshiDeposit,
    );
    expect(PAY_TOKEN_REQUIRED_TRANSACTION_TYPES).toContain(
      TransactionType.predictKalshiDeposit,
    );
    expect(BUY_FALLBACK_PAY_TYPES).not.toContain(
      TransactionType.predictKalshiDeposit,
    );
    expect(CONVERT_DEPOSIT_TYPES).not.toContain(
      TransactionType.predictKalshiDeposit,
    );
  });
});
