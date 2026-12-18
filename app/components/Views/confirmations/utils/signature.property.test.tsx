import React from 'react';
import { merge } from 'lodash';
import {
  Arbitrary,
  array,
  assert,
  bigInt,
  boolean,
  constant,
  constantFrom,
  integer,
  oneof,
  pre,
  property,
  record,
  shuffledSubarray,
  stringMatching,
  tuple,
  uniqueArray,
} from 'fast-check';
import { isObject } from '@metamask/utils';
import { SignTypedDataVersion, TypedDataUtils } from '@metamask/eth-sig-util';

import { strings } from '../../../../../locales/i18n';
import {
  encodeSignedBool,
  encodeSignedInteger,
  expectedPermitLabel,
  PermitLabel,
  readSignedMessage,
} from '../../../../util/test/typed-data-reference';
import { typedSignV4ConfirmationState } from '../../../../util/test/confirm-data-helpers';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { PRIMARY_TYPES_PERMIT } from '../constants/signatures';
import { TOKEN_ADDRESS } from '../constants/tokens';
import Title from '../components/title/title';
import {
  parseAndNormalizeSignTypedData,
  parseNormalizeAndSanitizeSignTypedData,
} from './signature';
import { preprocessTypedSignRequest } from './typed-sign-security';

jest.mock('../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(() => ({})),
}));

jest.mock('../hooks/ui/useFullScreenConfirmation', () => ({
  useFullScreenConfirmation: jest.fn(() => ({
    isFullScreenConfirmation: false,
  })),
}));

const REQUEST_ID = 'fb2029e1-b0ab-11ef-9227-05a11087c334';
const OTHER_TOKEN_ADDRESS = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

const ALLOWED_TOP_LEVEL_KEYS: ReadonlySet<string> = new Set([
  'types',
  'primaryType',
  'domain',
  'message',
  'metadata',
]);

const PERMIT_TITLES = [
  ['nft', strings('confirm.title.permit_NFTs')],
  ['revoke', strings('confirm.title.permit_revoke')],
  ['permit', strings('confirm.title.permit')],
] as const satisfies readonly (readonly [PermitLabel, string])[];

const PRIMARY_LEAF_NAMES = [
  'owner',
  'spender',
  'value',
  'nonce',
  'deadline',
  'allowed',
  'tokenId',
  'memo',
] as const;

const DETAIL_LEAF_NAMES = ['token', 'amount', 'value', 'memo'] as const;

const PRIMARY_LEAF_TYPES = {
  owner: 'address',
  spender: 'address',
  value: 'uint256',
  nonce: 'uint256',
  deadline: 'uint256',
  allowed: 'bool',
  tokenId: 'uint256',
  memo: 'string',
} as const satisfies Record<(typeof PRIMARY_LEAF_NAMES)[number], string>;

const DETAIL_LEAF_TYPES = {
  token: 'address',
  amount: 'uint256',
  value: 'uint256',
  memo: 'string',
} as const satisfies Record<(typeof DETAIL_LEAF_NAMES)[number], string>;

const DOMAIN_FIELDS = [
  { name: 'name', type: 'string' },
  { name: 'version', type: 'string' },
  { name: 'chainId', type: 'uint256' },
  { name: 'verifyingContract', type: 'address' },
] as const satisfies readonly { name: string; type: string }[];

/** Names an undeclared sibling can take, including the names the display reads. */
const DECOY_NAMES = [
  'value',
  'allowed',
  'tokenId',
  'message',
  'types',
  'domain',
  'primaryType',
  'memo',
  'extra',
] as const;

type DecoyName = (typeof DECOY_NAMES)[number];

/** What a generated payload may contain. */
interface Shape {
  /** Names an undeclared sibling can take. */
  decoyNames: readonly DecoyName[];
  /** Whether declared fields may use forms the signer coerces: "false", "0x0". */
  coercedForms: boolean;
  /** Whether the domain's verifyingContract may be the DAI token. */
  daiContract: boolean;
}

const EXTRA_TOP_LEVEL_KEYS = [
  'extra',
  'data',
  'signer',
  'Types',
  'domains',
  '__proto__',
  'constructor',
  '$schema',
] as const;

