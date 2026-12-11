import {
  buildEnrollmentIntentRequest,
  buildUserLinkChallengeRequest,
  buildUserLinkRequest,
  buildUserLinkVerifyRequest,
  toOnboardingSigningContext,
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
