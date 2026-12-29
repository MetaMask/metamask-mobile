import { AuthConnection } from '../../../../OAuthService/OAuthInterface';
import {
  getSocialAuthConnection,
  getSocialIdentifierIssuer,
} from './social-issuers';

describe('getSocialAuthConnection', () => {
  it.each([
    ['https://accounts.google.com', AuthConnection.Google],
    ['https://appleid.apple.com', AuthConnection.Apple],
    ['https://oauth.telegram.org', AuthConnection.Telegram],
  ])('maps %s to %s', (issuer, authConnection) => {
    expect(getSocialAuthConnection(issuer)).toBe(authConnection);
  });

  it.each(['https://example.com', 'constructor', '__proto__', 'toString'])(
    'returns undefined for unsupported issuer %s',
    (issuer) => {
      expect(getSocialAuthConnection(issuer)).toBeUndefined();
    },
  );
});

describe('getSocialIdentifierIssuer', () => {
  it.each([
    [AuthConnection.Google, 'https://accounts.google.com'],
    [AuthConnection.Apple, 'https://appleid.apple.com'],
    [AuthConnection.Telegram, 'https://oauth.telegram.org'],
  ])('maps %s to %s', (authConnection, issuer) => {
    expect(getSocialIdentifierIssuer(authConnection)).toBe(issuer);
  });

  it.each(['github', 'constructor', ''])(
    'returns undefined for unsupported connection %s',
    (authConnection) => {
      expect(getSocialIdentifierIssuer(authConnection)).toBeUndefined();
    },
  );
});
