import type { Identifier } from '@metamask/mfa-recovery-controller';
import {
  findMissingIdentifiers,
  isIdentifierEnrolled,
  pickAuthorizingIdentifier,
  withAuthCopies,
  withIdentifierRemoved,
  withIdentifiersAdded,
} from './identifier-set';

const SIWE: Identifier = {
  type: 'siwe',
  namespace: 'metamask.io:1',
  value: '0xabc',
};
const PASSKEY: Identifier = {
  type: 'passkey',
  namespace: 'auth.example',
  value: 'credential',
};
const OTHER_PASSKEY: Identifier = { ...PASSKEY, value: 'other-credential' };
const AUTH_PASSKEY: Identifier = {
  ...PASSKEY,
  verifier: { rpId: 'auth.example' },
};
const SOCIAL: Identifier = {
  type: 'social',
  namespace: 'https://accounts.google.com',
  value: 'google-user',
};
const OTHER_SOCIAL: Identifier = { ...SOCIAL, value: 'other-user' };

describe('isIdentifierEnrolled', () => {
  it('matches a passkey by identity', () => {
    expect(isIdentifierEnrolled([SIWE, PASSKEY], PASSKEY)).toBe(true);
    expect(isIdentifierEnrolled([SIWE, PASSKEY], OTHER_PASSKEY)).toBe(false);
  });

  it('matches other identifiers by type', () => {
    expect(isIdentifierEnrolled([SIWE, SOCIAL], OTHER_SOCIAL)).toBe(true);
  });
});

describe('withAuthCopies', () => {
  it("swaps in Auth's copy and keeps identifiers Auth did not return", () => {
    expect(withAuthCopies([SIWE, PASSKEY], [AUTH_PASSKEY])).toStrictEqual([
      SIWE,
      AUTH_PASSKEY,
    ]);
  });
});

describe('findMissingIdentifiers', () => {
  it('returns the desired identifiers that are not enrolled', () => {
    expect(
      findMissingIdentifiers([SIWE, SOCIAL], [SIWE, SOCIAL, PASSKEY]),
    ).toStrictEqual([PASSKEY]);
  });
});

describe('withIdentifiersAdded', () => {
  it('appends every addition in order', () => {
    expect(
      withIdentifiersAdded([SIWE, SOCIAL], [PASSKEY, OTHER_PASSKEY]),
    ).toStrictEqual([SIWE, SOCIAL, PASSKEY, OTHER_PASSKEY]);
  });

  it('rejects an addition that is already enrolled', () => {
    expect(() => withIdentifiersAdded([SIWE, PASSKEY], [PASSKEY])).toThrow(
      expect.objectContaining({ code: 'identifier_already_enrolled' }),
    );
  });

  it('rejects an addition repeated within the batch', () => {
    expect(() =>
      withIdentifiersAdded([SIWE, SOCIAL], [PASSKEY, PASSKEY]),
    ).toThrow(expect.objectContaining({ code: 'identifier_already_enrolled' }));
  });

  it('rejects a second identifier of a non-passkey type', () => {
    expect(() => withIdentifiersAdded([SIWE, SOCIAL], [OTHER_SOCIAL])).toThrow(
      expect.objectContaining({ code: 'identifier_already_enrolled' }),
    );
  });
});

describe('withIdentifierRemoved', () => {
  it('returns the set without the target', () => {
    expect(
      withIdentifierRemoved([SIWE, PASSKEY, SOCIAL], SOCIAL),
    ).toStrictEqual([SIWE, PASSKEY]);
  });

  it('rejects an identifier that is not enrolled', () => {
    expect(() => withIdentifierRemoved([SIWE, SOCIAL], PASSKEY)).toThrow(
      expect.objectContaining({ code: 'identifier_not_enrolled' }),
    );
  });

  it('rejects removing below the minimum', () => {
    expect(() => withIdentifierRemoved([SIWE, SOCIAL], SOCIAL)).toThrow(
      expect.objectContaining({ code: 'too_few_identifiers' }),
    );
  });
});

describe('pickAuthorizingIdentifier', () => {
  it('prefers SIWE when it is kept', () => {
    expect(
      pickAuthorizingIdentifier([PASSKEY, SIWE], [PASSKEY, SIWE, SOCIAL]),
    ).toBe(SIWE);
  });

  it('uses the first kept identifier when SIWE is removed', () => {
    expect(
      pickAuthorizingIdentifier([SIWE, PASSKEY, SOCIAL], [PASSKEY, SOCIAL]),
    ).toBe(PASSKEY);
  });

  it('never picks an identifier that is only being added', () => {
    expect(pickAuthorizingIdentifier([SOCIAL], [SOCIAL, SIWE])).toBe(SOCIAL);
  });

  it('throws when nothing is kept', () => {
    expect(() => pickAuthorizingIdentifier([], [SIWE])).toThrow(
      expect.objectContaining({ code: 'no_enrolled_identifier' }),
    );
  });
});
