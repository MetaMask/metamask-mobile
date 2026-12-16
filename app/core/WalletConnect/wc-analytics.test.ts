import { validate as uuidValidate, version as uuidVersion } from 'uuid';
import {
  getWalletConnectSessionId,
  resolveSessionMetricsOrigin,
} from './wc-analytics';

describe('getWalletConnectSessionId', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('returns a v5 UUID', () => {
    const sessionId = getWalletConnectSessionId('some-pairing-topic');

    expect(uuidValidate(sessionId)).toBe(true);
    expect(uuidVersion(sessionId)).toBe(5);
  });

  it('is deterministic for the same pairing topic', () => {
    // This is the property the whole attribution join depends on: the
    // connection event and the transaction events derive the id independently.
    const first = getWalletConnectSessionId('some-pairing-topic');
    const second = getWalletConnectSessionId('some-pairing-topic');

    expect(first).toBe(second);
  });

  it('returns different ids for different pairing topics', () => {
    const first = getWalletConnectSessionId('pairing-topic-a');
    const second = getWalletConnectSessionId('pairing-topic-b');

    expect(first).not.toBe(second);
  });

  it('does not leak the raw pairing topic', () => {
    const pairingTopic = 'a'.repeat(64);

    expect(getWalletConnectSessionId(pairingTopic)).not.toContain(pairingTopic);
  });
});

describe('resolveSessionMetricsOrigin', () => {
  it('reports only the origin of an http(s) self-reported URL', () => {
    // The URL is dapp self-reported, so its path, query, and fragment must
    // never reach analytics.
    expect(
      resolveSessionMetricsOrigin(
        'https://dapp.example/swap?referrer=x&token=secret#section',
        'channel-id-1',
      ),
    ).toBe('https://dapp.example');
  });

  it('keeps the port of a self-reported URL that carries one', () => {
    expect(
      resolveSessionMetricsOrigin('http://localhost:3000/app', 'channel-id-1'),
    ).toBe('http://localhost:3000');
  });

  it('reports the hashed session id when the session carries no self-reported URL', () => {
    expect(resolveSessionMetricsOrigin('', 'channel-id-1')).toBe(
      getWalletConnectSessionId('channel-id-1'),
    );
  });

  it('reports the hashed session id for an unparsable self-reported URL', () => {
    expect(resolveSessionMetricsOrigin('not a url', 'channel-id-1')).toBe(
      getWalletConnectSessionId('channel-id-1'),
    );
  });

  it('reports the hashed session id for a non-http(s) self-reported URL', () => {
    expect(
      resolveSessionMetricsOrigin(
        'ftp://files.example.com/pub',
        'channel-id-1',
      ),
    ).toBe(getWalletConnectSessionId('channel-id-1'));
  });

  it('never reports the raw channel id', () => {
    const channelId = 'b'.repeat(64);

    const metricsOrigin = resolveSessionMetricsOrigin('', channelId);

    expect(metricsOrigin).not.toContain(channelId);
    expect(metricsOrigin).toBe(getWalletConnectSessionId(channelId));
  });
});
