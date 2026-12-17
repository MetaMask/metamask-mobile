import axios, { AxiosError } from 'axios';
import { endpointMapAxiosConfig, isAxiosTimeoutCode } from './axiosFetch';

const jsonResponse = (body: unknown, status = 200) => ({
  status,
  statusText: 'OK',
  headers: new Headers({ 'content-type': 'application/json' }),
  text: async () => JSON.stringify(body),
});

describe('endpointMapAxiosConfig', () => {
  const originalFetch = globalThis.fetch;
  const mockFetch = jest.fn();

  beforeEach(() => {
    mockFetch.mockReset();
    globalThis.fetch = mockFetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('sends the request through globalThis.fetch with a plain URL and init', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ ok: true }));
    const client = axios.create({
      ...endpointMapAxiosConfig,
      headers: { Accept: 'application/json' },
    });

    const response = await client.request({
      baseURL: 'https://card.api.cx.metamask.io',
      url: '/v1/card/links',
      method: 'PUT',
      data: { status: 'active' },
      headers: { Authorization: 'Bearer jwt' },
    });

    expect(response.data).toStrictEqual({ ok: true });
    const [input, init] = mockFetch.mock.calls[0];
    expect(input).toBe('https://card.api.cx.metamask.io/v1/card/links');
    expect(init).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ status: 'active' }),
      headers: expect.objectContaining({
        Accept: 'application/json',
        Authorization: 'Bearer jwt',
      }),
    });
  });

  it('reads globalThis.fetch at request time', async () => {
    const lateFetch = jest.fn().mockResolvedValue(jsonResponse({}));
    const client = axios.create(endpointMapAxiosConfig);
    globalThis.fetch = lateFetch;

    await client.get('https://terminal.api.cx.metamask.io/v1/outreach');

    expect(lateFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('keeps validateStatus semantics', async () => {
    mockFetch.mockResolvedValue(jsonResponse({}, 503));

    const error = await axios
      .get('https://terminal.api.cx.metamask.io/v1/outreach', {
        ...endpointMapAxiosConfig,
        validateStatus: (status) => status < 500,
      })
      .catch((e: unknown) => e);

    expect(axios.isAxiosError(error)).toBe(true);
    expect((error as AxiosError).response?.status).toBe(503);
  });

  it('rejects with a cancellation when the caller aborts', async () => {
    const controller = new AbortController();
    mockFetch.mockImplementation(
      async (_input: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );

    const request = axios.get('https://terminal.api.cx.metamask.io/', {
      ...endpointMapAxiosConfig,
      signal: controller.signal,
    });
    controller.abort();

    const error = await request.catch((e: unknown) => e);
    expect(axios.isCancel(error)).toBe(true);
  });
});

describe('isAxiosTimeoutCode', () => {
  it.each([
    ['ECONNABORTED', true],
    ['ETIMEDOUT', true],
    ['ERR_NETWORK', false],
    [undefined, false],
  ])('returns %s -> %s', (code, expected) => {
    expect(isAxiosTimeoutCode(code)).toBe(expected);
  });
});
