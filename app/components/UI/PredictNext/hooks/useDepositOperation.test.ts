import { act, renderHook } from '@testing-library/react-native';
import { useIsFocused } from '@react-navigation/native';
import Engine from '../../../../core/Engine';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
  PredictVenueId,
} from '../types';
import { useDepositOperation } from './useDepositOperation';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
      call: jest.fn(),
    },
  },
}));

const REPORTED = 'PredictFundingService:depositStatusReported';
const REFRESH = 'PredictFundingService:refreshDepositStatus';
const GET = 'PredictFundingService:getDeposit';
const ACKNOWLEDGE = 'PredictFundingService:acknowledgeDepositNotice';
const KALSHI = 'kalshi' as PredictVenueId;
const POLYMARKET = 'polymarket' as PredictVenueId;
const ADDRESS = '0x1111111111111111111111111111111111111111' as PredictHex;

const makeDeposit = (
  overrides: Partial<PredictDepositOperation> = {},
): PredictDepositOperation => ({
  operationId: 'op-1' as PredictEntityId,
  status: 'processing',
  amount: '25.00' as PredictAmount,
  chainId: 8453,
  tokenContract: ADDRESS,
  depositAddress: ADDRESS,
  planExpiresAt: null,
  txHash: null,
  createdAt: '2026-12-10T10:00:00.000Z' as PredictTimestamp,
  next: null,
  ...overrides,
});

const messenger = Engine.controllerMessenger as unknown as {
  subscribe: jest.Mock;
  unsubscribe: jest.Mock;
  call: jest.Mock;
};

/** The listener the hook gave the messenger for `depositStatusReported`. */
const reportedListener = (): ((payload: unknown) => void) => {
  const call = messenger.subscribe.mock.calls.find(
    ([event]) => event === REPORTED,
  );
  if (!call) {
    throw new Error('the hook did not subscribe to depositStatusReported');
  }
  return call[1];
};

const refreshCalls = (): unknown[][] =>
  messenger.call.mock.calls.filter(([action]) => action === REFRESH);

