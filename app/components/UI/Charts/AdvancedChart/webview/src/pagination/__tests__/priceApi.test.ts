/**
 * @jest-environment jsdom
 */
import { fetchOlderBarsFromPriceApi, OHLCV_BASE_URL } from '../priceApi';
import { requestOhlcvPageFromRN } from '../ohlcvProxy';
import {
  __resetStateForTests,
  bumpOhlcvGeneration,
  getOhlcvData,
  setOhlcvPagination,
} from '../../core/state';

jest.mock('../ohlcvProxy', () => ({
  requestOhlcvPageFromRN: jest.fn(),
}));

const mockRequestPage = jest.mocked(requestOhlcvPageFromRN);

interface MockBridge {
  postMessage: jest.Mock<void, [string]>;
}

const installRNBridge = (): MockBridge => {
  const bridge: MockBridge = { postMessage: jest.fn() };
  (
    window as unknown as { ReactNativeWebView?: MockBridge }
  ).ReactNativeWebView = bridge;
  return bridge;
};

const mockPageOk = (body: unknown): void => {
  mockRequestPage.mockResolvedValue({ status: 200, body });
};

describe('pagination/priceApi', () => {
  beforeEach(() => {
    __resetStateForTests();
    mockRequestPage.mockReset();
    delete (window as unknown as { ReactNativeWebView?: unknown })
      .ReactNativeWebView;
  });

  it('returns noData when there is no cursor', async () => {
    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });
    expect(result).toEqual({ olderBars: [], noData: true });
    expect(mockRequestPage).not.toHaveBeenCalled();
  });

  it('returns noData when hasMore is false', async () => {
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: false,
      assetId: 'eip155:1/slip44:60',
      vsCurrency: 'usd',
    });
    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });
    expect(result).toEqual({ olderBars: [], noData: true });
  });

  it('requests older bars through RN and merges them into state', async () => {
    setOhlcvPagination({
      nextCursor: 'abc=',
      hasMore: true,
      assetId: 'eip155:1/slip44:60',
      vsCurrency: 'usd',
    });
    mockPageOk({
      data: [
        { timestamp: 50, open: 1, high: 2, low: 0.5, close: 1.5, volume: 100 },
        { timestamp: 80, open: 2, high: 3, low: 1.5, close: 2.5, volume: 200 },
      ],
      nextCursor: 'def=',
      hasNext: true,
    });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });

    expect(mockRequestPage).toHaveBeenCalledWith(
      `${OHLCV_BASE_URL}/eip155:1/slip44:60?nextCursor=abc%3D&vsCurrency=usd`,
    );
    expect(result.olderBars).toHaveLength(2);
    expect(result.noData).toBe(false);
    expect(getOhlcvData()).toHaveLength(2);
  });

  it('drops the response when generation changes mid-flight', async () => {
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: 'usd',
    });
    mockRequestPage.mockImplementation(async () => {
      bumpOhlcvGeneration();
      return {
        status: 200,
        body: { data: [], nextCursor: null, hasNext: false },
      };
    });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });
    expect(result).toEqual({ olderBars: [], noData: true });
  });

  it('reports request failures to RN and returns noData', async () => {
    const bridge = installRNBridge();
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: null,
    });
    mockRequestPage.mockRejectedValue(new Error('offline'));

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });
    expect(result).toEqual({ olderBars: [], noData: true });
    expect(bridge.postMessage).toHaveBeenCalledWith(
      expect.stringContaining('"message":"offline"'),
    );
  });

  it('returns noData silently when generation is stale on a request failure', async () => {
    const bridge = installRNBridge();
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: 'usd',
    });
    mockRequestPage.mockImplementation(async () => {
      bumpOhlcvGeneration();
      throw new Error('offline');
    });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });

    expect(result).toEqual({ olderBars: [], noData: true });
    expect(bridge.postMessage).not.toHaveBeenCalled();
  });

  it('only returns bars strictly older than oldestAtDefer', async () => {
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: 'usd',
    });
    mockPageOk({
      data: [
        { timestamp: 50, open: 1, high: 1, low: 1, close: 1 },
        { timestamp: 150, open: 1, high: 1, low: 1, close: 1 },
      ],
      nextCursor: null,
      hasNext: false,
    });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });
    expect(result.olderBars).toHaveLength(1);
    expect(result.olderBars[0].time).toBe(50);
  });

  it('reports HTTP non-ok response to RN and returns noData', async () => {
    const bridge = installRNBridge();
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: 'usd',
    });
    mockRequestPage.mockResolvedValue({ status: 429, body: undefined });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });

    expect(result).toEqual({ olderBars: [], noData: true });
    expect(bridge.postMessage).toHaveBeenCalledWith(
      expect.stringContaining('"message":"OHLCV API error: 429"'),
    );
  });

  it('returns noData silently when generation is stale on HTTP error', async () => {
    const bridge = installRNBridge();
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: 'usd',
    });
    mockRequestPage.mockImplementation(async () => {
      bumpOhlcvGeneration();
      return { status: 500, body: undefined };
    });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });

    expect(result).toEqual({ olderBars: [], noData: true });
    expect(bridge.postMessage).not.toHaveBeenCalled();
  });

  it('reports invalid payload when data is not an array', async () => {
    const bridge = installRNBridge();
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: 'usd',
    });
    mockPageOk({
      data: 'not-an-array',
      nextCursor: null,
      hasNext: false,
    });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });

    expect(result).toEqual({ olderBars: [], noData: true });
    expect(bridge.postMessage).toHaveBeenCalledWith(
      expect.stringContaining(
        '"message":"OHLCV API response: invalid payload"',
      ),
    );
  });

  it('reports invalid payload when the body is missing', async () => {
    const bridge = installRNBridge();
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: 'usd',
    });
    mockRequestPage.mockResolvedValue({ status: 200, body: undefined });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });

    expect(result).toEqual({ olderBars: [], noData: true });
    expect(bridge.postMessage).toHaveBeenCalledWith(
      expect.stringContaining(
        '"message":"OHLCV API response: invalid payload"',
      ),
    );
  });

  it('omits vsCurrency param from URL when vsCurrency is null', async () => {
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'eip155:1/slip44:60',
      vsCurrency: null,
    });
    mockPageOk({ data: [], nextCursor: null, hasNext: false });

    await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });

    const calledUrl = mockRequestPage.mock.calls[0][0];
    expect(calledUrl).toBe(
      `${OHLCV_BASE_URL}/eip155:1/slip44:60?nextCursor=abc`,
    );
    expect(calledUrl).not.toContain('vsCurrency');
  });

  it('does not prepend or notify when response yields zero bars', async () => {
    setOhlcvPagination({
      nextCursor: 'abc',
      hasMore: true,
      assetId: 'a',
      vsCurrency: 'usd',
    });
    mockPageOk({ data: [], nextCursor: null, hasNext: false });

    const result = await fetchOlderBarsFromPriceApi({ oldestAtDefer: 100 });

    expect(result).toEqual({ olderBars: [], noData: true });
    expect(getOhlcvData()).toHaveLength(0);
  });
});
