import Logger from '../../../../../util/Logger';
import type {
  PredictAmount,
  PredictEntityId,
  PredictFeedId,
  PredictMarketHistoryRange,
  PredictVenueId,
} from '../../types';
import { TemplateError } from '../../auth/signing/profileTemplates';
import {
  refreshVenueProfileAfterRefusal,
  resolveVenueProfile,
} from '../../auth/venueSigningProfiles';
import {
  PredictApiReadClient,
  PredictHttpError,
  PredictReadBudgetExhaustedError,
  PredictRequestNotSentError,
  PredictSigningError,
} from './PredictApiReadClient';
import {
  VenueSigningRefusedError,
  VenueSigningUnavailableError,
  type ProposedRead,
} from './signedVenueCall';

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../auth/venueSigningProfiles', () => ({
  VENUE_READ_HEADER: 'venue-read',
  resolveVenueProfile: jest.fn().mockResolvedValue({}),
  refreshVenueProfileAfterRefusal: jest.fn().mockResolvedValue(false),
  confirmVenueProfileVersion: jest.fn().mockResolvedValue(undefined),
}));

const mockLoggerError = jest.mocked(Logger.error);

const venueId = 'kalshi' as PredictVenueId;
const eventId = 'event/one' as PredictEntityId;
const feedId = 'sports-football-nfl-games' as PredictFeedId;
const marketId = 'market/one' as PredictEntityId;
const range: PredictMarketHistoryRange = 'LIVE';

const createResponse = ({
  status = 200,
  json = { ok: true },
}: {
  status?: number;
  json?: unknown;
} = {}): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(json),
  }) as unknown as Response;

/** A response whose `clone()` yields the same status and error code. */
const errorResponse = (status: number, code: string): Response => {
  const response = createResponse({ status, json: { code } });
  (response as unknown as { clone: () => Response }).clone = () =>
    createResponse({ status, json: { code } });
  return response;
};

/**
 * A 200 `sign_required` proposal body. `clone()` must work: the client
 * describes the proposal from a clone so the caller can still parse the
 * original body.
 */
const signRequired = (
  path: string,
  query = '',
  requestId?: string,
): Response => {
  const body = {
    kind: 'sign_required',
    request: {
      method: 'GET',
      path,
      query,
      ...(requestId !== undefined && { requestId }),
    },
  };
  const response = createResponse({ status: 200, json: body });
  (response as unknown as { clone: () => Response }).clone = () =>
    createResponse({ status: 200, json: body });
  return response;
};

const SIGNED_READ_HEADER = {
  name: 'Venue-Authorization',
  value: 'envelope',
};

/** Signer whose returned header records the proposal it signed. */
const makeSignRead = () =>
  jest.fn().mockImplementation(async (proposed: ProposedRead) => ({
    ...SIGNED_READ_HEADER,
    signedPath: proposed.path,
    signedQuery: proposed.query,
  }));

const SIGNED_OPERATION = {
  header: SIGNED_READ_HEADER,
  body: '{"ticker":"MKT-1"}',
  idempotencyKey: 'op-key',
  profile: { version: 1, sha256: 'sha-v1' },
};

