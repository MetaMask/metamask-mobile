import type { VenueSigningLane } from '../../auth/venueProfileContract';
import {
  buildEnrollmentIntentRequest,
  buildOnboardingVenueAuthorization,
  buildUserLinkChallengeRequest,
  buildUserLinkRequest,
  buildUserLinkVerifyRequest,
  onboardingSigningBase,
  signOnboardingRequest,
  toOnboardingSigningContext,
  type OnboardingSignedRequest,
  type OnboardingSigningContext,
} from './kalshiOnboardingSigner';

describe('kalshiOnboardingSigner request builders', () => {
  it('builds the intent, link, verify and challenge bodies the relay accepts', () => {
    expect({
      intent: buildEnrollmentIntentRequest('key-1'),
      link: buildUserLinkRequest('a@b.co', 'key-2'),
      verify: buildUserLinkVerifyRequest('888888', 'key-3'),
      challenge: buildUserLinkChallengeRequest('key-4'),
    }).toMatchInlineSnapshot(`
      {
        "challenge": {
          "body": "",
          "idempotencyKey": "key-4",
          "method": "POST",
          "path": "/trade-api/v2/isv/users/link/challenge",
          "query": "",
        },
        "intent": {
          "body": "",
          "idempotencyKey": "key-1",
          "method": "POST",
          "path": "/trade-api/v2/isv/enrollment/intents",
          "query": "",
        },
        "link": {
          "body": "{"email":"a@b.co"}",
          "idempotencyKey": "key-2",
          "method": "POST",
          "path": "/trade-api/v2/isv/users/link",
          "query": "",
        },
        "verify": {
          "body": "{"code":"888888"}",
          "idempotencyKey": "key-3",
          "method": "POST",
          "path": "/trade-api/v2/isv/users/link/verify",
          "query": "",
        },
      }
    `);
  });

  it('keeps a usable token and drops a blank one', () => {
    expect(
      toOnboardingSigningContext(' token ', {
        publicKey: 'pk',
        salt: 'salt',
      }),
    ).toEqual({ a2t: ' token ', deviceKey: 'pk', salt: 'salt' });
    expect(
      toOnboardingSigningContext('  ', { publicKey: 'pk', salt: 'salt' }),
    ).toBeUndefined();
    expect(toOnboardingSigningContext('token', null)).toBeUndefined();
  });
});

describe('kalshiOnboardingSigner lane pinning', () => {
  const request: OnboardingSignedRequest = {
    method: 'POST',
    path: '/trade-api/v2/isv/enrollment/intents',
    query: '',
    body: '',
    idempotencyKey: 'key-1',
  };
  const context: OnboardingSigningContext = {
    a2t: 'a2t-token',
    deviceKey: 'device-key',
    salt: 'device-salt',
  };
  const signingBase = (lane?: VenueSigningLane) =>
    onboardingSigningBase({
      request,
      context,
      requestId: 'req-1',
      signatureParams: '(params)',
      ...(lane ? { lane } : {}),
    });
  const decodeEnvelope = (header: string) =>
    JSON.parse(
      Buffer.from(
        header.replaceAll('-', '+').replaceAll('_', '/'),
        'base64',
      ).toString('utf8'),
    ) as { v: number; signingProfileId: string; signatures: unknown[] };
  const withApiEnv = <Value>(
    value: string | undefined,
    run: () => Value,
  ): Value => {
    const previous = process.env.MM_API_ENV;
    if (value === undefined) {
      delete process.env.MM_API_ENV;
    } else {
      process.env.MM_API_ENV = value;
    }
    try {
      return run();
    } finally {
      if (previous === undefined) {
        delete process.env.MM_API_ENV;
      } else {
        process.env.MM_API_ENV = previous;
      }
    }
  };

  it('resolves default onboarding from the Predict cluster', () => {
    withApiEnv('dev', () => {
      expect(signingBase()).toBe(signingBase('demo'));
      expect(signingBase()).toContain('"@authority": demo-api.kalshi.co');

      const header = buildOnboardingVenueAuthorization({
        step: 'default',
        context,
        signatures: [],
      });
      expect(decodeEnvelope(header)).toMatchObject({
        v: 2,
        signingProfileId: 'kalshi-demo-signing-v2',
      });
      expect(header).toBe(
        buildOnboardingVenueAuthorization({
          step: 'default',
          context,
          signatures: [],
          lane: 'demo',
        }),
      );
    });

    withApiEnv('prod', () => {
      expect(signingBase()).toBe(signingBase('production'));
      expect(signingBase()).toContain(
        '"@authority": api.elections.kalshi.com',
      );

      const header = buildOnboardingVenueAuthorization({
        step: 'default',
        context,
        signatures: [],
      });
      expect(decodeEnvelope(header)).toMatchObject({
        v: 2,
        signingProfileId: 'kalshi-prod-signing-v2',
      });
    });
  });

  it('signs production onboarding against the production authority and v2 profile', async () => {
    const base = signingBase('production');
    expect(base).toContain('"@authority": api.elections.kalshi.com');
    expect(base).not.toContain('demo-api.kalshi.co');
    const sign = jest.fn(async (message: Uint8Array) => {
      const signedMessage = Buffer.from(message).toString('utf8');
      expect(signedMessage).toContain(
        '"@authority": api.elections.kalshi.com',
      );
      expect(signedMessage).not.toContain('demo-api.kalshi.co');
      return new Uint8Array([1, 2, 3]);
    });

    const signature = await signOnboardingRequest(request, context, {
      sign,
      requestId: () => 'req-1',
      now: () => 100,
      lane: 'production',
    });
    const header = buildOnboardingVenueAuthorization({
      step: 'default',
      context,
      values: {},
      signatures: [signature],
      lane: 'production',
    });

    expect(sign).toHaveBeenCalledTimes(1);
    expect(decodeEnvelope(header)).toMatchObject({
      v: 2,
      signingProfileId: 'kalshi-prod-signing-v2',
      signatures: [{ requestId: 'req-1' }],
    });
  });
});
