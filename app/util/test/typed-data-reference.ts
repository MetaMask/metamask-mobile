import { isObject } from '@metamask/utils';

// What the signer encodes in an EIP-712 payload: `JSON.parse` text (last duplicate key wins),
// only the fields `types[primaryType]` declares, coerced as `@metamask/eth-sig-util` v11 does.

export interface TypedField {
  name: string;
  type: string;
}

type TypeDefinitions = Record<string, TypedField[]>;

export interface SignedMessage {
  primaryType: string;
  /** Value of each declared field of `types[primaryType]` that is present. */
  fields: Record<string, unknown>;
  /** Value of each declared field of `types.EIP712Domain` that is present. */
  domain: Record<string, unknown>;
}

export type PermitLabel = 'nft' | 'revoke' | 'permit';

const isTypedField = (value: unknown): value is TypedField =>
  isObject(value) &&
  typeof value.name === 'string' &&
  typeof value.type === 'string';

const isTypeDefinitions = (value: unknown): value is TypeDefinitions =>
  isObject(value) &&
  Object.values(value).every(
    (fields) => Array.isArray(fields) && fields.every(isTypedField),
  );

function readField(
  types: TypeDefinitions,
  type: string,
  value: unknown,
): unknown {
  if (type.endsWith(']')) {
    const elementType = type.slice(0, type.lastIndexOf('['));
    return Array.isArray(value)
      ? value.map((item) => readField(types, elementType, item))
      : value;
  }
  if (types[type] !== undefined) {
    return readStruct(types, type, value);
  }
  return value;
}

function readStruct(
  types: TypeDefinitions,
  typeName: string,
  value: unknown,
): Record<string, unknown> {
  const declared: Record<string, unknown> = {};
  if (!isObject(value)) {
    return declared;
  }
  for (const field of types[typeName] ?? []) {
    const fieldValue = value[field.name];
    if (fieldValue !== undefined) {
      declared[field.name] = readField(types, field.type, fieldValue);
    }
  }
  return declared;
}

/** The value the signer encodes for each declared field, or undefined when the text is not typed data. */
export function readSignedMessage(text: string): SignedMessage | undefined {
  const root: unknown = JSON.parse(text);
  if (!isObject(root)) {
    return undefined;
  }
  const { types, primaryType, message, domain } = root;
  if (!isTypeDefinitions(types) || typeof primaryType !== 'string') {
    return undefined;
  }
  return {
    primaryType,
    fields: readStruct(types, primaryType, message),
    domain: readStruct(types, 'EIP712Domain', domain),
  };
}

/** A `bool` field's encoded value: a boolean or the strings "true" and "false"; undefined when rejected. */
export function encodeSignedBool(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return undefined;
}

/** An integer field's encoded value: BigInt of a number or a decimal or 0x string; undefined when rejected. */
export function encodeSignedInteger(value: unknown): bigint | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return undefined;
  }
  try {
    return BigInt(value);
  } catch {
    return undefined;
  }
}

/** The label the signed values give: NFT if `tokenId` is signed, revoke if `value` is zero or DAI `allowed` is false, else permit. */
export function expectedPermitLabel(
  signed: SignedMessage,
  daiAddress: string,
): PermitLabel {
  const { fields, domain } = signed;
  if (fields.tokenId !== undefined) {
    return 'nft';
  }
  const isDai =
    typeof domain.verifyingContract === 'string' &&
    domain.verifyingContract.toLowerCase() === daiAddress.toLowerCase();
  const isDaiRevoke = isDai && encodeSignedBool(fields.allowed) === false;
  const isZeroValueRevoke = encodeSignedInteger(fields.value) === BigInt(0);
  return isDaiRevoke || isZeroValueRevoke ? 'revoke' : 'permit';
}
