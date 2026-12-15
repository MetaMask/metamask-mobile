import { Messenger, MOCK_ANY_NAMESPACE } from '@metamask/messenger';
import { getVendorOnboardingControllerMessenger } from './vendor-onboarding-controller-messenger';

const getRootMessenger = () =>
  new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });

describe('getVendorOnboardingControllerMessenger', () => {
  it('returns a messenger', () => {
    const messenger =
      getVendorOnboardingControllerMessenger(getRootMessenger());

    expect(messenger).toBeInstanceOf(Messenger);
  });

  it('delegates exactly the actions the controller calls', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getVendorOnboardingControllerMessenger(rootMessenger);

    const { actions } = delegateSpy.mock.calls[0][0] as { actions: string[] };
    expect(actions).toMatchInlineSnapshot(`
      [
        "KycService:getStep",
        "KycService:acceptVendorTerms",
        "KycService:fetchSessionDisclaimersByCountry",
        "KycService:sendEmailOtp",
        "KycService:verifyEmailOtp",
        "KycService:sendPhoneOtp",
        "KycService:verifyPhoneOtp",
        "KycService:sendVendorMfaOtp",
        "KycService:verifyVendorMfaOtp",
        "KycService:getGeoCountry",
        "KycService:getSessionStatusForVendor",
        "KycService:createUkycSession",
        "KycService:resetWrappingKeys",
        "KycService:setAuthorizations",
        "KycService:fetchIdosEnclaveJwks",
        "KycService:fetchIdosRelayJwks",
        "KycService:fetchSessionDisclaimersBySessionId",
        "KycService:submitSessionDisclaimers",
        "KycService:createJourney",
        "UserStorageController:performGetStorage",
        "UserStorageController:performSetStorage",
        "AuthenticatedUserStorageService:putIdentitySharingConsent",
        "AuthenticationController:getPartnerIdentityToken",
      ]
    `);
  });

  it('delegates the identity-sharing consent and the token mint together', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getVendorOnboardingControllerMessenger(rootMessenger);

    // kyc-api takes the session's email from the partner identity token, and
    // MetaMask Auth will not mint one without the consent, so the controller
    // needs both or neither.
    const { actions } = delegateSpy.mock.calls[0][0] as { actions: string[] };
    expect(actions).toContain(
      'AuthenticatedUserStorageService:putIdentitySharingConsent',
    );
    expect(actions).toContain(
      'AuthenticationController:getPartnerIdentityToken',
    );
  });
});
