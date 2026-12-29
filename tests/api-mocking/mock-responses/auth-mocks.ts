import { AuthenticationController } from '@metamask/profile-sync-controller';
import { MockEventsObject } from '../../framework';

const AuthMocks = AuthenticationController.Mocks;
/**
 * Get authentication related mocks with optional custom responses
 */
export const getAuthMocks = (
  options: {
    nonceResponse?: ReturnType<typeof AuthMocks.getMockAuthNonceResponse>;
    loginResponse?: ReturnType<typeof AuthMocks.getMockAuthLoginResponse>;
    accessTokenResponse?: ReturnType<
      typeof AuthMocks.getMockAuthAccessTokenResponse
    >;
    pairResponse?: ReturnType<typeof AuthMocks.getMockAuthPairResponse>;
  } = {},
): Partial<MockEventsObject> => {
  const authNonceResponse =
    options.nonceResponse ?? AuthMocks.getMockAuthNonceResponse();
  const authLoginResponse =
    options.loginResponse ?? AuthMocks.getMockAuthLoginResponse();
  const authAccessTokenResponse =
    options.accessTokenResponse ?? AuthMocks.getMockAuthAccessTokenResponse();
  const authPairResponse =
    options.pairResponse ?? AuthMocks.getMockAuthPairResponse();

  return {
    GET: [
      {
        urlEndpoint: authNonceResponse.url,
        response: authNonceResponse.response,
        responseCode: 200,
      },
      {
        // No verified accounts by default; tests can override this response.
        urlEndpoint:
          'https://authentication.api.cx.metamask.io/api/v2/profile/accounts?verified_only=true',
        response: [],
        responseCode: 200,
      },
    ],
    POST: [
      {
        urlEndpoint: authLoginResponse.url,
        response: authLoginResponse.response,
        responseCode: 200,
      },
      {
        urlEndpoint: authAccessTokenResponse.url,
        response: authAccessTokenResponse.response,
        responseCode: 200,
      },
      {
        urlEndpoint: authPairResponse.url,
        response: authPairResponse.response,
        responseCode: 200,
      },
    ],
  };
};
