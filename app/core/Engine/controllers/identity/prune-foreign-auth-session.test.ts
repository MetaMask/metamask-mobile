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

function stateWithToken(issuer: string) {
  return {
    isSignedIn: true,
    srpSessionData: {
      'entropy-source-id': {
        token: {
          accessToken: token(issuer),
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

describe('pruneForeignAuthSession', () => {
  it('keeps a session issued by the configured environment OIDC issuer', () => {
    const state = stateWithToken('https://oidc.api.cx.metamask.io');

    expect(pruneForeignAuthSession(state, Env.PRD)).toBe(state);
  });

  it.each([
    ['UAT token in prod', Env.PRD, 'https://oidc.uat-api.cx.metamask.io'],
    ['dev token in UAT', Env.UAT, 'https://oidc.dev-api.cx.metamask.io'],
    ['prod token in dev', Env.DEV, 'https://oidc.api.cx.metamask.io'],
  ])('drops state on %s', (_label, env, issuer) => {
    expect(
      pruneForeignAuthSession(stateWithToken(issuer), env),
    ).toBeUndefined();
  });

  it('drops state when the token issuer cannot be read', () => {
    expect(
      pruneForeignAuthSession(stateWithToken('not-a-jwt'), Env.PRD),
    ).toBeUndefined();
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

    expect(pruneForeignAuthSession(state, Env.PRD)).toBe(state);
  });

  it('keeps matching sessions and drops foreign siblings', () => {
    const state = {
      isSignedIn: true,
      srpSessionData: {
        matching: stateWithToken('https://oidc.api.cx.metamask.io')
          .srpSessionData?.['entropy-source-id'],
        foreign: stateWithToken('https://oidc.uat-api.cx.metamask.io')
          .srpSessionData?.['entropy-source-id'],
      },
    } as unknown as Partial<AuthenticationControllerState>;

    const pruned = pruneForeignAuthSession(state, Env.PRD);

    expect(pruned?.srpSessionData).toEqual({
      matching: state.srpSessionData?.matching,
    });
  });
});