describe('useDepositOperation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useIsFocused).mockReturnValue(true);
    // The one-time read stays pending unless a test answers it.
    messenger.call.mockImplementation(async (action: string) =>
      action === GET ? new Promise(() => undefined) : undefined,
    );
  });

  const answerRead = (read: Promise<PredictDepositOperation>): void => {
    messenger.call.mockImplementation(async (action: string) =>
      action === GET ? read : undefined,
    );
  };

  it('starts from the submitted deposit', () => {
    const submitted = makeDeposit();

    const { result } = renderHook(() => useDepositOperation(KALSHI, submitted));

    expect(result.current).toEqual(submitted);
  });

  it('follows each status the service reports for the same operation', () => {
    const { result } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit()),
    );

    act(() => {
      reportedListener()({
        venueId: KALSHI,
        deposit: makeDeposit({ status: 'under_review' }),
      });
    });
    expect(result.current.status).toBe('under_review');

    act(() => {
      reportedListener()({
        venueId: KALSHI,
        deposit: makeDeposit({ status: 'completed' }),
      });
    });
    expect(result.current.status).toBe('completed');
  });

  it('ignores reports for another operation or another venue', () => {
    const { result } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit()),
    );

    act(() => {
      reportedListener()({
        venueId: KALSHI,
        deposit: makeDeposit({
          operationId: 'op-2' as PredictEntityId,
          status: 'completed',
        }),
      });
      reportedListener()({
        venueId: POLYMARKET,
        deposit: makeDeposit({ status: 'failed' }),
      });
    });

    expect(result.current.status).toBe('processing');
    expect(result.current.operationId).toBe('op-1');
  });

  it('unsubscribes the same listener on unmount', () => {
    const { unmount } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit()),
    );
    const listener = reportedListener();

    unmount();

    expect(messenger.unsubscribe).toHaveBeenCalledWith(REPORTED, listener);
  });

  it('asks the service to read open deposits again while open and focused', () => {
    renderHook(() => useDepositOperation(KALSHI, makeDeposit()));

    expect(refreshCalls()).toEqual([[REFRESH, KALSHI]]);
  });

  it('does not ask again while the screen is not focused', () => {
    jest.mocked(useIsFocused).mockReturnValue(false);

    const { rerender } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit()),
    );
    expect(refreshCalls()).toHaveLength(0);

    jest.mocked(useIsFocused).mockReturnValue(true);
    rerender({});

    expect(refreshCalls()).toHaveLength(1);
  });

  it('stops asking once the deposit is final and asks again if it reopens', () => {
    const { result } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit()),
    );
    expect(refreshCalls()).toHaveLength(1);

    act(() => {
      reportedListener()({
        venueId: KALSHI,
        deposit: makeDeposit({ status: 'completed' }),
      });
    });
    expect(result.current.status).toBe('completed');
    expect(refreshCalls()).toHaveLength(1);

    act(() => {
      reportedListener()({
        venueId: KALSHI,
        deposit: makeDeposit({ status: 'under_review' }),
      });
    });
    expect(refreshCalls()).toHaveLength(2);
  });

  it('reads the operation once after subscribing to catch a status reported before it', async () => {
    answerRead(Promise.resolve(makeDeposit({ status: 'completed' })));

    const { result } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit()),
    );
    await act(async () => undefined);

    expect(messenger.call).toHaveBeenCalledWith(GET, KALSHI, 'op-1');
    expect(
      messenger.call.mock.calls.filter(([action]) => action === GET),
    ).toHaveLength(1);
    expect(result.current.status).toBe('completed');
  });

  it('ignores the read once unmounted, and a failed read', async () => {
    let resolveRead: (deposit: PredictDepositOperation) => void = () =>
      undefined;
    answerRead(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );
    const { result, unmount } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit()),
    );
    unmount();
    await act(async () => resolveRead(makeDeposit({ status: 'completed' })));
    expect(result.current.status).toBe('processing');

    answerRead(Promise.reject(new Error('offline')));
    const second = renderHook(() => useDepositOperation(KALSHI, makeDeposit()));
    await act(async () => undefined);
    expect(second.result.current.status).toBe('processing');
  });

  it('does not read a deposit that is already final', () => {
    renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit({ status: 'completed' })),
    );

    expect(messenger.call).not.toHaveBeenCalledWith(GET, KALSHI, 'op-1');
  });

  it('keeps a reported status when the earlier read answers late with an older one', async () => {
    let resolveRead: (deposit: PredictDepositOperation) => void = () =>
      undefined;
    answerRead(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );
    const { result } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit()),
    );

    act(() => {
      reportedListener()({
        venueId: KALSHI,
        deposit: makeDeposit({ status: 'completed' }),
      });
    });
    await act(async () => resolveRead(makeDeposit({ status: 'processing' })));

    expect(result.current.status).toBe('completed');
  });

  it('starts over from the new submitted deposit when the operation changes', () => {
    const { result, rerender } = renderHook(
      ({ initial }: { initial: PredictDepositOperation }) =>
        useDepositOperation(KALSHI, initial),
      { initialProps: { initial: makeDeposit() } },
    );
    act(() => {
      reportedListener()({
        venueId: KALSHI,
        deposit: makeDeposit({ status: 'completed' }),
      });
    });
    expect(result.current.status).toBe('completed');

    const next = makeDeposit({ operationId: 'op-2' as PredictEntityId });
    rerender({ initial: next });

    expect(result.current).toEqual(next);
    expect(messenger.call).toHaveBeenCalledWith(GET, KALSHI, 'op-2');
  });

  it.each(['failed', 'cancelled'] as const)(
    'acknowledges a %s notice once the focused screen shows it',
    (status) => {
      renderHook(() => useDepositOperation(KALSHI, makeDeposit()));
      expect(messenger.call).not.toHaveBeenCalledWith(
        ACKNOWLEDGE,
        expect.anything(),
        expect.anything(),
      );

      act(() => {
        reportedListener()({
          venueId: KALSHI,
          deposit: makeDeposit({ status }),
        });
      });

      expect(messenger.call).toHaveBeenCalledWith(ACKNOWLEDGE, KALSHI, 'op-1');
    },
  );

  it('waits for focus before acknowledging, and leaves other outcomes alone', () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    const { rerender } = renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit({ status: 'failed' })),
    );
    expect(messenger.call).not.toHaveBeenCalledWith(
      ACKNOWLEDGE,
      KALSHI,
      'op-1',
    );

    jest.mocked(useIsFocused).mockReturnValue(true);
    rerender({});
    expect(messenger.call).toHaveBeenCalledWith(ACKNOWLEDGE, KALSHI, 'op-1');

    jest.clearAllMocks();
    renderHook(() =>
      useDepositOperation(KALSHI, makeDeposit({ status: 'completed' })),
    );
    expect(messenger.call).not.toHaveBeenCalledWith(
      ACKNOWLEDGE,
      expect.anything(),
      expect.anything(),
    );
  });
});
