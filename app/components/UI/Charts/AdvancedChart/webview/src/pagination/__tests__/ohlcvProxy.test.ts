/**
 * @jest-environment jsdom
 */
import {
  OHLCV_PAGE_TIMEOUT_MS,
  __resetOhlcvPageProxyForTests,
  handleFetchOhlcvPageResponse,
  registerOhlcvPageProxyHandler,
  requestOhlcvPageFromRN,
} from '../ohlcvProxy';
import {
  __resetHandlersForTests,
  dispatchInboundMessage,
} from '../../messages/handler';

interface MockBridge {
  postMessage: jest.Mock<void, [string]>;
}

const PAGE_URL =
  'https://price.api.cx.metamask.io/v3/ohlcv-chart/a?nextCursor=x';

const installRNBridge = (): MockBridge => {
  const bridge: MockBridge = { postMessage: jest.fn() };
  (
    window as unknown as { ReactNativeWebView?: MockBridge }
  ).ReactNativeWebView = bridge;
  return bridge;
};

const lastRequestId = (bridge: MockBridge): string =>
  JSON.parse(bridge.postMessage.mock.calls.at(-1)?.[0] ?? '{}').payload
    .requestId;

describe('pagination/ohlcvProxy', () => {
  beforeEach(() => {
    __resetOhlcvPageProxyForTests();
    __resetHandlersForTests();
    delete (window as unknown as { ReactNativeWebView?: unknown })
      .ReactNativeWebView;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('posts FETCH_OHLCV_PAGE_REQUEST to RN with the URL', () => {
    const bridge = installRNBridge();

    void requestOhlcvPageFromRN(PAGE_URL);

    const message = JSON.parse(bridge.postMessage.mock.calls[0][0]);
    expect(message).toEqual({
      type: 'FETCH_OHLCV_PAGE_REQUEST',
      payload: { requestId: 'ohlcv-1', url: PAGE_URL },
    });
  });

  it('resolves with the status and body RN sends back', async () => {
    const bridge = installRNBridge();
    const page = requestOhlcvPageFromRN(PAGE_URL);

    handleFetchOhlcvPageResponse({
      requestId: lastRequestId(bridge),
      status: 200,
      body: { data: [] },
    });

    await expect(page).resolves.toEqual({ status: 200, body: { data: [] } });
  });

  it('rejects with the error RN sends back', async () => {
    const bridge = installRNBridge();
    const page = requestOhlcvPageFromRN(PAGE_URL);

    handleFetchOhlcvPageResponse({
      requestId: lastRequestId(bridge),
      error: 'Network request failed',
    });

    await expect(page).rejects.toThrow('Network request failed');
  });

  it('routes responses through the registered inbound handler', async () => {
    const bridge = installRNBridge();
    registerOhlcvPageProxyHandler();
    const page = requestOhlcvPageFromRN(PAGE_URL);

    dispatchInboundMessage({
      type: 'FETCH_OHLCV_PAGE_RESPONSE',
      payload: { requestId: lastRequestId(bridge), status: 404 },
    });

    await expect(page).resolves.toEqual({ status: 404, body: undefined });
  });

  it('ignores responses for unknown request ids', async () => {
    const bridge = installRNBridge();
    const page = requestOhlcvPageFromRN(PAGE_URL);

    handleFetchOhlcvPageResponse({ requestId: 'ohlcv-999', status: 200 });
    handleFetchOhlcvPageResponse({
      requestId: lastRequestId(bridge),
      status: 200,
      body: 'ok',
    });

    await expect(page).resolves.toEqual({ status: 200, body: 'ok' });
  });

  it('rejects when RN does not answer in time', async () => {
    jest.useFakeTimers();
    installRNBridge();
    const page = requestOhlcvPageFromRN(PAGE_URL);

    jest.advanceTimersByTime(OHLCV_PAGE_TIMEOUT_MS);

    await expect(page).rejects.toThrow('OHLCV page request timed out');
  });

  it('rejects immediately when the RN bridge is missing', async () => {
    await expect(requestOhlcvPageFromRN(PAGE_URL)).rejects.toThrow(
      'OHLCV page bridge unavailable',
    );
  });
});