/** A JSON object member: the decoded key and the JSON text of its value. */
type Entry = readonly [key: string, valueText: string];

const entry = (key: string, valueText: string): Entry => [key, valueText];

const objectText = (entries: readonly Entry[]): string =>
  `{${entries.map(([key, text]) => `${JSON.stringify(key)}:${text}`).join(',')}}`;

const shuffled = (entries: Entry[]): Arbitrary<Entry[]> =>
  shuffledSubarray(entries, {
    minLength: entries.length,
    maxLength: entries.length,
  });

const SAFE_INTEGER_FLOOR = BigInt('100000000000000');
const SAFE_INTEGER_CEILING = BigInt(Number.MAX_SAFE_INTEGER);

/** Bare integers, including 15 or more digits up to 2^53-1. */
const bareInteger = oneof(
  constantFrom('0', '1', '3000'),
  integer({ min: 0, max: 1_000_000 }).map(String),
  bigInt({ min: SAFE_INTEGER_FLOOR, max: SAFE_INTEGER_CEILING }).map(String),
);

const integerLiteral = (shape: Shape) =>
  shape.coercedForms
    ? oneof(
        { weight: 3, arbitrary: bareInteger },
        { weight: 1, arbitrary: bareInteger.map((digits) => `"${digits}"`) },
        {
          weight: 1,
          arbitrary: constantFrom(
            '"0x0"',
            '"0x00"',
            '"0xff"',
            '"0x0de0b6b3a7640000"',
          ),
        },
      )
    : bareInteger;

const boolLiteral = (shape: Shape) =>
  shape.coercedForms
    ? constantFrom('true', 'false', '"true"', '"false"')
    : constantFrom('true', 'false');

const addressLiteral = oneof(
  constantFrom(TOKEN_ADDRESS.DAI, OTHER_TOKEN_ADDRESS).map((a) => `"${a}"`),
  array(constantFrom(...'0123456789abcdef'), {
    minLength: 40,
    maxLength: 40,
  }).map((digits) => `"0x${digits.join('')}"`),
);

/**
 * Strings carry characters that stand for JSON structure and fragments that
 * look like a `value` member. Runs of newlines are collapsed because the
 * display collapses them on purpose.
 */
const stringLiteral = array(
  oneof(
    constantFrom(
      'a',
      'B',
      '7',
      ' ',
      '"',
      '\\',
      '/',
      '{',
      '}',
      ':',
      ',',
      '\n',
      'é',
    ),
    constantFrom(
      '"value":123456789012345',
      '{"value":999999999999999}',
      '"message":{',
      '\\u0076alue',
    ),
  ),
  { maxLength: 6 },
).map((parts) => JSON.stringify(parts.join('').replace(/\n+/gu, '\n')));

const literalFor = (shape: Shape, type: string): Arbitrary<string> => {
  switch (type) {
    case 'address':
      return addressLiteral;
    case 'bool':
      return boolLiteral(shape);
    case 'string':
      return stringLiteral;
    default:
      return integerLiteral(shape);
  }
};

/** Values of undeclared members, including nested objects that hold a `value`. */
const decoyLiteral = (shape: Shape) =>
  oneof(
    integerLiteral(shape),
    boolLiteral(shape),
    stringLiteral,
    bareInteger.map((digits) => `{"value":${digits}}`),
    constantFrom('null', '[]', '[{"value":0}]', '{"value":"0"}'),
    ...(shape.decoyNames.includes('message')
      ? [bareInteger.map((digits) => `{"message":{"value":${digits}}}`)]
      : []),
  );

/** Members with a key the type does not declare. */
const undeclaredEntries = (shape: Shape, declared: readonly string[]) => {
  const names = shape.decoyNames.filter((name) => !declared.includes(name));
  return names.length === 0
    ? constant<Entry[]>([])
    : array(
        tuple(constantFrom(...names), decoyLiteral(shape)).map(([key, text]) =>
          entry(key, text),
        ),
        { maxLength: 4 },
      );
};

