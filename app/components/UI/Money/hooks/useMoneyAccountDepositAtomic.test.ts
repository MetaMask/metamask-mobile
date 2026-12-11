import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import { act } from 'react';
import { merge } from 'lodash';
import { isBridgeDepositTx } from '../../../../util/bridge/money-operations';
import Engine from '../../../../core/Engine';
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import { useTransactionPayIsMaxAmount } from '../../../Views/confirmations/hooks/pay/useTransactionPayData';
import { getMoneyAccountDepositAtomic } from '../utils/moneyAccountDepositAtomic';
import { useMoneyAccountDepositAtomic } from './useMoneyAccountDepositAtomic';

jest.mock('../../../../core/Engine', () => ({
  context: {
    TransactionPayController: {
      setTransactionConfig: jest.fn(),
    },
  },
}));
jest.mock(
  '../../../Views/confirmations/hooks/pay/useTransactionPayData',
  () => ({
    useTransactionPayIsMaxAmount: jest.fn(),
  }),
);
jest.mock('../utils/moneyAccountDepositAtomic');
jest.mock('../../../../util/bridge/money-operations');

const setTransactionConfigMock = jest.mocked(
  Engine.context.TransactionPayController.setTransactionConfig,
);
const useIsMaxAmountMock = jest.mocked(useTransactionPayIsMaxAmount);
const getDepositAtomicMock = jest.mocked(getMoneyAccountDepositAtomic);

const depositTx = {
  id: 'tx-1',
  chainId: '0x8f' as Hex,
  type: TransactionType.moneyAccountDeposit,
  txParams: { from: '0x1', to: '0x2' },
} as TransactionMeta;

beforeEach(() => {
  jest.clearAllMocks();
  useIsMaxAmountMock.mockReturnValue(false);
  getDepositAtomicMock.mockReturnValue(undefined);
});

describe('useMoneyAccountDepositAtomic', () => {
  it('does not touch config for non-deposit transactions', () => {
    const withdrawTx = {
      ...depositTx,
      type: TransactionType.perpsWithdraw,
    } as TransactionMeta;
    const { result } = renderHookWithProvider(() =>
      useMoneyAccountDepositAtomic({ transactionMeta: withdrawTx }),
    );

    const config: { atomic?: boolean } = { atomic: false };
    result.current(config, true);

    expect(setTransactionConfigMock).not.toHaveBeenCalled();
    expect(config.atomic).toBe(false);
  });

  const seededState = {
    engine: {
      backgroundState: {
        TransactionPayController: {
          transactionData: { [depositTx.id]: { atomic: false } },
        },
      },
    },
  };

  it('clears a pre-seeded hint when the deposit is no longer a candidate at mount', () => {
    renderHookWithProvider(
      () => useMoneyAccountDepositAtomic({ transactionMeta: depositTx }),
      { state: seededState },
    );

    const config = { atomic: false };
    expect(setTransactionConfigMock).toHaveBeenCalledTimes(1);
    setTransactionConfigMock.mock.calls[0][1](config);
    expect(config.atomic).toBeUndefined();
  });

  it('keeps a non-EVM source non-atomic on mount and on Max changes', () => {
    const { result } = renderHookWithProvider(
      () =>
        useMoneyAccountDepositAtomic({
          isNonEvmSource: true,
          transactionMeta: depositTx,
        }),
      { state: seededState },
    );

    expect(setTransactionConfigMock).not.toHaveBeenCalled();

    const maxConfig: { atomic?: boolean } = {};
    result.current(maxConfig, true);
    expect(maxConfig.atomic).toBe(false);

    const nonMaxConfig: { atomic?: boolean } = {};
    result.current(nonMaxConfig, false);
    expect(nonMaxConfig.atomic).toBe(false);
  });

  it('preserves bridge-managed atomic config on mount and on Max changes', () => {
    jest.mocked(isBridgeDepositTx).mockReturnValueOnce(true);
    const transactionMeta = { ...depositTx, batchId: '0x123' as Hex };
    const { result } = renderHookWithProvider(
      () => useMoneyAccountDepositAtomic({ transactionMeta }),
      { state: seededState },
    );

    const config = { atomic: false };
    result.current(config, true);
    expect(config.atomic).toBe(false);
    expect(setTransactionConfigMock).not.toHaveBeenCalled();
  });

  it('clears atomic back to undefined when premium candidacy flips false mid-screen', async () => {
    let isCandidate = true;
    getDepositAtomicMock.mockImplementation(({ isMaxAmount }) =>
      !isMaxAmount && isCandidate ? false : undefined,
    );

    const { rerender, store } = renderHookWithProvider(() =>
      useMoneyAccountDepositAtomic({ transactionMeta: depositTx }),
    );

    const initialConfig: { atomic?: boolean } = {};
    setTransactionConfigMock.mock.calls.forEach((call) =>
      call[1](initialConfig),
    );
    expect(initialConfig.atomic).toBe(false);

    setTransactionConfigMock.mockClear();
    isCandidate = false;
    const nextState = merge({}, store.getState(), seededState);
    await act(async () => {
      store.replaceReducer(() => nextState);
      rerender({});
    });

    expect(setTransactionConfigMock).toHaveBeenCalledTimes(1);
    const updatedConfig: { atomic?: boolean } = { atomic: false };
    setTransactionConfigMock.mock.calls[0][1](updatedConfig);
    expect(updatedConfig.atomic).toBeUndefined();
  });
});
