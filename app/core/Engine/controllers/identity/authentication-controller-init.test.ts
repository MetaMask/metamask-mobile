import { buildMessengerClientInitRequestMock } from '../../utils/test-utils';
import { ExtendedMessenger } from '../../../ExtendedMessenger';
import { getAuthenticationControllerMessenger } from '../../messengers/identity/authentication-controller-messenger';
import { MessengerClientInitRequest } from '../../types';
import { authenticationControllerInit } from './authentication-controller-init';
import {
  Controller as AuthenticationController,
  AuthenticationControllerMessenger,
} from '@metamask/profile-sync-controller/auth';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';
import { getVersion } from 'react-native-device-info';
import { selectIsBasicFunctionalityConsolidationEnabled } from '../../../../selectors/featureFlagController/basicFunctionalityConsolidation';
import { RootState } from '../../../../reducers';

jest.mock('@metamask/profile-sync-controller/auth');
jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn(() => '7.42.0'),
}));
jest.mock(
  '../../../../selectors/featureFlagController/basicFunctionalityConsolidation',
  () => ({
    selectIsBasicFunctionalityConsolidationEnabled: jest.fn(() => false),
  }),
);

const mockedSelectIsBasicFunctionalityConsolidationEnabled = jest.mocked(
  selectIsBasicFunctionalityConsolidationEnabled,
);

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<AuthenticationControllerMessenger>
> {
  const baseMessenger = new ExtendedMessenger<MockAnyNamespace>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  const requestMock = {
    ...buildMessengerClientInitRequestMock(baseMessenger),
    controllerMessenger: getAuthenticationControllerMessenger(baseMessenger),
    initMessenger: undefined,
  };

  return requestMock;
}

function getIsSocialPairingEnabled() {
  return jest.mocked(AuthenticationController).mock.calls[0][0].config
    ?.isSocialPairingEnabled;
}

describe('AuthenticationControllerInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedSelectIsBasicFunctionalityConsolidationEnabled.mockReturnValue(false);
  });

  it('initializes the controller', () => {
    const { controller } = authenticationControllerInit(getInitRequestMock());
    expect(controller).toBeInstanceOf(AuthenticationController);
  });

  it('passes the proper arguments to the controller', () => {
    authenticationControllerInit(getInitRequestMock());

    const controllerMock = jest.mocked(AuthenticationController);
    expect(controllerMock).toHaveBeenCalledWith({
      messenger: expect.any(Object),
      state: undefined,
      config: {
        env: 'prd',
        isSocialPairingEnabled: expect.any(Function),
      },
      metametrics: {
        agent: 'mobile',
        getMetaMetricsId: expect.any(Function),
        getAppVersion: expect.any(Function),
      },
      trace: expect.any(Function),
    });
  });

  it('does not evaluate isSocialPairingEnabled at init', () => {
    const requestMock = getInitRequestMock();
    authenticationControllerInit(requestMock);

    expect(requestMock.getState).not.toHaveBeenCalled();
    expect(
      mockedSelectIsBasicFunctionalityConsolidationEnabled,
    ).not.toHaveBeenCalled();
    expect(getIsSocialPairingEnabled()).toEqual(expect.any(Function));
  });

  it('returns the consolidation selector value when the callback is invoked', () => {
    const rootState = {} as RootState;
    const requestMock = getInitRequestMock();
    requestMock.getState.mockReturnValue(rootState);
    mockedSelectIsBasicFunctionalityConsolidationEnabled.mockReturnValue(true);

    authenticationControllerInit(requestMock);

    expect(getIsSocialPairingEnabled()?.()).toBe(true);
    expect(requestMock.getState).toHaveBeenCalledTimes(1);
    expect(
      mockedSelectIsBasicFunctionalityConsolidationEnabled,
    ).toHaveBeenCalledWith(rootState);

    mockedSelectIsBasicFunctionalityConsolidationEnabled.mockReturnValue(false);

    expect(getIsSocialPairingEnabled()?.()).toBe(false);
  });

  it('wires getAppVersion to react-native-device-info getVersion()', () => {
    authenticationControllerInit(getInitRequestMock());

    const controllerMock = jest.mocked(AuthenticationController);
    const constructorArgs = controllerMock.mock.lastCall?.[0];
    expect(constructorArgs).toBeDefined();

    expect(constructorArgs?.metametrics.getAppVersion?.()).toBe('7.42.0');
    expect(jest.mocked(getVersion)).toHaveBeenCalled();
  });

  it('drops a persisted prod session when starting in a uat build', () => {
    process.env.MM_API_ENV = 'uat';
    try {
      const requestMock = getInitRequestMock();
      const header = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString(
        'base64url',
      );
      const payload = Buffer.from(
        JSON.stringify({ iss: 'https://oidc.api.cx.metamask.io' }),
      ).toString('base64url');
      requestMock.persistedState = {
        AuthenticationController: {
          isSignedIn: true,
          srpSessionData: {
            'entropy-source-id': {
              token: {
                accessToken: `${header}.${payload}.sig`,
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
        },
      } as unknown as typeof requestMock.persistedState;

      authenticationControllerInit(requestMock);

      expect(
        jest.mocked(AuthenticationController).mock.calls[0][0].state,
      ).toBeUndefined();
    } finally {
      delete process.env.MM_API_ENV;
    }
  });

  describe('when MM_API_ENV=dev', () => {
    beforeEach(() => {
      process.env.MM_API_ENV = 'dev';
    });

    afterEach(() => {
      delete process.env.MM_API_ENV;
    });

    it('mints the JWT against the dev OIDC endpoint', () => {
      authenticationControllerInit(getInitRequestMock());

      expect(jest.mocked(AuthenticationController)).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({ env: 'dev' }),
        }),
      );
    });
  });

  describe('when MM_API_ENV=uat', () => {
    beforeEach(() => {
      process.env.MM_API_ENV = 'uat';
    });

    afterEach(() => {
      delete process.env.MM_API_ENV;
    });

    it('mints the JWT against the uat OIDC endpoint', () => {
      authenticationControllerInit(getInitRequestMock());

      expect(jest.mocked(AuthenticationController)).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({ env: 'uat' }),
        }),
      );
    });
  });
});
