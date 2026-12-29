import { summarizeApiCalls } from './summarizeApiCalls';
import type { NetworkLogEntry } from '../types';

const call = (
  url: string,
  status?: number,
  method = 'GET',
): NetworkLogEntry => ({ method, url, status });

const okCall = (url: string, method = 'GET'): NetworkLogEntry =>
  call(url, 200, method);

describe('summarizeApiCalls', () => {
  it('returns null when no capture was attempted', () => {
    expect(summarizeApiCalls(null, null)).toBeNull();
    expect(summarizeApiCalls(undefined)).toBeNull();
  });

  it('returns an error summary instead of zero requests when capture failed', () => {
    expect(summarizeApiCalls(null, 'HAR download failed')).toEqual({
      status: 'error',
      error: 'HAR download failed',
    });
  });

  it('prefers the capture error over any partial entries', () => {
    expect(summarizeApiCalls([okCall('https://a.test/x')], 'boom')).toEqual({
      status: 'error',
      error: 'boom',
    });
  });

  it('reports a captured empty log as zero requests', () => {
    expect(summarizeApiCalls([])).toEqual({
      status: 'captured',
      total: 0,
      unique: 0,
      duplicates: 0,
      failed: 0,
      byHost: {},
      byKind: {},
      app: { total: 0, unique: 0, duplicates: 0, failed: 0 },
      topEndpoints: [],
    });
  });

  it('counts total, unique and duplicates by method and sanitized URL', () => {
    const summary = summarizeApiCalls([
      okCall('https://api.example.com/v1/accounts?page=1'),
      okCall('https://api.example.com/v1/accounts?page=2'),
      okCall('https://api.example.com/v1/accounts', 'POST'),
      okCall('https://mainnet.infura.io/v3/0123456789abcdef0123456789abcdef'),
      okCall('https://mainnet.infura.io/v3/fedcba9876543210fedcba9876543210'),
    ]);

    expect(summary).toMatchObject({
      status: 'captured',
      total: 5,
      unique: 3,
      duplicates: 2,
    });
  });

  it('counts status >= 400, missing and zero statuses as failed', () => {
    const summary = summarizeApiCalls([
      call('https://a.test/ok', 200),
      call('https://a.test/redirect', 304),
      call('https://a.test/client', 404),
      call('https://a.test/server', 503),
      call('https://a.test/missing', undefined),
      call('https://a.test/aborted', 0),
    ]);

    expect(summary).toMatchObject({ status: 'captured', failed: 4 });
  });

  it('groups by lowercase host without port or credentials, most requests first', () => {
    const summary = summarizeApiCalls([
      okCall('https://b.test/one'),
      okCall('https://A.test:8443/one'),
      okCall('https://a.test/two'),
      okCall('https://user:pass@a.test/three'),
      okCall('not-a-url'),
      okCall(''),
    ]);

    expect(summary).toMatchObject({ status: 'captured' });
    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }
    expect(Object.entries(summary.byHost)).toEqual([
      ['a.test', 3],
      ['b.test', 1],
      ['not-a-url', 1],
      ['unknown', 1],
    ]);
  });

  it('lists the top endpoints by count with their failures', () => {
    const summary = summarizeApiCalls(
      [
        okCall('https://price.api.cx.metamask.io/rare'),
        call('https://price.api.cx.metamask.io/hot', 200),
        call('https://price.api.cx.metamask.io/hot', 500),
        call('https://price.api.cx.metamask.io/hot', 200),
        okCall('https://price.api.cx.metamask.io/warm'),
        okCall('https://price.api.cx.metamask.io/warm'),
      ],
      null,
      2,
    );

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }
    expect(summary.topEndpoints).toEqual([
      {
        method: 'GET',
        kind: 'app',
        url: 'price.api.cx.metamask.io/hot',
        count: 3,
        failed: 1,
      },
      {
        method: 'GET',
        kind: 'app',
        url: 'price.api.cx.metamask.io/warm',
        count: 2,
        failed: 0,
      },
    ]);
  });

  it('labels noise by kind, totals app requests separately and lists app endpoints first', () => {
    const summary = summarizeApiCalls(
      [
        okCall('http://localhost:8000/mock'),
        okCall('http://localhost:8000/mock'),
        okCall('http://localhost:8000/mock'),
        {
          method: 'OPTIONS',
          url: 'https://price.api.cx.metamask.io/x',
          status: 204,
        },
        okCall('https://o1.ingest.sentry.io/api/1/envelope/'),
        okCall('https://price.api.cx.metamask.io/x'),
        call('https://price.api.cx.metamask.io/x', 500),
        okCall('https://price.api.cx.metamask.io/y'),
      ],
      null,
      3,
    );

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }
    expect(summary.total).toBe(8);
    expect(summary.app).toEqual({
      total: 3,
      unique: 2,
      duplicates: 1,
      failed: 1,
    });
    expect(summary.byKind).toEqual({
      test_infra: 3,
      preflight: 1,
      telemetry: 1,
      app: 3,
    });
    expect(
      summary.topEndpoints.map(({ method, kind, url }) => [method, kind, url]),
    ).toEqual([
      ['GET', 'app', 'price.api.cx.metamask.io/x'],
      ['GET', 'app', 'price.api.cx.metamask.io/y'],
      ['GET', 'test_infra', 'localhost:8000/mock'],
    ]);
  });

  it('does not count proxy tunnel entries as failures, while counting status-0 RPC failures', () => {
    const summary = summarizeApiCalls([
      {
        method: 'CONNECT',
        url: 'https://price.api.cx.metamask.io:443',
        status: 0,
      },
      { method: 'GET', url: 'https://price.api.cx.metamask.io:443', status: 0 },
      { method: 'POST', url: 'polygon-rpc.com', status: 0 },
      { method: 'POST', url: 'https://cloudflare-eth.com', status: 0 },
      { method: 'POST', url: 'https://polygon-rpc.com/', status: 0 },
      okCall('https://price.api.cx.metamask.io/v2/spot-prices'),
    ]);

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }
    expect(summary.total).toBe(6);
    expect(summary.failed).toBe(3);
    expect(summary.app).toEqual({
      total: 4,
      unique: 4,
      duplicates: 0,
      failed: 3,
    });
    expect(summary.byKind).toEqual({ proxy_tunnel: 2, app: 4 });
  });

  it('records every endpoint by default so endpoint counts sum to total', () => {
    const calls = Array.from({ length: 15 }, (_, index) =>
      okCall(`https://price.api.cx.metamask.io/endpoint-${index}`),
    );

    const summary = summarizeApiCalls(calls);

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }
    expect(summary.unique).toBe(15);
    expect(summary.topEndpoints).toHaveLength(15);
    expect(summary.topEndpoints.reduce((sum, ep) => sum + ep.count, 0)).toBe(
      summary.total,
    );
  });
});
