import { getAuthMocks } from './auth-mocks';

describe('getAuthMocks', () => {
  it('returns an empty verified-account list for profile reconciliation', () => {
    const url =
      'https://authentication.api.cx.metamask.io/api/v2/profile/accounts?verified_only=true';

    const mocks = getAuthMocks();

    expect(mocks.GET).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          urlEndpoint: url,
          responseCode: 200,
          response: [],
        }),
      ]),
    );
  });
});
