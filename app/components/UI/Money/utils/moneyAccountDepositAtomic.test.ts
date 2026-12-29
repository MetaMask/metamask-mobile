import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import type { RootState } from '../../../../reducers';
import {
  selectRelayAtomicMaxEnabled,
  selectRelayFixedSpread,
} from '../../../../selectors/featureFlagController/confirmations';
import { isSubsidizedRoute } from '../../../Views/confirmations/utils/relayFixedSpread';
import { getMoneyAccountDepositAtomic } from './moneyAccountDepositAtomic';
import { isPremiumDepositCandidate } from './moneyAccountPremiumDeposit';

jest.mock('../../../../selectors/featureFlagController/confirmations');
jest.mock('../../../Views/confirmations/utils/relayFixedSpread');
jest.mock('./moneyAccountPremiumDeposit');

const state = {} as RootState;
const depositTx = {
  id: 'tx-1',
  chainId: '0x8f' as Hex,
  type: TransactionType.moneyAccountDeposit,
  txParams: { from: '0x1', to: '0x2' },
} as TransactionMeta;

const selectAtomicMaxMock = jest.mocked(selectRelayAtomicMaxEnabled);
const selectFixedSpreadMock = jest.mocked(selectRelayFixedSpread);
const isSubsidizedRouteMock = jest.mocked(isSubsidizedRoute);
const isPremiumCandidateMock = jest.mocked(isPremiumDepositCandidate);

beforeEach(() => {
  jest.resetAllMocks();
  selectAtomicMaxMock.mockReturnValue(false);
  selectFixedSpreadMock.mockReturnValue({ routes: [] });
  isSubsidizedRouteMock.mockReturnValue(false);
  isPremiumCandidateMock.mockReturnValue(false);
});

describe('getMoneyAccountDepositAtomic', () => {
  it('returns undefined for non-deposit transactions', () => {
    const simpleSend = {
      ...depositTx,
      type: TransactionType.simpleSend,
    } as TransactionMeta;

    expect(
      getMoneyAccountDepositAtomic({
        state,
        transaction: simpleSend,
        isMaxAmount: true,
      }),
    ).toBeUndefined();
  });

  it('returns false for non-max premium candidates', () => {
    isPremiumCandidateMock.mockReturnValue(true);

    expect(
      getMoneyAccountDepositAtomic({
        state,
        transaction: depositTx,
        isMaxAmount: false,
      }),
    ).toBe(false);
  });

  it('returns undefined for non-max non-premium deposits', () => {
    expect(
      getMoneyAccountDepositAtomic({
        state,
        transaction: depositTx,
        isMaxAmount: false,
      }),
    ).toBeUndefined();
  });

  it('returns undefined for Max on a subsidized route when atomic max is enabled, even for premium candidates', () => {
    isPremiumCandidateMock.mockReturnValue(true);
    selectAtomicMaxMock.mockReturnValue(true);
    isSubsidizedRouteMock.mockReturnValue(true);

    expect(
      getMoneyAccountDepositAtomic({
        state,
        transaction: depositTx,
        isMaxAmount: true,
        payToken: { chainId: '0x1', address: '0x3' },
      }),
    ).toBeUndefined();
  });

  it('skips the route lookup when atomic Max is disabled', () => {
    expect(
      getMoneyAccountDepositAtomic({
        state,
        transaction: depositTx,
        isMaxAmount: true,
      }),
    ).toBe(false);
    expect(selectFixedSpreadMock).not.toHaveBeenCalled();
  });
});
