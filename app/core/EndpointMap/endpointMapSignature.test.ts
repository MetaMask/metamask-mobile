import {
  canonicalJson,
  getSigningPayload,
  verifyEndpointMapSignature,
} from './endpointMapSignature';

// Produced by mm-config-registry `signEndpointMap` with the Ed25519 seed
// 0x07 * 32 (see `matches the cross-client signing vector` in
// scripts/endpoint-map-pipeline.test.js). Both sides must agree byte for byte.
const SIGNED_VECTOR = {
  schemaVersion: '1.0.0',
  enabled: true,
  maps: {
    china: {
      rules: [
        {
          match: { suffix: '.cx.metamask.io' },
          to: { suffix: '.cn.metamask.io' },
        },
        {
          match: { exact: 'mainnet.infura.io' },
          to: { host: 'cn-mainnet.metamask.io' },
        },
      ],
    },
  },
  version: 'abc123',
  timestamp: 1704067200000,
  keyId: 'test-key',
  signature:
    '9pE7nKH0B8gcAxjReF1/MA60irg8RBAPi/J8UNzae1WHu3tQn8CWeAAGCSU6m84Fd6J6zFYmN+LfGhN66CFSBw==',
};
const PUBLIC_KEYS = {
  'test-key':
    'ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c',
};

describe('canonicalJson', () => {
  it('sorts keys at every level and drops whitespace', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { f: 1, e: 0 }], c: 'x' } })).toBe(
      '{"a":{"c":"x","d":[2,{"e":0,"f":1}]},"b":1}',
    );
  });

  it('sorts keys by UTF-16 code unit, not locale', () => {
    expect(canonicalJson({ b: 1, é: 2, B: 3, a: 4 })).toBe(
      '{"B":3,"a":4,"b":1,"é":2}',
    );
  });

  it('skips undefined properties like JSON.stringify', () => {
    expect(canonicalJson({ a: undefined, b: null })).toBe('{"b":null}');
  });
});

describe('getSigningPayload', () => {
  it('leaves out keyId and signature', () => {
    const payload = getSigningPayload(SIGNED_VECTOR);

    expect(payload).not.toContain('keyId');
    expect(payload).not.toContain('signature');
    expect(payload.startsWith('{"enabled":true,"maps":')).toBe(true);
  });
});

describe('verifyEndpointMapSignature', () => {
  it('accepts the registry test vector', () => {
    expect(verifyEndpointMapSignature(SIGNED_VECTOR, PUBLIC_KEYS)).toBe(true);
  });

  it('accepts the vector regardless of key order', () => {
    const reordered = Object.fromEntries(
      Object.entries(SIGNED_VECTOR).reverse(),
    );

    expect(verifyEndpointMapSignature(reordered, PUBLIC_KEYS)).toBe(true);
  });

  it('rejects a changed rule', () => {
    const tampered = {
      ...SIGNED_VECTOR,
      maps: {
        china: {
          rules: [
            {
              match: { suffix: '.cx.metamask.io' },
              to: { suffix: '.evil.metamask.io' },
            },
          ],
        },
      },
    };

    expect(verifyEndpointMapSignature(tampered, PUBLIC_KEYS)).toBe(false);
  });

  it('rejects a changed timestamp', () => {
    expect(
      verifyEndpointMapSignature(
        { ...SIGNED_VECTOR, timestamp: SIGNED_VECTOR.timestamp + 1 },
        PUBLIC_KEYS,
      ),
    ).toBe(false);
  });

  it('rejects an unknown key id', () => {
    expect(
      verifyEndpointMapSignature(
        { ...SIGNED_VECTOR, keyId: 'other-key' },
        PUBLIC_KEYS,
      ),
    ).toBe(false);
  });

  it('rejects an inherited key id', () => {
    expect(
      verifyEndpointMapSignature(
        { ...SIGNED_VECTOR, keyId: 'toString' },
        PUBLIC_KEYS,
      ),
    ).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['not base64', '!!!'],
    ['too short', 'AAAA'],
  ])('rejects a %s signature', (_name, signature) => {
    expect(
      verifyEndpointMapSignature({ ...SIGNED_VECTOR, signature }, PUBLIC_KEYS),
    ).toBe(false);
  });

  it('rejects a malformed public key', () => {
    expect(
      verifyEndpointMapSignature(SIGNED_VECTOR, { 'test-key': 'zz' }),
    ).toBe(false);
  });
});
