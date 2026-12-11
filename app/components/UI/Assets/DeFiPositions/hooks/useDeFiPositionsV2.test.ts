import type {
  DeFiPositionsByAccount,
  DeFiProtocolPositionGroup,
} from '@metamask/assets-controllers';
import { EthAccountType } from '@metamask/keyring-api';
import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import Engine from '../../../../../core/Engine';
import { getSelectedCurrency } from '../../../../../selectors/assets/assets-controller';
import { selectDeFiPositionsV2State } from '../../../../../selectors/defiPositionsControllerV2';
import { selectIsUnlocked } from '../../../../../selectors/keyringController';
import {
  selectSelectedAccountGroupId,
  selectSelectedAccountGroupInternalAccounts,
} from '../../../../../selectors/multichainAccounts/accountTreeController';
import { useDeFiPositionsV2 } from './useDeFiPositionsV2';

let mockPositions: DeFiPositionsByAccount;
let mockCurrency: string;
let mockGroupId: string;
let mockUnlocked: boolean;
const mockAccounts = [{ id: 'account-1', type: EthAccountType.Eoa }];

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../../core/Engine', () => ({
  context: {
    AccountTreeController: {
      state: {
        get selectedAccountGroup() {
          return mockGroupId;
        },
      },
      getAccountsFromSelectedAccountGroup: () => mockAccounts,
    },
    AssetsController: {
      state: {
        get selectedCurrency() {
          return mockCurrency;
        },
      },
    },
    DeFiPositionsControllerV2: {
      fetchDeFiPositions: jest.fn(),
      state: {
        get allDeFiPositionsV2() {
          return mockPositions;
        },
      },
    },
  },
}));

const mockFetch = jest.mocked(
  Engine.context.DeFiPositionsControllerV2.fetchDeFiPositions,
);
const position = (marketValue: number): DeFiProtocolPositionGroup => ({
  protocolId: 'aave',
  productName: 'Aave',
  protocolIconUrl: '',
  chainId: 'eip155:1',
  marketValue,
  iconGroup: [],
  sections: [],
});
const setPositions = (...positions: DeFiProtocolPositionGroup[]) => {
  mockPositions = { 'account-1': positions };
};

const flushFetch = async () => {
  await act(async () => undefined);
};

const renderPositions = (visible = true) =>
  renderHook(
    ({ isVisible }) => useDeFiPositionsV2({ enabled: true, isVisible }),
    { initialProps: { isVisible: visible } },
  );

describe('useDeFiPositionsV2', () => {
  beforeEach(() => {
    mockCurrency = 'usd';
    mockGroupId = 'group-1';
    mockUnlocked = true;
    mockPositions = {};
    mockFetch.mockReset().mockImplementation(async () => setPositions());
    jest.mocked(useSelector).mockImplementation((selector) => {
      if (selector === getSelectedCurrency) return mockCurrency;
      if (selector === selectSelectedAccountGroupId) return mockGroupId;
      if (selector === selectSelectedAccountGroupInternalAccounts)
        return mockAccounts;
      if (selector === selectDeFiPositionsV2State) return mockPositions;
      if (selector === selectIsUnlocked) return mockUnlocked;
      return undefined;
    });
    globalThis.requestIdleCallback = (callback) => {
      callback({ didTimeout: false, timeRemaining: () => 1 });
      return 0;
    };
    globalThis.cancelIdleCallback = jest.fn();
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'requestIdleCallback');
    Reflect.deleteProperty(globalThis, 'cancelIdleCallback');
  });

  it.each(['disabled', 'not visible', 'locked'])(
    'does not fetch when %s',
    async (gate) => {
      mockUnlocked = gate !== 'locked';
      renderHook(() =>
        useDeFiPositionsV2({
          enabled: gate !== 'disabled',
          isVisible: gate !== 'not visible',
        }),
      );

      await flushFetch();

      expect(mockFetch).not.toHaveBeenCalled();
    },
  );

  it('recognizes a written empty snapshot as verified', async () => {
    const { result } = renderPositions();

    await flushFetch();

    expect(result.current).toMatchObject({
      hasFetched: true,
      hasVerifiedPositions: true,
      positions: [],
      isError: false,
    });
  });

  it.each(['no write', 'rejection'])(
    'does not credit a USD snapshot on an unsuccessful EUR fetch (%s)',
    async (failure) => {
      mockFetch.mockImplementationOnce(async () => setPositions(position(100)));
      const { result, rerender } = renderPositions();
      await flushFetch();
      expect(result.current.hasVerifiedPositions).toBe(true);
      if (failure === 'rejection') {
        mockFetch.mockRejectedValueOnce(new Error('offline'));
      } else {
        mockFetch.mockResolvedValueOnce(undefined);
      }
      mockCurrency = 'eur';

      rerender({ isVisible: true });
      await flushFetch();

      expect(result.current).toMatchObject({
        isError: true,
        hasFetched: true,
        hasVerifiedPositions: false,
        positions: [expect.objectContaining({ marketValue: 100 })],
      });
    },
  );

  it('waits for an older currency fetch before starting the latest currency across surfaces', async () => {
    // The app's ES2022 library target does not include Promise.withResolvers.
    let resolveUsd: (() => void) | undefined;
    const usd = new Promise<void>((resolve) => {
      resolveUsd = () => resolve();
    });
    mockFetch.mockImplementationOnce(async () => {
      await usd;
      setPositions(position(100));
    });
    mockFetch.mockImplementationOnce(async () => setPositions(position(90)));
    const home = renderPositions();
    await flushFetch();
    mockCurrency = 'eur';
    home.rerender({ isVisible: false });
    const fullList = renderPositions();

    await flushFetch();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(fullList.result.current.hasVerifiedPositions).toBe(false);
    await act(async () => {
      resolveUsd?.();
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(fullList.result.current).toMatchObject({
      hasVerifiedPositions: true,
      positions: [expect.objectContaining({ marketValue: 90 })],
    });
  });

  it('withholds values for a replacement snapshot not observed by Mobile', async () => {
    mockFetch.mockImplementationOnce(async () => setPositions(position(100)));
    const { result, rerender } = renderPositions();
    await flushFetch();
    expect(result.current.hasVerifiedPositions).toBe(true);

    setPositions(position(90));
    rerender({ isVisible: true });

    expect(result.current.hasVerifiedPositions).toBe(false);
  });

  it('retains a verified same-currency snapshot after a refresh without a write', async () => {
    mockFetch.mockImplementationOnce(async () => setPositions(position(100)));
    const { result } = renderPositions(false);
    await act(async () => {
      await result.current.refresh();
    });
    mockFetch.mockResolvedValueOnce(undefined);

    await act(async () => {
      await result.current.refresh();
    });

    expect(mockFetch).toHaveBeenLastCalledWith({ forceRefresh: true });
    expect(result.current).toMatchObject({
      isError: true,
      hasVerifiedPositions: true,
    });
  });

  it('uses a verified snapshot when revisiting the same accounts', async () => {
    const { rerender } = renderPositions();
    await flushFetch();

    rerender({ isVisible: false });
    rerender({ isVisible: true });
    await flushFetch();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockGroupId = 'group-2';
    rerender({ isVisible: true });
    await flushFetch();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
