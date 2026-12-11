jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import { getCollectiblesControllerMessenger } from '../../../../core/Engine/messengers/collectibles-controller-messenger';
import {
  CollectiblesController,
  type CollectiblesControllerMessenger,
} from '../controllers/CollectiblesController';
import { createCollectiblesApiClient } from '../services/clients/createCollectiblesApiClient';

type Root = Messenger<
  MockAnyNamespace,
  MessengerActions<CollectiblesControllerMessenger>,
  MessengerEvents<CollectiblesControllerMessenger>
>;

interface WorkflowHarness {
  messenger: Root;
  controller: CollectiblesController;
  fetchMock: jest.SpiedFunction<typeof fetch>;
  snapMock: jest.Mock;
  getAccessToken: jest.MockedFunction<() => Promise<string>>;
  cleanup(): void;
  resetWallet(): void;
}

/** Exercise the production HTTP client, signing adapter, provider and Engine messenger together. */
export function buildPackPartnerIntegrationHarness(
  respond: (url: URL, init?: RequestInit) => unknown = (): never => {
    throw new Error('Unexpected Collectibles API request');
  },
  state?: unknown,
  getActiveAddress?: () => string | undefined,
): WorkflowHarness {
  const messenger = new Messenger<
    MockAnyNamespace,
    MessengerActions<CollectiblesControllerMessenger>,
    MessengerEvents<CollectiblesControllerMessenger>
  >({ namespace: MOCK_ANY_NAMESPACE });
  const fetchMock = jest
    .spyOn(global, 'fetch')
    .mockImplementation(async (input, init) => {
      if (typeof input !== 'string')
        throw new Error('Expected HTTP request URL');
      const body = await respond(new URL(input), init);
      return { ok: true, status: 200, json: async () => body } as Response;
    });
  const snapMock = jest.fn().mockResolvedValue({
    signedTransaction: 'signed-on-device',
    signature: 'payment-signature',
  });
  messenger.registerActionHandler('SnapController:handleRequest', snapMock);
  messenger.registerActionHandler(
    'CollectiblesApiDataService:invalidateQueries',
    jest.fn().mockResolvedValue(undefined),
  );
  const getAccessToken = jest.fn(async () => 'test-token');
  const controller = new CollectiblesController({
    messenger: getCollectiblesControllerMessenger(messenger),
    state,
    packPartner: {
      getActiveAddress,
      api: createCollectiblesApiClient(
        'https://collectibles.example',
        getAccessToken,
      ),
    },
  });
  return {
    messenger,
    controller,
    fetchMock,
    snapMock,
    getAccessToken,
    resetWallet: (): void => controller.clearState(),
    cleanup: (): void => {
      controller.clearState();
      messenger.clearEventSubscriptions('KeyringController:unlock');
      fetchMock.mockRestore();
    },
  };
}