/** One or more members under the same key, so the last one decides. */
const duplicatedEntries = (key: string, literal: Arbitrary<string>) =>
  array(literal, { minLength: 1, maxLength: 3 }).map((texts) =>
    texts.map((text) => entry(key, text)),
  );

const detailObject = (
  shape: Shape,
  declared: readonly (typeof DETAIL_LEAF_NAMES)[number][],
) =>
  tuple(
    tuple(
      ...declared.map((name) =>
        duplicatedEntries(name, literalFor(shape, DETAIL_LEAF_TYPES[name])),
      ),
    ),
    undeclaredEntries(shape, declared),
  )
    .map(([declaredGroups, decoys]) => [...declaredGroups.flat(), ...decoys])
    .chain(shuffled)
    .map(objectText);

/**
 * Escapes some characters inside JSON string literals as \uXXXX, in keys and
 * values alike, without changing what JSON.parse reads.
 */
const escapeInsideStrings = (text: string, escapeSeed: number): string => {
  const isEscaped = (index: number) =>
    (Math.imul(escapeSeed + index, 2654435761) >>> 0) % 10 < 2;
  let result = '';
  let inString = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (!inString) {
      inString = char === '"';
      result += char;
    } else if (char === '\\') {
      result += char + text[i + 1];
      i += 1;
    } else if (char === '"') {
      inString = false;
      result += char;
    } else if (isEscaped(i)) {
      result += `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`;
    } else {
      result += char;
    }
  }
  return result;
};

interface Payload {
  text: string;
  version: 'V3' | 'V4';
}

/**
 * A V3 or V4 permit payload with declared and undeclared message fields,
 * duplicate and escaped keys, nested value objects, and optionally members
 * under top-level keys outside the typed-data schema.
 */
const payloadArb = (
  shape: Shape,
  extraTopLevelEntries: Arbitrary<Entry[]>,
): Arbitrary<Payload> =>
  record({
    version: constantFrom('V3' as const, 'V4' as const),
    primaryType: constantFrom(...PRIMARY_TYPES_PERMIT),
    leaves: uniqueArray(constantFrom(...PRIMARY_LEAF_NAMES), {
      maxLength: 8,
    }),
    detailsKind: constantFrom('none', 'struct', 'array'),
    detailLeaves: uniqueArray(constantFrom(...DETAIL_LEAF_NAMES), {
      maxLength: 4,
    }),
    verifyingContract: constantFrom(
      ...(shape.daiContract
        ? [TOKEN_ADDRESS.DAI, OTHER_TOKEN_ADDRESS]
        : [OTHER_TOKEN_ADDRESS]),
    ),
    hasMetadata: boolean(),
  }).chain((model) => {
    const detailsKind =
      model.version === 'V3' && model.detailsKind === 'array'
        ? 'struct'
        : model.detailsKind;
    const declaredMessage: string[] = [
      ...model.leaves,
      ...(detailsKind === 'none' ? [] : ['details']),
    ];
    const detailsLiteral =
      detailsKind === 'array'
        ? array(detailObject(shape, model.detailLeaves), { maxLength: 2 }).map(
            (items) => `[${items.join(',')}]`,
          )
        : detailObject(shape, model.detailLeaves);

    const messageEntries = tuple(
      tuple(
        ...model.leaves.map((name) =>
          duplicatedEntries(name, literalFor(shape, PRIMARY_LEAF_TYPES[name])),
        ),
      ),
      detailsKind === 'none'
        ? constant<Entry[]>([])
        : duplicatedEntries('details', detailsLiteral),
      undeclaredEntries(shape, declaredMessage),
    )
      .map(([leafGroups, details, decoys]) => [
        ...leafGroups.flat(),
        ...details,
        ...decoys,
      ])
      .chain(shuffled)
      .map(objectText);

    const domainEntries = tuple(
      undeclaredEntries(
        shape,
        DOMAIN_FIELDS.map(({ name }) => name),
      ),
    )
      .map(([decoys]) => [
        entry('name', '"Token"'),
        entry('version', '"1"'),
        entry('chainId', '1'),
        entry('verifyingContract', JSON.stringify(model.verifyingContract)),
        ...decoys,
      ])
      .chain(shuffled)
      .map(objectText);

    const messages = tuple(
      messageEntries,
      array(undeclaredEntries(shape, declaredMessage).map(objectText), {
        maxLength: 1,
      }),
    );
    const domains = tuple(
      domainEntries,
      array(undeclaredEntries(shape, []).map(objectText), {
        maxLength: 1,
      }),
    );

    const typesText = objectText([
      entry('EIP712Domain', JSON.stringify(DOMAIN_FIELDS)),
      entry(
        model.primaryType,
        JSON.stringify([
          ...model.leaves.map((name) => ({
            name,
            type: PRIMARY_LEAF_TYPES[name],
          })),
          ...(detailsKind === 'none'
            ? []
            : [
                {
                  name: 'details',
                  type:
                    detailsKind === 'array'
                      ? 'PermitDetails[]'
                      : 'PermitDetails',
                },
              ]),
        ]),
      ),
      entry(
        'PermitDetails',
        JSON.stringify(
          model.detailLeaves.map((name) => ({
            name,
            type: DETAIL_LEAF_TYPES[name],
          })),
        ),
      ),
    ]);

    return tuple(
      messages,
      domains,
      extraTopLevelEntries,
      integer({ min: 0, max: 0x7fffffff }),
    ).chain(
      ([
        [message, decoyMessages],
        [domain, decoyDomains],
        extras,
        escapeSeed,
      ]) =>
        shuffled([
          entry('types', typesText),
          entry('primaryType', JSON.stringify(model.primaryType)),
          entry('domain', domain),
          ...decoyDomains.map((text) => entry('domain', text)),
          entry('message', message),
          ...decoyMessages.map((text) => entry('message', text)),
          ...(model.hasMetadata ? [entry('metadata', '{"value":"0"}')] : []),
          ...extras,
        ])
          .map(objectText)
          .map((text) => ({
            text: escapeInsideStrings(text, escapeSeed),
            version: model.version,
          })),
    );
  });

