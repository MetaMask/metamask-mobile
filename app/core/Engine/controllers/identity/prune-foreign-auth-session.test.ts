import type { AuthenticationControllerState } from '@metamask/profile-sync-controller/auth';
import { Env } from '@metamask/profile-sync-controller/sdk';

import { pruneForeignAuthSession } from './prune-foreign-auth-session';

function token(issuer: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString(
    'base64url',
  );
  const payload = Buffer.from(JSON.stringify({ iss: issuer })).toString(
    'base64url',
  );
  return `${header}.${payload}.sig`;
}

function stateWithAccessToken(accessToken: string) {
  return {
    isSignedIn: true,
    srpSessionData: {
      'entropy-source-id': {
        token: {
          accessToken,
          expiresIn: 3600,
          obtainedAt: Date.now(),
        },
        profile: {
          identifierId: 'identifier',
          profileId: 'profile',
          canonicalProfileId: 'profile',
          metaMetricsId: 'metrics',
        },
      },
    },
  } as unknown as Partial<AuthenticationControllerState>;
}

function stateWithToken(issuer: string) {
  return stateWithAccessToken(token(issuer));
}

describe('pruneForeignAuthSession', () => {
  it('keeps a session issued by the configured environment OIDC issuer', () => {
    const state = stateWithToken('https://oidc.api.cx.metamask.io');

    const result = pruneForeignAuthSession(state, Env.PRD);

    expect(result).toBe(state);
  });

  it.each([
    ['UAT token in prod', Env.PRD, 'https://oidc.uat-api.cx.metamask.io'],
    ['dev token in UAT', Env.UAT, 'https://oidc.dev-api.cx.metamask.io'],
    ['prod token in dev', Env.DEV, 'https://oidc.api.cx.metamask.io'],
  ])('drops state on %s', (_label, env, issuer) => {
    const state = stateWithToken(issuer);

    const result = pruneForeignAuthSession(state, env);

    expect(result).toBeUndefined();
  });

  it.each([
    ['is not a JWT', 'not-a-jwt'],
    [
      'has no payload segment',
      `${token('https://oidc.api.cx.metamask.io').split('.')[0]}..sig`,
    ],
    ['has a non-base64 payload', 'eyJhbGciOiJSUzI1NiJ9.%%%.sig'],
    [
      'has a payload that is not JSON',
      `eyJhbGciOiJSUzI1NiJ9.${Buffer.from('not-json').toString(
        'base64url',
      )}.sig`,
    ],
    [
      'is truncated after the payload',
      token('https://oidc.api.cx.metamask.io').split('.').slice(0, 2).join('.'),
    ],
    [
      'has an empty signature segment',
      `${token('https://oidc.api.cx.metamask.io').split('.').slice(0, 2).join('.')}.`,
    ],
    ['has extra segments', `${token('https://oidc.api.cx.metamask.io')}.extra`],
    [
      'has an empty header segment',
      `.${token('https://oidc.api.cx.metamask.io').split('.').slice(1).join('.')}`,
    ],
  ])('drops state when the access token %s', (_label, accessToken) => {
    const state = stateWithAccessToken(accessToken);

    const result = pruneForeignAuthSession(state, Env.PRD);

    expect(result).toBeUndefined();
  });

  it.each([
    ['a number', 123],
    ['an object', { iss: 'https://oidc.api.cx.metamask.io' }],
    ['an array', ['https://oidc.api.cx.metamask.io']],
  ])('drops state when the access token is %s', (_label, accessToken) => {
    const state = stateWithAccessToken(accessToken as unknown as string);

    const result = pruneForeignAuthSession(state, Env.PRD);

    expect(result).toBeUndefined();
  });

  it('decodes base64url payloads containing - and _', () => {
    // base64url payload for {"iss":"https://oidc.api.cx.metamask.io","x":">>>???"}
    const state = stateWithAccessToken(
      'eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiJodHRwczovL29pZGMuYXBpLmN4Lm1ldGFtYXNrLmlvIiwieCI6Ij4-Pj8_PyJ9.sig',
    );

    const result = pruneForeignAuthSession(state, Env.PRD);

    expect(result).toBe(state);
  });

  it('returns undefined state unchanged', () => {
    const result = pruneForeignAuthSession(undefined, Env.PRD);

    expect(result).toBeUndefined();
  });

  it('keeps state without srpSessionData unchanged', () => {
    const state = {
      isSignedIn: false,
    } as unknown as Partial<AuthenticationControllerState>;

    const result = pruneForeignAuthSession(state, Env.PRD);

    expect(result).toBe(state);
  });

  it('keeps sessions without a cached access token', () => {
    const state = {
      isSignedIn: true,
      srpSessionData: {
        'srp-1': {
          profile: { canonicalProfileId: 'canonical-id' },
        },
      },
    } as unknown as Partial<AuthenticationControllerState>;

    const result = pruneForeignAuthSession(state, Env.PRD);

    expect(result).toBe(state);
  });

  it('keeps matching sessions and drops foreign siblings', () => {
    const state = {
      isSignedIn: true,
      needsProfilePairing: false,
      srpSessionData: {
        matching: stateWithToken('https://oidc.api.cx.metamask.io')
          .srpSessionData?.['entropy-source-id'],
        foreign: stateWithToken('https://oidc.uat-api.cx.metamask.io')
          .srpSessionData?.['entropy-source-id'],
      },
    } as unknown as Partial<AuthenticationControllerState>;

    const pruned = pruneForeignAuthSession(state, Env.PRD);

    expect(pruned).toEqual({
      isSignedIn: true,
      needsProfilePairing: true,
      srpSessionData: {
        matching: state.srpSessionData?.matching,
      },
    });
  });
});
