import { fetchOhlcvPage, isAllowedOhlcvPageUrl } from './ohlcvPageProxy';

const PAGE_URL =
  'https://price.api.cx.metamask.io/v3/ohlcv-chart/eip155:1/slip44:60?nextCursor=abc';

describe('isAllowedOhlcvPageUrl', () => {
  it.each([
    [PAGE_URL, true],
    ['http://price.api.cx.metamask.io/v3/ohlcv-chart/a', false],
    ['https://price.api.cx.metamask.io/v3/spot-prices', false],
    ['https://price.api.cx.metamask.io.evil.com/v3/ohlcv-chart/a', false],
    ['https://user:pass@price.api.cx.metamask.io/v3/ohlcv-chart/a', false],
    ['https://price.api.cx.metamask.io:8443/v3/ohlcv-chart/a', false],
    ['not a url', false],
  ])('returns %s -> %s', (url, expected) => {
    expect(isAllowedOhlcvPageUrl(url)).toBe(expected);
  });
});

describe('fetchOhlcvPage', () => {
  const originalFetch = global.fetch;
  const mockFetch = jest.fn();

  beforeEach(() => {
    mockFetch.mockReset();
    global.fetch = mockFetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('fetches the page on the app fetch and returns the parsed body', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: [] }),
    });

    const result = await fetchOhlcvPage({ requestId: 'r1', url: PAGE_URL });

    expect(result).toEqual({
      requestId: 'r1',
      status: 200,
      body: { data: [] },
    });
    expect(mockFetch).toHaveBeenCalledWith(
      PAGE_URL,
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  it('returns the status without a body for a non-2xx response', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({}),
    });

    const result = await fetchOhlcvPage({ requestId: 'r1', url: PAGE_URL });

    expect(result).toEqual({ requestId: 'r1', status: 429 });
  });

  it('returns the error message when the request fails', async () => {
    mockFetch.mockRejectedValue(new Error('Network request failed'));

    const result = await fetchOhlcvPage({ requestId: 'r1', url: PAGE_URL });

    expect(result).toEqual({
      requestId: 'r1',
      error: 'Network request failed',
    });
  });

  it('returns the error message when the body is not JSON', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('Unexpected token');
      },
    });

    const result = await fetchOhlcvPage({ requestId: 'r1', url: PAGE_URL });

    expect(result).toEqual({ requestId: 'r1', error: 'Unexpected token' });
  });

  it('rejects URLs outside the OHLCV path without fetching', async () => {
    const result = await fetchOhlcvPage({
      requestId: 'r1',
      url: 'https://card.api.cx.metamask.io/v1/card/links',
    });

    expect(result).toEqual({ requestId: 'r1', error: 'url_not_allowed' });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
