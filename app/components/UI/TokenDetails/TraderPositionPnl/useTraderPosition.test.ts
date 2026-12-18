import { act, renderHook, waitFor } from '@testing-library/react-native';
import { queryClient, request, wrapper } from './__mocks__/positionQuery.mock';
import { useIsFocused } from '@react-navigation/native';
import { createDeferredPromise } from '@metamask/utils';
import { positionByIdOptions } from '#app/core/Social';
import {
  resetSocialSession,
  createPosition,
  jsonResponse,
} from '#app/core/Social/testUtils';
import {
  TRADER_POSITION_POLL_INTERVAL_MS,
  useTraderPosition,
} from './useTraderPosition';

const position = createPosition();
const { positionId } = position;

describe('Token Details useTraderPosition', () => {
  it('shares an in-flight read with fetchQuery without replacing enriched trades in cache', async () => {
    const pending = createDeferredPromise<Response>();
    const options = positionByIdOptions(positionId);
    request.mockReturnValue(pending.promise);

    const { result } = renderHook(() => useTraderPosition(positionId), {
      wrapper,
    });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    const otherReader = queryClient.fetchQuery(options);
    pending.resolve(jsonResponse(position));

    await expect(otherReader).resolves.toEqual(position);
    await waitFor(() =>
      expect(result.current.position?.trades).toEqual([
        { timestamp: position.trades[0].timestamp },
      ]),
    );
    expect(result.current.position?.pnlValueUsd).toBe(position.pnlValueUsd);
    expect(queryClient.getQueryData(options.queryKey)).toEqual(position);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    [undefined, true],
    [positionId, false],
  ] as const)(
    'skips even manual reads for id %s with ready=%s',
    async (id, ready) => {
      if (!ready) {
        resetSocialSession();
      }

      const { result } = renderHook(() => useTraderPosition(id), { wrapper });
      await act(async () => result.current.refetch());

      expect(result.current.position).toBeNull();
      expect(result.current.isLoading).toBe(false);
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('polls every 30 seconds only while focused', async () => {
    request.mockImplementation(async () => jsonResponse(position));
    const { result, rerender } = renderHook(
      () => useTraderPosition(positionId),
      { wrapper },
    );
    await waitFor(() => expect(result.current.position).not.toBeNull());

    await act(async () =>
      jest.advanceTimersByTimeAsync(TRADER_POSITION_POLL_INTERVAL_MS),
    );
    jest.mocked(useIsFocused).mockReturnValue(false);
    rerender({});
    await act(async () =>
      jest.advanceTimersByTimeAsync(TRADER_POSITION_POLL_INTERVAL_MS),
    );

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('treats a missing position as empty', async () => {
    request.mockResolvedValue(jsonResponse(null, 404));

    const { result } = renderHook(() => useTraderPosition(positionId), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.position).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it.each([
    { positionId },
    { ...position, isOpen: 'yes' },
    { ...position, perpPositionType: 'both' },
    { ...position, currentValueUSD: '42' },
    { ...position, trades: {} },
    { ...position, trades: [null] },
    { ...position, trades: [{ timestamp: 'soon' }] },
  ])(
    'rejects malformed PnL inputs only in this observer (case %#)',
    async (body) => {
      request.mockResolvedValue(jsonResponse(body));

      const { result } = renderHook(() => useTraderPosition(positionId), {
        wrapper,
      });

      await waitFor(() =>
        expect(result.current.error).toBe(
          'Social position response was malformed',
        ),
      );
      expect(result.current.position).toBeNull();
      expect(
        queryClient.getQueryData(positionByIdOptions(positionId).queryKey),
      ).toEqual(body);
    },
  );

  it('hides cached data when a manual refresh loses access', async () => {
    queryClient.setQueryData(
      positionByIdOptions(positionId).queryKey,
      position,
    );
    request.mockResolvedValue(jsonResponse(null, 401));
    const { result } = renderHook(() => useTraderPosition(positionId), {
      wrapper,
    });

    await act(async () => result.current.refetch());

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.position).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
