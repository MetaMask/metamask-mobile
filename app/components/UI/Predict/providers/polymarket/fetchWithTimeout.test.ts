import {
  fetchWithTimeout,
  PolymarketRequestCancelledError,
  PolymarketRequestTimeoutError,
  POLYMARKET_REQUEST_TIMEOUT_MS,
} from './fetchWithTimeout';
import {
  isPolymarketEdgeBlocked,
  setPolymarketUnavailable,
  setPredictWalletLocked,
  beginPolymarketSession,
  PolymarketUnavailableError,
  PolymarketEdgeBlockedError,
  resetPolymarketEdgeBlockedForTesting,
} from './edgeBlock';

const mockFetch = jest.fn();
global.fetch = mockFetch;

describe('fetchWithTimeout', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockFetch.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
    resetPolymarketEdgeBlockedForTesting();
  });

  it('only allows the recovery probe and non-Polymarket hosts during an outage', async () => {
    setPolymarketUnavailable(true);
    jest.advanceTimersByTime(30 * 60_000);
    mockFetch.mockResolvedValue({ ok: true, status: 200 });
    for (const url of [
      'https://data-api.polymarket.com/positions',
      'https://gamma-api.polymarket.com/public-search',
      'https://clob.polymarket.com/prices',
      'https://polymarket.com/api/homepage/carousel',
    ]) {
      await expect(fetchWithTimeout(url)).rejects.toBeInstanceOf(
        PolymarketUnavailableError,
      );
    }
    expect(mockFetch).not.toHaveBeenCalled();
    await fetchWithTimeout('https://predict.api.cx.metamask.io');
    await fetchWithTimeout('https://polymarket.com/api/geoblock');
    expect(mockFetch).toHaveBeenCalledTimes(2);
    setPolymarketUnavailable(false);
    await fetchWithTimeout('https://data-api.polymarket.com/positions');
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('waits for the first probe before sending a concurrent read', async () => {
    beginPolymarketSession();
    mockFetch.mockResolvedValue({ ok: true, status: 200 });
    const positions = fetchWithTimeout(
      'https://data-api.polymarket.com/positions',
    );
    expect(mockFetch).not.toHaveBeenCalled();
    await fetchWithTimeout('https://polymarket.com/api/geoblock');
    setPolymarketUnavailable(false);
    await positions;
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('blocks even the recovery probe while locked', async () => {
    setPredictWalletLocked(true);
    await expect(
      fetchWithTimeout('https://polymarket.com/api/geoblock'),
    ).rejects.toBeInstanceOf(PolymarketUnavailableError);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('uses a caller-provided timeout', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    mockFetch.mockImplementation(
      async (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(abortError));
        }),
    );

    const request = fetchWithTimeout(
      'https://example.com',
      {},
      {
        timeoutMs: 5_000,
      },
    );
    jest.advanceTimersByTime(5_000);

    await expect(request).rejects.toMatchObject({
      name: PolymarketRequestTimeoutError.name,
    });
  });

  it('throws a typed edge block for a 451 and latches the session flag', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 451 });

    await expect(
      fetchWithTimeout('https://clob.polymarket.com/prices'),
    ).rejects.toBeInstanceOf(PolymarketEdgeBlockedError);
    expect(isPolymarketEdgeBlocked()).toBe(true);
  });

  it('throws a typed edge block for a 403 carrying error code 1026', async () => {
    const text = jest.fn().mockResolvedValue('error code: 1026');
    mockFetch.mockResolvedValue({
      ok: false,
      status: 403,
      clone: () => ({ text }),
    });

    await expect(
      fetchWithTimeout('https://gamma-api.polymarket.com/markets'),
    ).rejects.toMatchObject({
      name: 'PolymarketEdgeBlockedError',
      status: 403,
    });
  });

  it('returns other 403 responses to the caller unchanged', async () => {
    const response = {
      ok: false,
      status: 403,
      clone: () => ({ text: jest.fn().mockResolvedValue('Forbidden') }),
    } as unknown as Response;
    mockFetch.mockResolvedValue(response);

    await expect(
      fetchWithTimeout('https://clob.polymarket.com/prices'),
    ).resolves.toBe(response);
    expect(isPolymarketEdgeBlocked()).toBe(false);
  });

  it('does not read a large 403 body to look for the edge code', async () => {
    const text = jest.fn().mockResolvedValue('error code: 1026');
    const response = {
      ok: false,
      status: 403,
      headers: { get: () => String(1024 * 1024) },
      clone: () => ({ text }),
    } as unknown as Response;
    mockFetch.mockResolvedValue(response);

    await expect(
      fetchWithTimeout('https://clob.polymarket.com/prices'),
    ).resolves.toBe(response);

    expect(text).not.toHaveBeenCalled();
    expect(isPolymarketEdgeBlocked()).toBe(false);
  });

  it('still detects the edge code on a 403 within the size guard', async () => {
    const text = jest.fn().mockResolvedValue('error code: 1026');
    const response = {
      ok: false,
      status: 403,
      headers: { get: () => '24' },
      clone: () => ({ text }),
    } as unknown as Response;
    mockFetch.mockResolvedValue(response);

    await expect(
      fetchWithTimeout('https://polymarket.com/api/geoblock'),
    ).rejects.toThrow(PolymarketEdgeBlockedError);

    expect(text).toHaveBeenCalledTimes(1);
    expect(isPolymarketEdgeBlocked()).toBe(true);
  });

  it('does not latch Polymarket edge block on non-Polymarket hosts such as MetaMask relayer', async () => {
    const relayer451 = { ok: false, status: 451 } as Response;
    mockFetch.mockResolvedValueOnce(relayer451);

    await expect(
      fetchWithTimeout('https://predict.api.cx.metamask.io/order'),
    ).resolves.toBe(relayer451);
    expect(isPolymarketEdgeBlocked()).toBe(false);

    const text = jest.fn().mockResolvedValue('error code: 1026');
    const relayer403 = {
      ok: false,
      status: 403,
      clone: () => ({ text }),
    } as unknown as Response;
    mockFetch.mockResolvedValueOnce(relayer403);

    await expect(
      fetchWithTimeout('https://predict.api.cx.metamask.io/transaction'),
    ).resolves.toBe(relayer403);
    expect(text).not.toHaveBeenCalled();
    expect(isPolymarketEdgeBlocked()).toBe(false);
  });

  it('classifies the internal Polymarket timeout', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    mockFetch.mockImplementation(
      async (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(abortError));
        }),
    );

    const request = fetchWithTimeout('https://example.com');
    jest.advanceTimersByTime(POLYMARKET_REQUEST_TIMEOUT_MS);

    expect(POLYMARKET_REQUEST_TIMEOUT_MS).toBe(35_000);
    await expect(request).rejects.toMatchObject({
      name: PolymarketRequestTimeoutError.name,
      cause: abortError,
    });
  });

  it('passes request options and an abort signal to fetch', async () => {
    const response = { ok: true } as Response;
    mockFetch.mockResolvedValue(response);

    const result = await fetchWithTimeout('https://example.com', {
      method: 'POST',
      body: 'payload',
    });

    expect(result).toBe(response);
    expect(mockFetch).toHaveBeenCalledWith('https://example.com', {
      method: 'POST',
      body: 'payload',
      signal: expect.any(AbortSignal),
    });
  });

  it('classifies caller cancellation separately from timeout', async () => {
    const callerController = new AbortController();
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    mockFetch.mockImplementation(
      async (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(abortError));
        }),
    );
    const request = fetchWithTimeout('https://example.com', {
      signal: callerController.signal,
    });

    callerController.abort();

    await expect(request).rejects.toMatchObject({
      name: PolymarketRequestCancelledError.name,
      cause: abortError,
    });
  });

  it('passes an aborted caller signal to fetch', async () => {
    const callerController = new AbortController();
    callerController.abort();
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    mockFetch.mockRejectedValue(abortError);

    await expect(
      fetchWithTimeout('https://example.com', {
        signal: callerController.signal,
      }),
    ).rejects.toMatchObject({
      name: PolymarketRequestCancelledError.name,
      cause: abortError,
    });

    const requestInit = mockFetch.mock.calls[0][1] as RequestInit;
    expect(requestInit.signal?.aborted).toBe(true);
  });

  it('preserves native fetch aborts not owned by the wrapper or caller', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    mockFetch.mockRejectedValue(abortError);

    await expect(fetchWithTimeout('https://example.com')).rejects.toBe(
      abortError,
    );
  });
});