const withoutExtraKeys = (shape: Shape) =>
  payloadArb(shape, constant<Entry[]>([]));

const extraKeyArb = oneof(
  constantFrom(...EXTRA_TOP_LEVEL_KEYS),
  stringMatching(/^[a-z][a-zA-Z0-9]{0,8}$/u).filter(
    (key) => !ALLOWED_TOP_LEVEL_KEYS.has(key),
  ),
);

const withExtraKeys = (shape: Shape) =>
  payloadArb(
    shape,
    array(
      tuple(extraKeyArb, decoyLiteral(shape)).map(([key, text]) =>
        entry(key, text),
      ),
      {
        minLength: 1,
        maxLength: 2,
      },
    ),
  );

const stateFor = ({ text, version }: Payload) =>
  merge({}, typedSignV4ConfirmationState, {
    engine: {
      backgroundState: {
        ApprovalController: {
          pendingApprovals: {
            [REQUEST_ID]: { requestData: { data: text, version } },
          },
        },
        SignatureController: {
          signatureRequests: {
            [REQUEST_ID]: { messageParams: { data: text, version } },
          },
        },
      },
    },
  });

/** Maps numbers to their decimal text, since the display shows `value` as text. */
const asDisplayed = (value: unknown): unknown => {
  if (typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(asDisplayed);
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, asDisplayed(child)]),
    );
  }
  return value;
};

/** Drops the `{ value, type }` wrappers the sanitizer puts around each field. */
const unwrapSanitized = (node: unknown): unknown => {
  if (!isObject(node) || !('value' in node) || !('type' in node)) {
    return node;
  }
  const { value } = node;
  if (Array.isArray(value)) {
    return value.map(unwrapSanitized);
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        unwrapSanitized(child),
      ]),
    );
  }
  return value;
};

const shownTitles = (payload: Payload): PermitLabel[] => {
  const { queryByText, unmount } = renderWithProvider(<Title />, {
    state: stateFor(payload),
  });
  const shown = PERMIT_TITLES.filter(
    ([, title]) => queryByText(title) !== null,
  ).map(([label]) => label);
  unmount();
  return shown;
};

/**
 * Payloads that each reproduce one defect fixed before, tried on every run
 * besides the generated ones: a nested `value` object, an undeclared Permit2
 * `value` sibling, and a duplicate `value` key.
 */