describe('PredictApiReadClient', () => {
  let fetchMock: jest.MockedFunction<typeof fetch>;
  let client: PredictApiReadClient;

  beforeEach(() => {
    mockLoggerError.mockClear();
    jest.mocked(resolveVenueProfile).mockClear();
    jest.mocked(refreshVenueProfileAfterRefusal).mockClear();
    fetchMock = jest.fn();
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
      signOperation: async () => SIGNED_OPERATION,
    });
  });

  describe('getSigningProfile', () => {
    it('requests the public endpoint without resolving a bearer token', async () => {
      const getBearerToken = jest.fn().mockRejectedValue(new Error('locked'));
      const profile = { id: 'kalshi-demo-signing', version: 1 };
      fetchMock.mockResolvedValue(createResponse({ json: profile }));
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken,
      });
      const signal = new AbortController().signal;

      await expect(
        client.getSigningProfile(venueId, { signal }),
      ).resolves.toEqual(profile);

      expect(getBearerToken).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledWith(
        'https://predict.example/api/v1/venues/kalshi/signing-profile',
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'x-metamask-clientproduct': 'metamask-mobile',
            'x-metamask-clientversion': '7.0.0',
            'x-metamask-clientplatform': 'ios',
            'x-metamask-analyticsenabled': 'false',
          },
          signal,
        },
      );
    });

    it('encodes the venue as one path segment', async () => {
      fetchMock.mockResolvedValue(
        createResponse({ json: { id: 'kalshi-demo-signing', version: 1 } }),
      );

      await client.getSigningProfile('venue/one' as PredictVenueId);

      expect(fetchMock).toHaveBeenCalledWith(
        'https://predict.example/api/v1/venues/venue%2Fone/signing-profile',
        expect.anything(),
      );
    });

    it.each([1, Number.MAX_SAFE_INTEGER])(
      'accepts positive safe integer version %s',
      async (version) => {
        const profile = { id: 'kalshi-demo-signing', version };
        fetchMock.mockResolvedValue(createResponse({ json: profile }));

        await expect(client.getSigningProfile(venueId)).resolves.toEqual(
          profile,
        );
      },
    );

    it.each([
      null,
      [],
      'profile',
      {},
      { id: 1, version: 1 },
      { version: 1 },
      { id: 'kalshi-demo-signing' },
      ...[
        0,
        -1,
        1.5,
        Number.MAX_SAFE_INTEGER + 1,
        NaN,
        Infinity,
        '1',
        null,
      ].map((version) => ({ id: 'kalshi-demo-signing', version })),
    ])('rejects an invalid signing profile response %j', async (json) => {
      fetchMock.mockResolvedValue(createResponse({ json }));

      await expect(client.getSigningProfile(venueId)).rejects.toEqual(
        new PredictHttpError(200),
      );
    });

    it('rejects malformed JSON using the response status', async () => {
      const response = createResponse();
      jest.mocked(response.json).mockRejectedValue(new SyntaxError('invalid'));
      fetchMock.mockResolvedValue(response);

      await expect(client.getSigningProfile(venueId)).rejects.toEqual(
        new PredictHttpError(200),
      );
    });

    it('preserves HTTP error status and code', async () => {
      fetchMock.mockResolvedValue(errorResponse(503, 'unavailable'));

      await expect(client.getSigningProfile(venueId)).rejects.toMatchObject({
        status: 503,
        bodyCode: 'unavailable',
      });
    });

    it('does not dispatch an aborted request', async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        client.getSigningProfile(venueId, { signal: controller.signal }),
      ).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('fails before HTTP when the API URL is not configured', async () => {
    client = new PredictApiReadClient({
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
    });

    await expect(client.fetchVenueStatus(venueId)).rejects.toMatchObject({
      status: 503,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails before HTTP when the API URL is malformed', async () => {
    client = new PredictApiReadClient({
      baseUrl: 'not a URL',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
    });

    await expect(client.fetchVenueStatus(venueId)).rejects.toMatchObject({
      status: 503,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('authenticates Venue Status requests without a content type header', async () => {
    const getBearerToken = jest.fn().mockResolvedValue('secret-token');
    fetchMock.mockResolvedValue(createResponse());
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken,
    });

    await client.fetchVenueStatus(venueId);

    expect(getBearerToken).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://predict.example/api/v1/venues/kalshi/status',
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'x-metamask-clientproduct': 'metamask-mobile',
          'x-metamask-clientversion': '7.0.0',
          'x-metamask-clientplatform': 'ios',
          'x-metamask-analyticsenabled': 'false',
          Authorization: 'Bearer secret-token',
        },
        signal: undefined,
      },
    );
  });

  describe('client context headers', () => {
    const makeClient = (getAnalyticsEnabled: () => boolean = () => false) =>
      new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'android',
        getAnalyticsEnabled,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation: async () => SIGNED_OPERATION,
      });
    const sentHeaders = () =>
      (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<
        string,
        string
      >;

    it('sends the platform header', async () => {
      fetchMock.mockResolvedValue(createResponse({ json: {} }));

      await makeClient().fetchVenueStatus(venueId);

      expect(sentHeaders()['x-metamask-clientplatform']).toBe('android');
    });

    it('sends true when analytics is enabled', async () => {
      fetchMock.mockResolvedValue(createResponse({ json: {} }));

      await makeClient(() => true).fetchVenueStatus(venueId);

      expect(sentHeaders()['x-metamask-analyticsenabled']).toBe('true');
    });

    it('sends false when analytics is disabled', async () => {
      fetchMock.mockResolvedValue(createResponse({ json: {} }));

      await makeClient(() => false).fetchVenueStatus(venueId);

      expect(sentHeaders()['x-metamask-analyticsenabled']).toBe('false');
    });

    it('sends false when reading the analytics setting throws', async () => {
      fetchMock.mockResolvedValue(createResponse({ json: {} }));

      await makeClient(() => {
        throw new Error('analytics state unavailable');
      }).fetchVenueStatus(venueId);

      expect(sentHeaders()['x-metamask-analyticsenabled']).toBe('false');
    });

    it('reads the analytics setting for each request', async () => {
      let enabled = false;
      const getAnalyticsEnabled = jest.fn(() => enabled);
      const requestClient = makeClient(getAnalyticsEnabled);
      fetchMock.mockResolvedValue(createResponse({ json: {} }));

      await requestClient.fetchVenueStatus(venueId);
      enabled = true;
      await requestClient.fetchVenueStatus(venueId);

      const firstHeaders = (fetchMock.mock.calls[0][1] as RequestInit)
        .headers as Record<string, string>;
      const secondHeaders = (fetchMock.mock.calls[1][1] as RequestInit)
        .headers as Record<string, string>;
      expect(firstHeaders['x-metamask-analyticsenabled']).toBe('false');
      expect(secondHeaders['x-metamask-analyticsenabled']).toBe('true');
      expect(getAnalyticsEnabled).toHaveBeenCalledTimes(2);
    });

    it('sends the analytics header on POST requests', async () => {
      fetchMock.mockResolvedValue(createResponse({ json: { ok: true } }));

      await makeClient(() => true).fetchWithdrawPreview(venueId, {
        sweepAll: true,
      });

      expect(sentHeaders()['x-metamask-analyticsenabled']).toBe('true');
    });
  });

  it('authenticates Venue catalog requests and returns the body', async () => {
    const catalog = {
      venueId: 'kalshi',
      actions: ['buy', 'sell'],
      feeds: {},
      categories: [],
      searchSupported: true,
    };
    fetchMock.mockResolvedValue(createResponse({ json: catalog }));
    const signal = new AbortController().signal;

    await expect(
      client.fetchVenueCatalog(venueId, { signal }),
    ).resolves.toEqual(catalog);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://predict.example/api/v1/venues/kalshi/catalog',
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'x-metamask-clientproduct': 'metamask-mobile',
          'x-metamask-clientversion': '7.0.0',
          'x-metamask-clientplatform': 'ios',
          'x-metamask-analyticsenabled': 'false',
          Authorization: 'Bearer secret-token',
        },
        signal,
      },
    );
  });

  it('sends the two-phase signed read for Balance and parses the result', async () => {
    const signRead = makeSignRead();
    fetchMock
      .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/balance'))
      .mockResolvedValueOnce(
        createResponse({
          json: { kind: 'result', balance: { available: '1.0000' } },
        }),
      );
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
      signRead,
    });

    await expect(client.fetchBalance(venueId)).resolves.toEqual({
      kind: 'result',
      balance: { available: '1.0000' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const url = 'https://predict.example/api/v1/venues/kalshi/balance';
    // Phase one: bearer-only.
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      url,
      expect.objectContaining({ method: 'GET' }),
    );
    const firstHeaders = (fetchMock.mock.calls[0][1] as RequestInit)
      .headers as Record<string, string>;
    expect(firstHeaders['Venue-Authorization']).toBeUndefined();
    // Phase two: the SAME URL with the envelope and the signed venue GET.
    expect(fetchMock).toHaveBeenNthCalledWith(2, url, expect.anything());
    const secondHeaders = (fetchMock.mock.calls[1][1] as RequestInit)
      .headers as Record<string, string>;
    expect(secondHeaders['Venue-Authorization']).toBe('envelope');
    expect(secondHeaders['venue-read']).toBe('/trade-api/v2/portfolio/balance');
    // The phone signed exactly the bytes the server proposed.
    expect(signRead).toHaveBeenCalledWith({
      method: 'GET',
      path: '/trade-api/v2/portfolio/balance',
      query: '',
    });
  });

  it('fails before HTTP when no bearer token is available', async () => {
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => undefined,
    });

    await expect(client.fetchBalance(venueId)).rejects.toMatchObject({
      status: 401,
    });
    await expect(client.fetchFeed(venueId, feedId, {})).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails requests before HTTP when the token provider rejects, without leaking its error', async () => {
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => {
        throw new Error('wallet is locked');
      },
    });

    await expect(client.fetchEvent(venueId, eventId)).rejects.toMatchObject({
      status: 401,
      message: 'Predict API request failed with status 401.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs the token provider failure before failing with 401', async () => {
    const providerError = new Error('wallet is locked');
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: jest.fn().mockRejectedValue(providerError),
    });

    await expect(client.fetchBalance(venueId)).rejects.toMatchObject({
      status: 401,
    });

    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockLoggerError).toHaveBeenCalledWith(
      providerError,
      'PredictNext: failed to get the Predict API bearer token',
    );
  });

  it('sends the Positions status filter as a comma-separated list', async () => {
    const signRead = makeSignRead();
    fetchMock
      .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/positions'))
      .mockResolvedValueOnce(
        createResponse({ json: { kind: 'result', positions: [] } }),
      );
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
      signRead,
    });

    await client.fetchPositions(venueId, {
      limit: 3,
      status: ['open', 'claimable'],
      sort: 'value',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://predict.example/api/v1/venues/kalshi/positions?limit=3&sort=value&status=open%2Cclaimable',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('pages with the route cursor: every page is its own signed read', async () => {
    const signRead = makeSignRead();
    const query = 'count_filter=position&limit=1000';
    fetchMock
      .mockResolvedValueOnce(
        signRequired('/trade-api/v2/portfolio/positions', query),
      )
      .mockResolvedValueOnce(
        createResponse({ json: { kind: 'result', positions: [] } }),
      );
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
      signRead,
    });

    await client.fetchPositions(venueId, { limit: 20, cursor: 'c-2' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://predict.example/api/v1/venues/kalshi/positions?limit=20&cursor=c-2',
      expect.anything(),
    );
    const headers = (fetchMock.mock.calls[1][1] as RequestInit)
      .headers as Record<string, string>;
    expect(headers['venue-read']).toBe(
      `/trade-api/v2/portfolio/positions?${query}`,
    );
  });

  it('authenticates Activity requests with encoded page parameters', async () => {
    const signRead = makeSignRead();
    fetchMock
      .mockResolvedValueOnce(
        signRequired('/trade-api/v2/portfolio/settlements'),
      )
      .mockResolvedValueOnce(
        createResponse({ json: { kind: 'result', activity: [] } }),
      );
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
      signRead,
    });

    await client.fetchActivity(venueId, { limit: 20 });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://predict.example/api/v1/venues/kalshi/activity?limit=20',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer secret-token',
        }),
      }),
    );
  });

  it('encodes event-list query parameters', async () => {
    fetchMock.mockResolvedValue(createResponse());

    await client.fetchFeed(venueId, feedId, { cursor: 'next page', limit: 20 });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://predict.example/api/v1/venues/kalshi/feeds/sports-football-nfl-games?cursor=next+page&limit=20',
      expect.any(Object),
    );
  });

  it('encodes an Event ID as one path segment', async () => {
    fetchMock.mockResolvedValue(createResponse());

    await client.fetchEvent(venueId, eventId);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://predict.example/api/v1/venues/kalshi/events/event%2Fone',
      expect.any(Object),
    );
  });

  it('requests encoded Market history with the exact range query', async () => {
    fetchMock.mockResolvedValue(createResponse());

    await client.fetchMarketHistory(venueId, marketId, range);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://predict.example/api/v1/venues/kalshi/markets/market%2Fone/history?range=LIVE',
      expect.any(Object),
    );
  });

  it('requests search with the encoded query and limit', async () => {
    fetchMock.mockResolvedValue(createResponse());

    await client.searchEvents(venueId, { q: 'chiefs bills', limit: 20 });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://predict.example/api/v1/venues/kalshi/search?q=chiefs+bills&limit=20',
      expect.any(Object),
    );
  });

  it('forwards an AbortSignal for Market history', async () => {
    fetchMock.mockResolvedValue(createResponse());
    const signal = new AbortController().signal;

    await client.fetchMarketHistory(venueId, marketId, range, { signal });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal }),
    );
  });

  it('forwards an AbortSignal', async () => {
    fetchMock.mockResolvedValue(createResponse());
    const signal = new AbortController().signal;

    await client.fetchFeed(venueId, feedId, {}, { signal });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal }),
    );
  });

  it('throws a status-only error for non-2xx responses', async () => {
    fetchMock.mockResolvedValue(
      createResponse({ status: 429, json: { secret: 'discard' } }),
    );

    await expect(client.fetchFeed(venueId, feedId, {})).rejects.toEqual(
      expect.objectContaining({ status: 429 }),
    );
  });

  it('throws a status-only error when a success body is not JSON', async () => {
    const response = createResponse();
    jest.mocked(response.json).mockRejectedValue(new SyntaxError('payload'));
    fetchMock.mockResolvedValue(response);

    await expect(client.fetchFeed(venueId, feedId, {})).rejects.toEqual(
      expect.objectContaining({ status: 200 }),
    );
  });

  it('preserves AbortError from response parsing', async () => {
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';
    const response = createResponse();
    jest.mocked(response.json).mockRejectedValue(abortError);
    fetchMock.mockResolvedValue(response);

    await expect(client.fetchFeed(venueId, feedId, {})).rejects.toBe(
      abortError,
    );
  });

  it('performs one request when a request fails', async () => {
    fetchMock.mockResolvedValue(createResponse({ status: 503 }));

    await expect(client.fetchFeed(venueId, feedId, {})).rejects.toBeInstanceOf(
      PredictHttpError,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe('device-signed reads', () => {
    let signRead: jest.Mock;

    beforeEach(() => {
      signRead = makeSignRead();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signRead,
      });
    });

    it('sends nothing more when the Engine refuses the proposed read', async () => {
      // The Engine's signer is the allowlist boundary; its refusal is a
      // TemplateError and the signed call never goes out.
      signRead.mockRejectedValueOnce(new TemplateError('class'));
      fetchMock.mockResolvedValueOnce(
        signRequired('/trade-api/v2/admin/secret'),
      );

      const failed = client.fetchBalance(venueId);
      await expect(failed).rejects.toBeInstanceOf(PredictSigningError);
      await expect(failed).rejects.not.toBeInstanceOf(
        PredictRequestNotSentError,
      );
      await expect(failed).rejects.toMatchObject({
        status: 400,
        bodyCode: 'venue_signing_refused',
        requestSent: true,
        cause: expect.objectContaining({ rule: 'class' }),
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('fails before HTTP when the client has no read signer', async () => {
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
      });

      await expect(client.fetchBalance(venueId)).rejects.toMatchObject({
        bodyCode: 'venue_signing_unavailable',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('preserves dispatch when signing is unavailable after the bearer GET', async () => {
      signRead.mockResolvedValueOnce(undefined);
      fetchMock.mockResolvedValueOnce(
        signRequired('/trade-api/v2/portfolio/balance'),
      );

      const failed = client.fetchBalance(venueId);
      await expect(failed).rejects.toBeInstanceOf(PredictSigningError);
      await expect(failed).rejects.not.toBeInstanceOf(
        PredictRequestNotSentError,
      );
      await expect(failed).rejects.toMatchObject({
        bodyCode: 'venue_signing_unavailable',
        requestSent: true,
        cause: expect.any(VenueSigningUnavailableError),
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(signRead).toHaveBeenCalledTimes(1);
    });

    it('returns the raw response body when the proposal flow does not describe it', async () => {
      // A 200 body that is not `sign_required` comes back as-is.
      fetchMock.mockResolvedValueOnce(
        createResponse({ json: { unexpected: 'shape' } }),
      );

      await expect(client.fetchBalance(venueId)).resolves.toEqual({
        unexpected: 'shape',
      });
      expect(signRead).not.toHaveBeenCalled();
    });

    it('surfaces a non-renewable venue error from the signed re-call', async () => {
      fetchMock
        .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/balance'))
        .mockResolvedValueOnce(errorResponse(403, 'venue_account_not_enabled'));

      await expect(client.fetchBalance(venueId)).rejects.toMatchObject({
        status: 403,
        bodyCode: 'venue_account_not_enabled',
      });
      expect(signRead).toHaveBeenCalledTimes(1);
    });

    it('re-signs the proposed read once when the signature expired in flight', async () => {
      // The renewal repeats the WHOLE two-phase exchange: the second attempt
      // proposes again (phase one) before signing again (phase two).
      fetchMock
        .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/balance'))
        .mockResolvedValueOnce(errorResponse(409, 'venue_signature_expired'))
        .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/balance'))
        .mockResolvedValueOnce(
          createResponse({
            json: { kind: 'result', balance: { available: '2' } },
          }),
        );

      await expect(client.fetchBalance(venueId)).resolves.toEqual({
        kind: 'result',
        balance: { available: '2' },
      });
      expect(signRead).toHaveBeenCalledTimes(2);
    });

    it('preserves dispatched reads when auth renewal is refused', async () => {
      const invalidateSigningSession = jest.fn();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signRead,
        invalidateSigningSession,
      });
      // The first signature succeeds; the renewed proposal is refused.
      signRead
        .mockReset()
        .mockResolvedValueOnce(SIGNED_READ_HEADER)
        .mockRejectedValueOnce(new TemplateError('class'));
      fetchMock
        .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/balance'))
        .mockResolvedValueOnce(
          errorResponse(403, 'venue_authorization_invalid'),
        )
        .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/balance'));

      const failed = client.fetchBalance(venueId);
      await expect(failed).rejects.toBeInstanceOf(PredictSigningError);
      await expect(failed).rejects.not.toBeInstanceOf(
        PredictRequestNotSentError,
      );
      await expect(failed).rejects.toMatchObject({
        bodyCode: 'venue_signing_refused',
        requestSent: true,
        cause: expect.any(VenueSigningRefusedError),
      });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(signRead).toHaveBeenCalledTimes(2);
      expect(invalidateSigningSession).toHaveBeenCalledTimes(1);
    });

    it('surfaces the second renewal failure instead of looping', async () => {
      fetchMock
        .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/balance'))
        .mockResolvedValueOnce(errorResponse(409, 'venue_signature_expired'))
        .mockResolvedValueOnce(signRequired('/trade-api/v2/portfolio/balance'))
        .mockResolvedValueOnce(errorResponse(409, 'venue_signature_expired'));

      await expect(client.fetchBalance(venueId)).rejects.toMatchObject({
        status: 409,
        bodyCode: 'venue_signature_expired',
      });
      expect(signRead).toHaveBeenCalledTimes(2);
    });
  });

  it('does not sign reads that are not device-signed', async () => {
    const signOperation = jest.fn();
    fetchMock.mockResolvedValueOnce(createResponse({ json: { ok: true } }));
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
      signOperation,
    });

    await client.fetchVenueStatus(venueId);

    expect(signOperation).not.toHaveBeenCalled();
    const headers = (fetchMock.mock.calls[0][1] as RequestInit)
      .headers as Record<string, string>;
    expect(headers['Venue-Authorization']).toBeUndefined();
  });

  describe('observeOrder', () => {
    const previewId = 'b3c2a1d0-1111-4222-8333-444455556666';

    it('reads the receipt bearer-only while nothing needs a signature', async () => {
      const signRead = makeSignRead();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signRead,
      });
      fetchMock.mockResolvedValueOnce(
        createResponse({ json: { previewId, status: 'filled' } }),
      );

      await expect(
        client.observeOrder(venueId, { previewId }),
      ).resolves.toEqual({ previewId, status: 'filled' });
      expect(fetchMock).toHaveBeenCalledWith(
        `https://predict.example/api/v1/venues/kalshi/orders/${previewId}`,
        expect.objectContaining({ method: 'GET' }),
      );
      expect(signRead).not.toHaveBeenCalled();
    });

    it('signs the venue order scan the backend proposes while it reconciles', async () => {
      const signRead = makeSignRead();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signRead,
      });
      const scan = 'limit=200&min_ts=1&ticker=MKT-1';
      const requestId = 'a1b2c3d4-1111-4222-8333-444455556666';
      fetchMock
        .mockResolvedValueOnce(
          signRequired('/trade-api/v2/portfolio/orders', scan, requestId),
        )
        .mockResolvedValueOnce(
          createResponse({ json: { previewId, status: 'filled' } }),
        );

      await client.observeOrder(venueId, { previewId });

      expect(signRead).toHaveBeenCalledWith({
        method: 'GET',
        path: '/trade-api/v2/portfolio/orders',
        query: scan,
        requestId,
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(
        fetchMock.mock.calls.every(([, init]) => init?.method === 'GET'),
      ).toBe(true);
    });

    it('defers after two signed scan pages and resumes the server cursor on a later observe', async () => {
      const signRead = makeSignRead();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signRead,
      });
      const path = '/trade-api/v2/portfolio/orders';
      const challenges = [
        'a1b2c3d4-1111-4222-8333-444455556660',
        'a1b2c3d4-1111-4222-8333-444455556661',
        'a1b2c3d4-1111-4222-8333-444455556662',
        'a1b2c3d4-1111-4222-8333-444455556663',
      ];
      // The backend owns this progress. Bearer-only observation reads it;
      // only the expected signed page advances it, never restarting at 0.
      let serverPage = 0;
      const acceptedPages: number[] = [];
      fetchMock.mockImplementation(async (_url, init) => {
        expect(init?.method).toBe('GET');
        const headers = init?.headers as Record<string, string>;
        if (headers['Venue-Authorization']) {
          expect(headers['venue-read']).toBe(
            `${path}?cursor=page-${serverPage}`,
          );
          acceptedPages.push(serverPage);
          serverPage += 1;
        }
        return serverPage === 4
          ? createResponse({ json: { previewId, status: 'filled' } })
          : signRequired(
              path,
              `cursor=page-${serverPage}`,
              challenges[serverPage],
            );
      });

      const deferred = client.observeOrder(venueId, { previewId });
      await expect(deferred).rejects.toBeInstanceOf(
        PredictReadBudgetExhaustedError,
      );
      await expect(deferred).rejects.not.toBeInstanceOf(
        PredictRequestNotSentError,
      );
      await expect(deferred).rejects.toMatchObject({
        bodyCode: 'venue_read_budget_exhausted',
        requestSent: true,
      });
      expect(serverPage).toBe(2);
      expect(signRead).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenCalledTimes(3);

      await expect(
        client.observeOrder(venueId, { previewId }),
      ).resolves.toEqual({
        previewId,
        status: 'filled',
      });
      expect(signRead.mock.calls.map(([proposal]) => proposal)).toEqual(
        challenges.map((requestId, page) => ({
          method: 'GET',
          path,
          query: `cursor=page-${page}`,
          requestId,
        })),
      );
      expect(acceptedPages).toEqual([0, 1, 2, 3]);
      expect(fetchMock).toHaveBeenCalledTimes(6);
      expect(
        fetchMock.mock.calls.every(
          ([url, init]) =>
            url ===
              `https://predict.example/api/v1/venues/kalshi/orders/${previewId}` &&
            init?.method === 'GET',
        ),
      ).toBe(true);
    });

    it('does not sign a malformed reconciliation challenge', async () => {
      const signRead = makeSignRead();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signRead,
      });
      fetchMock.mockResolvedValueOnce(
        signRequired('/trade-api/v2/portfolio/orders', '', 'not-a-uuid'),
      );

      await client.observeOrder(venueId, { previewId });

      expect(signRead).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('commitOrder', () => {
    const previewId = 'b3c2a1d0-1111-4222-8333-444455556666';
    const signing = {
      inputs: {
        marketId: 'MKT-1',
        idempotencyKey: 'a1b2c3d4-1111-4222-8333-444455556666',
        action: 'buy',
        outcome: 'yes',
        amountCents: 5000,
      },
      values: { count: '10.00', price: '0.5000' },
      confirmed: true,
    };

    it('throws before HTTP when called without signing inputs', async () => {
      const failed = client.commitOrder(venueId, { previewId });
      await expect(failed).rejects.toBeInstanceOf(PredictRequestNotSentError);
      await expect(failed).rejects.toMatchObject({
        status: 400,
        bodyCode: 'venue_signing_unavailable',
        requestSent: false,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('marks the mutation unsent when no operation signer is installed', async () => {
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
      });

      const failed = client.commitOrder(
        venueId,
        { previewId },
        undefined,
        signing,
      );
      await expect(failed).rejects.toBeInstanceOf(PredictRequestNotSentError);
      await expect(failed).rejects.toMatchObject({
        bodyCode: 'venue_signing_unavailable',
        requestSent: false,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('marks a signer returning unavailable before dispatch as unsent', async () => {
      const signOperation = jest.fn().mockResolvedValue(undefined);
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation,
      });

      const failed = client.commitOrder(
        venueId,
        { previewId },
        undefined,
        signing,
      );
      await expect(failed).rejects.toBeInstanceOf(PredictRequestNotSentError);
      await expect(failed).rejects.toMatchObject({
        bodyCode: 'venue_signing_unavailable',
        requestSent: false,
        cause: expect.any(VenueSigningUnavailableError),
      });
      expect(signOperation).toHaveBeenCalledTimes(1);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
      { enabled: false, analyticsHeader: 'false' },
      { enabled: true, analyticsHeader: 'true' },
    ])(
      'sends the signed body bytes verbatim with analytics header $analyticsHeader',
      async ({ enabled, analyticsHeader }) => {
        const signOperation = jest.fn().mockResolvedValue(SIGNED_OPERATION);
        client = new PredictApiReadClient({
          baseUrl: 'https://predict.example/api/',
          clientVersion: '7.0.0',
          clientPlatform: 'ios',
          getAnalyticsEnabled: () => enabled,
          fetch: fetchMock,
          getBearerToken: async () => 'secret-token',
          signOperation,
        });
        fetchMock.mockResolvedValueOnce(
          createResponse({ json: { ok: true, orderId: 'o-1' } }),
        );

        await expect(
          client.commitOrder(venueId, { previewId }, undefined, signing),
        ).resolves.toEqual({ ok: true, orderId: 'o-1' });

        expect(signOperation).toHaveBeenCalledTimes(1);
        expect(signOperation).toHaveBeenCalledWith('order.place', signing);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        // The Preview reference rides in the path; the body is the signed
        // create_order bytes alone.
        expect(fetchMock).toHaveBeenCalledWith(
          `https://predict.example/api/v1/venues/kalshi/orders/${previewId}/commit`,
          expect.objectContaining({
            method: 'POST',
            // The envelope's content-digest pins these bytes: never re-stringified.
            body: SIGNED_OPERATION.body,
          }),
        );
        const headers = (fetchMock.mock.calls[0][1] as RequestInit)
          .headers as Record<string, string>;
        expect(headers['Venue-Authorization']).toBe(
          SIGNED_OPERATION.header.value,
        );
        // The API records the platform on the commit's Trade record.
        expect(headers['x-metamask-clientplatform']).toBe('ios');
        // The analytics header travels beside the signature, never inside it.
        expect(headers['x-metamask-analyticsenabled']).toBe(analyticsHeader);
      },
    );

    it('fails before HTTP when no bearer token is available', async () => {
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => undefined,
        signOperation: async () => SIGNED_OPERATION,
      });

      await expect(
        client.commitOrder(venueId, { previewId }, undefined, signing),
      ).rejects.toMatchObject({ status: 401 });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('forwards an AbortSignal without retrying', async () => {
      const signOperation = jest.fn().mockResolvedValue(SIGNED_OPERATION);
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation,
      });
      fetchMock.mockResolvedValue(createResponse());
      const signal = new AbortController().signal;

      await client.commitOrder(venueId, { previewId }, { signal }, signing);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ signal }),
      );
    });

    it('drops the A2T and signs again once on venue_authorization_invalid', async () => {
      const signOperation = jest.fn().mockResolvedValue(SIGNED_OPERATION);
      const invalidateSigningSession = jest.fn();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation,
        invalidateSigningSession,
      });
      fetchMock
        .mockResolvedValueOnce(
          errorResponse(403, 'venue_authorization_invalid'),
        )
        .mockResolvedValueOnce(createResponse({ json: { ok: true } }));

      await expect(
        client.commitOrder(venueId, { previewId }, undefined, signing),
      ).resolves.toEqual({ ok: true });
      expect(invalidateSigningSession).toHaveBeenCalledTimes(1);
      expect(signOperation).toHaveBeenCalledTimes(2);
      // The re-sign does not ask the user to confirm again.
      expect(signOperation).toHaveBeenLastCalledWith(
        'order.place',
        expect.objectContaining({ confirmed: false }),
      );
    });

    it('signs again once, keeping the A2T, on venue_signature_expired', async () => {
      const signOperation = jest.fn().mockResolvedValue(SIGNED_OPERATION);
      const invalidateSigningSession = jest.fn();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation,
        invalidateSigningSession,
      });
      fetchMock
        .mockResolvedValueOnce(errorResponse(409, 'venue_signature_expired'))
        .mockResolvedValueOnce(createResponse({ json: { ok: true } }));

      await expect(
        client.commitOrder(venueId, { previewId }, undefined, signing),
      ).resolves.toEqual({ ok: true });
      expect(invalidateSigningSession).not.toHaveBeenCalled();
      expect(signOperation).toHaveBeenCalledTimes(2);
    });

    it.each([
      {
        status: 403,
        code: 'venue_authorization_invalid',
        failure: 'unavailable',
      },
      { status: 403, code: 'venue_authorization_invalid', failure: 'refused' },
      {
        status: 409,
        code: 'venue_signature_expired',
        failure: 'unavailable',
      },
      { status: 409, code: 'venue_signature_expired', failure: 'refused' },
    ])(
      'preserves the HTTP failure when $code renewal is $failure',
      async ({ status, code, failure }) => {
        const signOperation = jest.fn().mockResolvedValueOnce(SIGNED_OPERATION);
        if (failure === 'refused') {
          signOperation.mockRejectedValueOnce(new TemplateError('intent'));
        } else {
          signOperation.mockResolvedValueOnce(undefined);
        }
        const invalidateSigningSession = jest.fn();
        client = new PredictApiReadClient({
          baseUrl: 'https://predict.example/api/',
          clientVersion: '7.0.0',
          clientPlatform: 'ios',
          getAnalyticsEnabled: () => false,
          fetch: fetchMock,
          getBearerToken: async () => 'secret-token',
          signOperation,
          invalidateSigningSession,
        });
        fetchMock.mockResolvedValueOnce(errorResponse(status, code));

        const failed = client.commitOrder(
          venueId,
          { previewId },
          undefined,
          signing,
        );
        await expect(failed).rejects.toBeInstanceOf(PredictHttpError);
        await expect(failed).rejects.not.toBeInstanceOf(PredictSigningError);
        await expect(failed).rejects.toMatchObject({
          status,
          bodyCode: code,
          outcome: 'unknown',
        });
        expect(signOperation).toHaveBeenCalledTimes(2);
        expect(signOperation).toHaveBeenLastCalledWith(
          'order.place',
          expect.objectContaining({ confirmed: false }),
        );
        expect(invalidateSigningSession).toHaveBeenCalledTimes(
          status === 403 ? 1 : 0,
        );
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith(
          `https://predict.example/api/v1/venues/kalshi/orders/${previewId}/commit`,
          expect.objectContaining({
            method: 'POST',
            body: SIGNED_OPERATION.body,
          }),
        );
      },
    );

    it('preserves the server not_placed outcome when refresh leaves the reviewed profile unchanged', async () => {
      const profile = { version: 1, sha256: 'reviewed-profile-hash' };
      jest.mocked(resolveVenueProfile).mockResolvedValueOnce(profile as never);
      const pinnedSigning = { ...signing, profile };
      const signOperation = jest.fn().mockResolvedValue(SIGNED_OPERATION);
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation,
      });
      const body = {
        code: 'venue_profile_update_required',
        outcome: 'not_placed',
      };
      const response = createResponse({ status: 409, json: body });
      response.clone = () => createResponse({ status: 409, json: body });
      fetchMock.mockResolvedValueOnce(response);

      await expect(
        client.commitOrder(venueId, { previewId }, undefined, pinnedSigning),
      ).rejects.toMatchObject({
        status: 409,
        bodyCode: 'venue_profile_update_required',
        outcome: 'not_placed',
      });
      expect(signOperation).toHaveBeenCalledTimes(1);
      expect(signOperation).toHaveBeenLastCalledWith(
        'order.place',
        pinnedSigning,
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(refreshVenueProfileAfterRefusal).toHaveBeenCalledTimes(1);
    });

    it('never re-posts a mutation after an ambiguous fetch failure', async () => {
      const signOperation = jest.fn().mockResolvedValue(SIGNED_OPERATION);
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation,
      });
      const networkFailure = new TypeError('connection closed before response');
      fetchMock.mockRejectedValueOnce(networkFailure);

      const failed = client.commitOrder(
        venueId,
        { previewId },
        undefined,
        signing,
      );
      await expect(failed).rejects.toBe(networkFailure);
      await expect(failed).rejects.not.toBeInstanceOf(
        PredictRequestNotSentError,
      );
      expect(signOperation).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('surfaces the canonical backend code from an error body', async () => {
      const signOperation = jest.fn().mockResolvedValue(SIGNED_OPERATION);
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation,
      });
      fetchMock.mockResolvedValueOnce(errorResponse(410, 'preview_expired'));

      await expect(
        client.commitOrder(venueId, { previewId }, undefined, signing),
      ).rejects.toEqual(
        expect.objectContaining({
          status: 410,
          bodyCode: 'preview_expired',
        }),
      );
      expect(signOperation).toHaveBeenCalledTimes(1);
    });

    it('does not send a call the profile refused', async () => {
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signOperation: jest.fn().mockRejectedValue(new TemplateError('intent')),
      });

      await expect(
        client.commitOrder(venueId, { previewId }, undefined, signing),
      ).rejects.toMatchObject({
        status: 400,
        bodyCode: 'venue_signing_refused',
        requestSent: false,
        cause: expect.objectContaining({ rule: 'intent' }),
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
  it('discovers unresolved orders with owner bearer auth and opaque pagination only', async () => {
    const signRead = jest.fn();
    const signOperation = jest.fn();
    client = new PredictApiReadClient({
      baseUrl: 'https://predict.example/api/',
      clientVersion: '7.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      fetch: fetchMock,
      getBearerToken: async () => 'secret-token',
      signRead,
      signOperation,
    });
    const signal = new AbortController().signal;
    fetchMock.mockResolvedValueOnce(
      createResponse({
        json: { operations: [], nextCursor: 'next-page' },
      }),
    );

    await expect(
      client.listUnresolvedOrders(
        venueId,
        { cursor: 'opaque/page+one', limit: 25 },
        { signal },
      ),
    ).resolves.toEqual({ operations: [], nextCursor: 'next-page' });
    const [url, init] = fetchMock.mock.calls[0];
    const parsed = new URL(url as string);
    expect(parsed.pathname).toBe('/api/v1/venues/kalshi/orders');
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      cursor: 'opaque/page+one',
      limit: '25',
      state: 'unresolved',
    });
    expect(init).toMatchObject({
      method: 'GET',
      signal,
      headers: { Authorization: 'Bearer secret-token' },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(signRead).not.toHaveBeenCalled();
    expect(signOperation).not.toHaveBeenCalled();
  });

  describe('withdrawals', () => {
    const previewId = 'b3c2a1d0-1111-4222-8333-444455556666';
    const bearerOnlyClient = () => {
      const signRead = jest.fn();
      const signOperation = jest.fn();
      client = new PredictApiReadClient({
        baseUrl: 'https://predict.example/api/',
        clientVersion: '7.0.0',
        clientPlatform: 'ios',
        getAnalyticsEnabled: () => false,
        fetch: fetchMock,
        getBearerToken: async () => 'secret-token',
        signRead,
        signOperation,
      });
      return { signRead, signOperation };
    };

    it('quotes a fixed amount with owner bearer auth only', async () => {
      const { signRead, signOperation } = bearerOnlyClient();
      fetchMock.mockResolvedValueOnce(createResponse({ json: { ok: true } }));

      await client.fetchWithdrawPreview(venueId, {
        amount: '5.00' as PredictAmount,
      });

      const [url, init] = fetchMock.mock.calls[0];
      expect(new URL(url as string).pathname).toBe(
        '/api/v1/venues/kalshi/withdrawals/preview',
      );
      expect(init).toMatchObject({
        method: 'POST',
        headers: { Authorization: 'Bearer secret-token' },
        body: JSON.stringify({ amount: '5.00' }),
      });
      expect(signRead).not.toHaveBeenCalled();
      expect(signOperation).not.toHaveBeenCalled();
    });

    it('quotes a sweep without an amount field', async () => {
      bearerOnlyClient();
      fetchMock.mockResolvedValueOnce(createResponse({ json: { ok: true } }));

      await client.fetchWithdrawPreview(venueId, { sweepAll: true });

      const [, init] = fetchMock.mock.calls[0];
      expect(init).toMatchObject({ body: JSON.stringify({ sweepAll: true }) });
    });

    it('commits a preview by reference with an empty body', async () => {
      bearerOnlyClient();
      fetchMock.mockResolvedValueOnce(createResponse({ json: { ok: true } }));

      await client.commitWithdraw(venueId, previewId);

      const [url, init] = fetchMock.mock.calls[0];
      expect(new URL(url as string).pathname).toBe(
        `/api/v1/venues/kalshi/withdrawals/${previewId}/commit`,
      );
      expect(init).toMatchObject({
        method: 'POST',
        body: JSON.stringify({}),
      });
    });

    it('notifies dispatch before fetch and before its response resolves', async () => {
      bearerOnlyClient();
      let respond!: (response: Response) => void;
      const response = new Promise<Response>((resolve) => {
        respond = resolve;
      });
      let dispatched!: () => void;
      const issued = new Promise<void>((resolve) => {
        dispatched = resolve;
      });
      const onDispatch = jest.fn();
      fetchMock.mockImplementationOnce(() => {
        expect(onDispatch).toHaveBeenCalledTimes(1);
        dispatched();
        return response;
      });

      const pending = client.commitWithdraw(
        venueId,
        previewId,
        undefined,
        onDispatch,
      );
      expect(onDispatch).not.toHaveBeenCalled();
      await issued;
      expect(onDispatch).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      respond(createResponse({ json: { ok: true } }));
      await expect(pending).resolves.toEqual({ ok: true });
    });

    it('reads the receipt without a body or a signature', async () => {
      const { signRead } = bearerOnlyClient();
      fetchMock.mockResolvedValueOnce(createResponse({ json: { ok: true } }));

      await client.observeWithdraw(venueId, previewId);

      const [url, init] = fetchMock.mock.calls[0];
      const parsed = new URL(url as string);
      expect(parsed.pathname).toBe(
        `/api/v1/venues/kalshi/withdrawals/${previewId}`,
      );
      expect(parsed.search).toBe('');
      expect(init).toMatchObject({ method: 'GET' });
      expect(signRead).not.toHaveBeenCalled();
    });

    it('does not send a quote whose signal aborted while the token resolved', async () => {
      bearerOnlyClient();
      const controller = new AbortController();
      controller.abort();

      await expect(
        client.fetchWithdrawPreview(
          venueId,
          { sweepAll: true },
          { signal: controller.signal },
        ),
      ).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    /** Answers only when the request's own signal aborts, so a never-settling
     * transport can prove the client's deadline is what ended the wait. */
    const hangingFetch = (onSignal: (signal: AbortSignal) => void): jest.Mock =>
      jest.fn((_url: string, init?: RequestInit) => {
        const signal = init?.signal as AbortSignal;
        onSignal(signal);
        return new Promise<Response>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const error = new Error('The request was aborted.');
            error.name = 'AbortError';
            reject(error);
          });
        });
      }) as unknown as jest.Mock;

    it('aborts an in-flight commit after its own 30 second deadline', async () => {
      jest.useFakeTimers();
      try {
        bearerOnlyClient();
        let requestSignal: AbortSignal | undefined;
        fetchMock.mockImplementation(
          hangingFetch((signal) => {
            requestSignal = signal;
          }),
        );

        const pending = client.commitWithdraw(venueId, previewId);
        const rejected = pending.catch((error: unknown): unknown => error);
        await jest.advanceTimersByTimeAsync(0);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(requestSignal?.aborted).toBe(false);

        await jest.advanceTimersByTimeAsync(30_000);

        expect(requestSignal?.aborted).toBe(true);
        await expect(rejected).resolves.toMatchObject({ name: 'AbortError' });
      } finally {
        jest.useRealTimers();
      }
    });

    it('aborts an in-flight observation after its own 15 second deadline', async () => {
      jest.useFakeTimers();
      try {
        bearerOnlyClient();
        let requestSignal: AbortSignal | undefined;
        fetchMock.mockImplementation(
          hangingFetch((signal) => {
            requestSignal = signal;
          }),
        );

        const pending = client.observeWithdraw(venueId, previewId);
        const rejected = pending.catch((error: unknown): unknown => error);
        await jest.advanceTimersByTimeAsync(0);

        expect(requestSignal?.aborted).toBe(false);

        await jest.advanceTimersByTimeAsync(15_000);

        expect(requestSignal?.aborted).toBe(true);
        await expect(rejected).resolves.toMatchObject({ name: 'AbortError' });
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
