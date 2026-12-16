import { getCollectiblesControllerMessenger } from '../../messengers/collectibles-controller-messenger';
import {
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';

import {
  CollectiblesController,
  getDefaultCollectiblesControllerState,
  type CollectiblesControllerMessenger,
} from '#app/features/Collectibles/controllers/CollectiblesController';
import { createCollectiblesApiClient } from '#app/features/Collectibles/services/clients/createCollectiblesApiClient';
import { ExtendedMessenger } from '../../../ExtendedMessenger';
import type { MessengerClientInitRequest } from '../../types';
import { buildMessengerClientInitRequestMock } from '../../utils/test-utils';
import { collectiblesControllerInit } from '.';
import { selectPackPartnerInternalAccount } from '#app/features/Collectibles/providers/pack-partner/selectors/account';
import { MOCK_INTERNAL_ACCOUNT } from '#app/features/Collectibles/testUtils/packPartnerFixtures';

jest.mock(
  '#app/features/Collectibles/providers/pack-partner/selectors/account',
);

jest.mock('#app/features/Collectibles/controllers/CollectiblesController');
jest.mock(
  '#app/features/Collectibles/services/clients/createCollectiblesApiClient',
);

describe('collectiblesControllerInit', () => {
  const controllerClassMock = jest.mocked(CollectiblesController);
  let initRequestMock: jest.Mocked<
    MessengerClientInitRequest<CollectiblesControllerMessenger>
  >;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(getDefaultCollectiblesControllerState).mockReturnValue({});
    initRequestMock = buildMessengerClientInitRequestMock(
      new ExtendedMessenger<MockAnyNamespace>({
        namespace: MOCK_ANY_NAMESPACE,
      }),
    );
  });

  it('obtains the API bearer token from the authentication controller on demand', async () => {
    const getBearerToken = jest.fn().mockResolvedValue('bearer');
    const root = new ExtendedMessenger<
      MockAnyNamespace,
      MessengerActions<CollectiblesControllerMessenger>,
      MessengerEvents<CollectiblesControllerMessenger>
    >({
      namespace: MOCK_ANY_NAMESPACE,
    });
    root.registerActionHandler(
      'AuthenticationController:getBearerToken',
      getBearerToken,
    );
    initRequestMock.controllerMessenger =
      getCollectiblesControllerMessenger(root);
    collectiblesControllerInit(initRequestMock);
    const getToken = jest.mocked(createCollectiblesApiClient).mock.calls[0][1];

    const token = await getToken();

    expect(token).toBe('bearer');
    expect(initRequestMock.getMessengerClient).not.toHaveBeenCalled();
    expect(getBearerToken).toHaveBeenCalledTimes(1);
  });

  it('resolves the active Solana account when recovery asks for it', () => {
    jest
      .mocked(selectPackPartnerInternalAccount)
      .mockReturnValueOnce(MOCK_INTERNAL_ACCOUNT)
      .mockReturnValueOnce(undefined);
    collectiblesControllerInit(initRequestMock);
    const getAddress =
      controllerClassMock.mock.calls[0][0].packPartner?.getActiveAddress;

    const address = getAddress?.();
    const absent = getAddress?.();

    expect(address).toBe(MOCK_INTERNAL_ACCOUNT.address);
    expect(absent).toBeUndefined();
    expect(initRequestMock.getState).toHaveBeenCalledTimes(2);
  });

  it('returns the controller instance', () => {
    const { controller } = collectiblesControllerInit(initRequestMock);

    expect(controller).toBeInstanceOf(CollectiblesController);
  });

  it('passes the controller messenger and default state on first initialization', () => {
    delete initRequestMock.persistedState.CollectiblesController;
    // resetAllMocks clears the global clock used by the preview client.
    jest.mocked(Date.now).mockReturnValue(Date.parse('2026-12-16T12:00:00Z'));
    const workflowApi = jest
      .requireActual<
        typeof import('#app/features/Collectibles/services/clients/createCollectiblesApiClient')
      >('#app/features/Collectibles/services/clients/createCollectiblesApiClient')
      .createCollectiblesApiClient(undefined, async () => '');
    jest.mocked(createCollectiblesApiClient).mockReturnValue(workflowApi);

    collectiblesControllerInit(initRequestMock);

    expect(controllerClassMock).toHaveBeenCalledWith({
      messenger: initRequestMock.controllerMessenger,
      state: {},
      packPartner: {
        api: workflowApi,
        getActiveAddress: expect.any(Function),
      },
    });
    expect(createCollectiblesApiClient).toHaveBeenCalledTimes(1);
  });

  it('passes the persisted controller state to the constructor', () => {
    const state = {};
    initRequestMock.persistedState.CollectiblesController = state;

    collectiblesControllerInit(initRequestMock);

    expect(controllerClassMock.mock.calls[0][0].state).toBe(state);
  });
});
