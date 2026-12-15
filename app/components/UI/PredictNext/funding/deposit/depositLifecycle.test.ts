import type {
  PredictAmount,
  PredictDepositOperation,
  PredictDepositStatus,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
} from '../../types';
import {
  isOneTimeDepositNotice,
  isOpenDeposit,
  isOpenDepositStatus,
} from './depositLifecycle';

const ADDRESS = '0x1111111111111111111111111111111111111111' as PredictHex;

const makeDeposit = (
  status: PredictDepositStatus,
): PredictDepositOperation => ({
  operationId: 'op-1' as PredictEntityId,
  status,
  amount: '25.00' as PredictAmount,
  chainId: 8453,
  tokenContract: ADDRESS,
  depositAddress: ADDRESS,
  planExpiresAt: null,
  txHash: null,
  createdAt: '2026-12-10T10:00:00.000Z' as PredictTimestamp,
  next: null,
});

describe('depositLifecycle', () => {
  it.each<[PredictDepositStatus, boolean]>([
    ['awaiting_transfer', true],
    ['processing', true],
    ['under_review', true],
    ['completed', false],
    ['failed', false],
    ['cancelled', false],
  ])('classifies %s open state as %s', (status, expected) => {
    const deposit = makeDeposit(status);

    expect(isOpenDepositStatus(status)).toBe(expected);
    expect(isOpenDeposit(deposit)).toBe(expected);
  });

  it('treats null as neither open nor a one-time notice', () => {
    expect(isOpenDeposit(null)).toBe(false);
    expect(isOneTimeDepositNotice(null)).toBe(false);
  });

  it.each<[PredictDepositStatus, boolean]>([
    ['failed', true],
    ['cancelled', true],
    ['awaiting_transfer', false],
    ['processing', false],
    ['under_review', false],
    ['completed', false],
  ])('classifies %s one-time notice state as %s', (status, expected) => {
    const deposit = makeDeposit(status);

    expect(isOneTimeDepositNotice(deposit)).toBe(expected);
  });
});