const regressionPayload = (
  primaryType: string,
  primaryFields: readonly { name: string; type: string }[],
  messageText: string,
  verifyingContract: string = OTHER_TOKEN_ADDRESS,
): [Payload] => [
  {
    version: 'V4',
    text: `{"types":{"EIP712Domain":${JSON.stringify(DOMAIN_FIELDS)},"${primaryType}":${JSON.stringify(primaryFields)},"PermitDetails":${JSON.stringify(
      [
        { name: 'token', type: 'address' },
        { name: 'amount', type: 'uint256' },
        { name: 'value', type: 'uint256' },
      ],
    )}},"primaryType":"${primaryType}","domain":{"name":"Token","version":"1","chainId":1,"verifyingContract":"${verifyingContract}"},"message":${messageText}}`,
  },
];

const REGRESSION_PAYLOADS = [
  regressionPayload(
    'Permit',
    [
      { name: 'details', type: 'PermitDetails' },
      { name: 'value', type: 'uint256' },
    ],
    '{"details":{"value":100000000000000},"value":3000}',
  ),
  regressionPayload(
    'PermitBatch',
    [
      { name: 'details', type: 'PermitDetails[]' },
      { name: 'spender', type: 'address' },
    ],
    `{"details":[{"token":"${OTHER_TOKEN_ADDRESS}","amount":1}],"spender":"${OTHER_TOKEN_ADDRESS}","value":"0"}`,
  ),
  regressionPayload(
    'Permit',
    [{ name: 'value', type: 'uint256' }],
    '{"value":100000000000000,"value":3000}',
  ),
];

const NO_DECOYS = [] as const satisfies readonly DecoyName[];

/** Each name alone, so a failure names the undeclared field that caused it. */
const DECOY_CASES = [
  ['no undeclared field', NO_DECOYS],
  ...DECOY_NAMES.map((name) => [`undeclared ${name}`, [name]] as const),
  ['every undeclared name together', DECOY_NAMES],
] as const satisfies readonly (readonly [string, readonly DecoyName[]])[];

/**
 * The names the title reads, on a non-DAI contract and on any contract. DAI
 * permits also read `allowed`, so they are a separate case.
 */
const LABEL_DECOY_CASES = [
  ['undeclared value, non-DAI contract', ['value'], false],
  ['undeclared allowed, non-DAI contract', ['allowed'], false],
  ['undeclared tokenId, non-DAI contract', ['tokenId'], false],
  ['undeclared value, any contract', ['value'], true],
  ['undeclared allowed, any contract', ['allowed'], true],
  ['undeclared tokenId, any contract', ['tokenId'], true],
  ['every undeclared name together, any contract', DECOY_NAMES, true],
] as const satisfies readonly (readonly [
  string,
  readonly DecoyName[],
  boolean,
])[];

