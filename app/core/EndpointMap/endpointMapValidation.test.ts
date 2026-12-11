import { validateEndpointMapDocument } from './endpointMapValidation';
import endpointMapSnapshot from './endpointMapSnapshot.json';

const NO_KEYS = { publicKeys: {} };

const SUFFIX_RULE = {
  match: { suffix: '.cx.metamask.io' },
  to: { suffix: '.cn.metamask.io' },
};
const MAINNET_RULE = {
  match: { exact: 'mainnet.infura.io' },
  to: { host: 'cn-mainnet.metamask.io' },
};

function createDocument(
  rules: unknown[] = [SUFFIX_RULE, MAINNET_RULE],
  overrides: Record<string, unknown> = {},
) {
  return {
    schemaVersion: '1.0.0',
    enabled: true,
    maps: { china: { rules } },
    ...overrides,
  };
}

// Signed by mm-config-registry with the Ed25519 seed 0x07 * 32.
const SIGNED_DOCUMENT = {
  ...createDocument(),
  version: 'abc123',
  timestamp: 1704067200000,
  keyId: 'test-key',
  signature:
    '9pE7nKH0B8gcAxjReF1/MA60irg8RBAPi/J8UNzae1WHu3tQn8CWeAAGCSU6m84Fd6J6zFYmN+LfGhN66CFSBw==',
};
const WITH_KEYS = {
  publicKeys: {
    'test-key':
      'ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c',
  },
};

function reasonFor(raw: unknown, options = NO_KEYS): string | undefined {
  const result = validateEndpointMapDocument(raw, options);
  return result.ok ? undefined : result.reason;
}

describe('validateEndpointMapDocument', () => {
  it('accepts a wildcard suffix rule and an exact mainnet rule', () => {
    const document = createDocument();

    expect(validateEndpointMapDocument(document, NO_KEYS)).toEqual({
      ok: true,
      document,
    });
  });

  it('accepts one exact rule per API host and a gateway path prefix', () => {
    expect(
      reasonFor(
        createDocument([
          {
            match: { exact: 'price.api.cx.metamask.io' },
            to: { host: 'cn-price-api.metamask.io' },
          },
          {
            match: { exact: 'token.api.cx.metamask.io' },
            to: { host: 'cn-api.metamask.io' },
            pathPrefix: '/token',
          },
        ]),
      ),
    ).toBeUndefined();
  });

  it('accepts the bundled snapshot', () => {
    expect(reasonFor(endpointMapSnapshot)).toBeUndefined();
  });

  it('tolerates unknown top-level fields from a newer minor version', () => {
    expect(
      reasonFor(
        createDocument(undefined, { schemaVersion: '1.4.0', notes: 'x' }),
      ),
    ).toBeUndefined();
  });

  it.each([
    ['not an object', []],
    [
      'a missing schemaVersion',
      { enabled: true, maps: { china: { rules: [] } } },
    ],
    [
      'an unsupported major version',
      createDocument([], { schemaVersion: '2.0.0' }),
    ],
    ['a non-boolean enabled', createDocument([], { enabled: 'yes' })],
    [
      'missing china rules',
      { schemaVersion: '1.0.0', enabled: true, maps: {} },
    ],
    ['a non-string version', createDocument([], { version: 1 })],
    ['a non-number timestamp', createDocument([], { timestamp: '1' })],
  ])('rejects %s', (_name, raw) => {
    expect(reasonFor(raw)).toBeDefined();
  });

  describe('rules', () => {
    it.each([
      [
        'a target outside MetaMask-owned domains',
        {
          match: { exact: 'price.api.cx.metamask.io' },
          to: { host: 'cn.example.com' },
        },
      ],
      [
        'a look-alike target domain',
        {
          match: { exact: 'price.api.cx.metamask.io' },
          to: { host: 'evilmetamask.io' },
        },
      ],
      [
        'a suffix target outside MetaMask-owned domains',
        {
          match: { suffix: '.cx.metamask.io' },
          to: { suffix: '.cx.example.com' },
        },
      ],
      [
        'a target that loops back to a default-map host',
        {
          match: { exact: 'price.api.cx.metamask.io' },
          to: { host: 'token.api.cx.metamask.io' },
        },
      ],
      [
        'a match host outside the default map',
        {
          match: { exact: 'portfolio.metamask.io' },
          to: { host: 'cn.metamask.io' },
        },
      ],
      [
        'a match suffix outside the default map',
        {
          match: { suffix: '.metamask.io' },
          to: { suffix: '.cn.metamask.io' },
        },
      ],
      [
        'an override of the pinned client-config host',
        {
          match: { exact: 'client-config.api.cx.metamask.io' },
          to: { host: 'cn.metamask.io' },
        },
      ],
      [
        'a suffix target on an exact match',
        {
          match: { exact: 'price.api.cx.metamask.io' },
          to: { suffix: '.cn.metamask.io' },
        },
      ],
      [
        'both exact and suffix',
        {
          match: { exact: 'a.cx.metamask.io', suffix: '.cx.metamask.io' },
          to: { host: 'cn.metamask.io' },
        },
      ],
      [
        'a target with a port',
        {
          match: { exact: 'price.api.cx.metamask.io' },
          to: { host: 'cn.metamask.io:8443' },
        },
      ],
      [
        'an uppercase target',
        {
          match: { exact: 'price.api.cx.metamask.io' },
          to: { host: 'CN.metamask.io' },
        },
      ],
      [
        'an invalid path prefix',
        { ...MAINNET_RULE, pathPrefix: 'no-leading-slash' },
      ],
      ['an unknown rule field', { ...MAINNET_RULE, priority: 1 }],
      ['a non-object rule', 'rule'],
    ])('rejects the whole document for %s', (_name, rule) => {
      expect(reasonFor(createDocument([SUFFIX_RULE, rule]))).toBeDefined();
    });
  });

  describe('probeUrl', () => {
    it('accepts an https URL on a CX host', () => {
      expect(
        reasonFor(
          createDocument([], {
            probeUrl: 'https://digest.api.cx.metamask.io/health?x=1',
          }),
        ),
      ).toBeUndefined();
    });

    it.each([
      'http://digest.api.cx.metamask.io/health',
      'https://example.com/health',
      'https://user@digest.api.cx.metamask.io/health',
    ])('rejects %s', (probeUrl) => {
      expect(reasonFor(createDocument([], { probeUrl }))).toBeDefined();
    });
  });

  describe('signature', () => {
    it('is not required while no public key is bundled', () => {
      expect(reasonFor(createDocument())).toBeUndefined();
    });

    it('accepts a valid signature once keys are bundled', () => {
      expect(reasonFor(SIGNED_DOCUMENT, WITH_KEYS)).toBeUndefined();
    });

    it('rejects an unsigned document once keys are bundled', () => {
      expect(reasonFor(createDocument(), WITH_KEYS)).toMatch(/signature/);
    });

    it('rejects a tampered signed document', () => {
      expect(
        reasonFor({ ...SIGNED_DOCUMENT, enabled: false }, WITH_KEYS),
      ).toMatch(/signature/);
    });

    it('skips the signature check for the bundled snapshot', () => {
      expect(
        validateEndpointMapDocument(createDocument(), {
          ...WITH_KEYS,
          bundled: true,
        }).ok,
      ).toBe(true);
    });
  });
});
