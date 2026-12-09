import type { Identifier } from '@metamask/mfa-recovery-controller';
import { createSiweIdentifier } from '../../Engine/controllers/mfa-recovery-controller/auth/identifier-auth-provider';
import {
  findProvablePasskey,
  findSocialIdentifier,
  getMfaRecoveryStatus,
  getRegistrationIdentifiers,
  resolveSiweIdentifier,
} from './recovery-setup';

const SIWE_IDENTIFIER: Identifier = {
  type: 'siwe',
  namespace: 'metamask.io:1',
  value: '0xabc',
};
const AUTH_PASSKEY_IDENTIFIER: Identifier = {
  type: 'passkey',
  namespace: 'auth.example',
  value: 'auth-cred',
};
const AUTH_SIWE_IDENTIFIER: Identifier = {
  type: 'siwe',
  namespace: 'metamask.io:1',
  value: '0xdef',
};
const AUTH_SOCIAL_IDENTIFIER: Identifier = {
  type: 'social',
  namespace: 'https://accounts.google.com',
  value: 'auth-social',
};
const AUTH_APPLE_IDENTIFIER: Identifier = {
  type: 'social',
  namespace: 'https://appleid.apple.com',
  value: 'auth-apple',
};
const GOOGLE_LOGIN = { authConnection: 'google' };

describe('getMfaRecoveryStatus', () => {
  it('is NotEnabled when the vault is not envelope-managed', () => {
    expect(getMfaRecoveryStatus({})).toBe('NotEnabled');
  });

  it('is Enabled when the vault is envelope-managed', () => {
    expect(
      getMfaRecoveryStatus({
        envelope: { v: 1, vaultAuthPubKey: 'pk', passwordAuthPubKey: 'ppk' },
      }),
    ).toBe('Enabled');
  });
});

describe('findSocialIdentifier', () => {
  it("returns Auth's social identifier for the login's issuer", () => {
    expect(
      findSocialIdentifier(
        [AUTH_APPLE_IDENTIFIER, AUTH_SOCIAL_IDENTIFIER],
        GOOGLE_LOGIN,
      ),
    ).toBe(AUTH_SOCIAL_IDENTIFIER);
  });

  it('returns undefined when only another issuer is approved', () => {
    expect(
      findSocialIdentifier([AUTH_APPLE_IDENTIFIER], GOOGLE_LOGIN),
    ).toBeUndefined();
  });

  it('does not match the issuer namespace with a trailing slash', () => {
    const trailingSlash = {
      ...AUTH_SOCIAL_IDENTIFIER,
      namespace: `${AUTH_SOCIAL_IDENTIFIER.namespace}/`,
    };
    expect(findSocialIdentifier([trailingSlash], GOOGLE_LOGIN)).toBeUndefined();
  });

  it("returns Auth's Telegram identifier for a Telegram login", () => {
    const telegram: Identifier = {
      type: 'social',
      namespace: 'https://oauth.telegram.org',
      value: 'auth-telegram',
    };

    expect(
      findSocialIdentifier([AUTH_SOCIAL_IDENTIFIER, telegram], {
        authConnection: 'telegram',
      }),
    ).toBe(telegram);
  });

  it('returns undefined for a login connection that only exists on Object.prototype', () => {
    expect(
      findSocialIdentifier([AUTH_SOCIAL_IDENTIFIER], {
        authConnection: 'constructor',
      }),
    ).toBeUndefined();
  });

  it('returns undefined without a social login', () => {
    expect(findSocialIdentifier([AUTH_SOCIAL_IDENTIFIER], {})).toBeUndefined();
  });
});

describe('getRegistrationIdentifiers', () => {
  it("returns SIWE and Auth's social identifier without extra identifiers", () => {
    expect(
      getRegistrationIdentifiers(
        [AUTH_SIWE_IDENTIFIER, AUTH_PASSKEY_IDENTIFIER, AUTH_SOCIAL_IDENTIFIER],
        SIWE_IDENTIFIER,
        [],
        GOOGLE_LOGIN,
      ),
    ).toStrictEqual([SIWE_IDENTIFIER, AUTH_SOCIAL_IDENTIFIER]);
  });

  it('appends the given identifiers, skipping ones already in the list', () => {
    expect(
      getRegistrationIdentifiers(
        [AUTH_SOCIAL_IDENTIFIER],
        SIWE_IDENTIFIER,
        [AUTH_PASSKEY_IDENTIFIER, AUTH_SOCIAL_IDENTIFIER, SIWE_IDENTIFIER],
        GOOGLE_LOGIN,
      ),
    ).toStrictEqual([
      SIWE_IDENTIFIER,
      AUTH_SOCIAL_IDENTIFIER,
      AUTH_PASSKEY_IDENTIFIER,
    ]);
  });

  it('throws social_identifier_not_approved when only a trailing-slash issuer is approved', () => {
    expect(() =>
      getRegistrationIdentifiers(
        [
          {
            ...AUTH_SOCIAL_IDENTIFIER,
            namespace: `${AUTH_SOCIAL_IDENTIFIER.namespace}/`,
          },
        ],
        SIWE_IDENTIFIER,
        [],
        GOOGLE_LOGIN,
      ),
    ).toThrow(
      expect.objectContaining({ code: 'social_identifier_not_approved' }),
    );
  });

  it('throws social_identifier_not_approved when Auth approved no social identifier for the login', () => {
    expect(() =>
      getRegistrationIdentifiers(
        [AUTH_PASSKEY_IDENTIFIER, AUTH_APPLE_IDENTIFIER],
        SIWE_IDENTIFIER,
        [],
        GOOGLE_LOGIN,
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'social_identifier_not_approved',
        message: expect.stringContaining(
          'passkey@auth.example, social@https://appleid.apple.com',
        ),
      }),
    );
  });
});

describe('resolveSiweIdentifier', () => {
  it("returns Auth's SIWE identifier when Auth approved one", () => {
    expect(
      resolveSiweIdentifier(
        [AUTH_PASSKEY_IDENTIFIER, AUTH_SIWE_IDENTIFIER],
        '0xAbC',
      ),
    ).toBe(AUTH_SIWE_IDENTIFIER);
  });

  it("falls back to the SRP signing key's identifier", () => {
    expect(
      resolveSiweIdentifier([AUTH_PASSKEY_IDENTIFIER], '0xAbC'),
    ).toStrictEqual(createSiweIdentifier('0xAbC'));
  });
});

describe('findProvablePasskey', () => {
  it('returns the passkey with the verifier the platform sheet needs', () => {
    expect(
      findProvablePasskey([AUTH_SOCIAL_IDENTIFIER, AUTH_PASSKEY_IDENTIFIER]),
    ).toStrictEqual({
      ...AUTH_PASSKEY_IDENTIFIER,
      verifier: { rpId: 'auth.example', credentialId: 'auth-cred' },
    });
  });

  it('returns undefined when no passkey can be proven', () => {
    expect(
      findProvablePasskey([
        AUTH_SOCIAL_IDENTIFIER,
        { type: 'passkey', namespace: '', value: '' },
      ]),
    ).toBeUndefined();
  });
});