describe('Typed sign display against the signed values', () => {
  describe.each(DECOY_CASES)('with %s', (_name, decoyNames) => {
    const payloads = withoutExtraKeys({
      decoyNames,
      coercedForms: true,
      daiContract: true,
    });

    it('shows, for each declared field, the value the signer reads, and no other field', () => {
      assert(
        property(payloads, ({ text }) => {
          const signed = readSignedMessage(text);
          const { sanitizedMessage } = parseNormalizeAndSanitizeSignTypedData(
            preprocessTypedSignRequest(text),
          );

          expect(asDisplayed(unwrapSanitized(sanitizedMessage))).toEqual(
            asDisplayed(signed?.fields),
          );
        }),
        { numRuns: 100, examples: REGRESSION_PAYLOADS },
      );
    });

    it('derives message.value as the value the signer reads', () => {
      assert(
        property(payloads, ({ text }) => {
          const signed = readSignedMessage(text);
          const { message } = parseAndNormalizeSignTypedData(
            preprocessTypedSignRequest(text),
          );

          if (signed?.fields.value !== undefined) {
            expect(asDisplayed(message.value)).toEqual(
              asDisplayed(signed.fields.value),
            );
          }
        }),
        { numRuns: 100, examples: REGRESSION_PAYLOADS },
      );
    });
  });

  describe.each(LABEL_DECOY_CASES)(
    'with %s',
    (_name, decoyNames, daiContract) => {
      it('shows the permit title the signed values give', () => {
        assert(
          property(
            withoutExtraKeys({ decoyNames, coercedForms: false, daiContract }),
            (payload) => {
              const signed = readSignedMessage(payload.text);
              if (signed === undefined) {
                throw new Error('The generated payload is not typed data');
              }

              expect(
                shownTitles({
                  ...payload,
                  text: preprocessTypedSignRequest(payload.text),
                }),
              ).toEqual([expectedPermitLabel(signed, TOKEN_ADDRESS.DAI)]);
            },
          ),
          { numRuns: 40, examples: REGRESSION_PAYLOADS },
        );
      });
    },
  );

  it('shows the permit title the coerced value of a declared bool or integer gives', () => {
    assert(
      property(
        withoutExtraKeys({
          decoyNames: NO_DECOYS,
          coercedForms: true,
          daiContract: true,
        }),
        (payload) => {
          const signed = readSignedMessage(payload.text);
          if (signed === undefined) {
            throw new Error('The generated payload is not typed data');
          }

          expect(
            shownTitles({
              ...payload,
              text: preprocessTypedSignRequest(payload.text),
            }),
          ).toEqual([expectedPermitLabel(signed, TOKEN_ADDRESS.DAI)]);
        },
      ),
      {
        numRuns: 200,
        examples: [
          regressionPayload(
            'Permit',
            [{ name: 'allowed', type: 'bool' }],
            '{"allowed":"false"}',
            TOKEN_ADDRESS.DAI,
          ),
        ],
      },
    );
  });

  it('rejects a payload with a top-level key outside types, primaryType, domain, message and metadata', () => {
    assert(
      property(
        withExtraKeys({
          decoyNames: DECOY_NAMES,
          coercedForms: true,
          daiContract: true,
        }),
        ({ text }) => {
          const keys = Object.keys(JSON.parse(text));
          pre(keys.some((key) => !ALLOWED_TOP_LEVEL_KEYS.has(key)));

          expect(() => preprocessTypedSignRequest(text)).toThrow();
        },
      ),
      { numRuns: 300 },
    );
  });

  it('keeps what the signer reads when it accepts a payload', () => {
    assert(
      property(
        withoutExtraKeys({
          decoyNames: DECOY_NAMES,
          coercedForms: true,
          daiContract: true,
        }),
        ({ text }) => {
          expect(JSON.parse(preprocessTypedSignRequest(text))).toEqual(
            JSON.parse(text),
          );
        },
      ),
      { numRuns: 300 },
    );
  });

  describe('reference', () => {
    const permitTypedData = (allowed: unknown, value: unknown) => ({
      types: {
        EIP712Domain: [{ name: 'name', type: 'string' }],
        Permit: [
          { name: 'allowed', type: 'bool' },
          { name: 'value', type: 'uint256' },
        ],
      },
      primaryType: 'Permit' as const,
      domain: { name: 'Token' },
      message: { allowed, value },
    });

    it('encodes bool and integer values as the signer does', () => {
      assert(
        property(
          constantFrom(true, false, 'true', 'false'),
          constantFrom(
            0,
            1,
            3000,
            '0',
            '0x0',
            '0xff',
            9007199254740991,
            123456789012345,
          ),
          (allowed, value) => {
            const hash = (a: unknown, v: unknown) =>
              TypedDataUtils.eip712Hash(
                permitTypedData(a, v),
                SignTypedDataVersion.V4,
              );

            expect(hash(allowed, value)).toEqual(
              hash(encodeSignedBool(allowed), encodeSignedInteger(value)),
            );
          },
        ),
      );
    });

    it('treats values the signer rejects as not encoded', () => {
      for (const allowed of ['yes', 1, 0, '', null]) {
        expect(encodeSignedBool(allowed)).toBeUndefined();
        expect(() =>
          TypedDataUtils.eip712Hash(
            permitTypedData(allowed, 1),
            SignTypedDataVersion.V4,
          ),
        ).toThrow();
      }
    });
  });
});
