import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type {
  RampsServiceMessenger,
  TransakServiceMessenger,
} from '@metamask/ramps-controller';
import { getRampsServiceMessenger } from '../../messengers/ramps-service-messenger';
import { getTransakServiceMessenger } from '../../messengers/transak-service-messenger/transak-service-messenger';
import { rampsServiceInit } from './ramps-service-init';
import { transakServiceInit } from './transak-service-init';

jest.mock('react-native-device-info', () => ({
  getBundleId: jest.fn().mockReturnValue('io.metamask'),
}));

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<RampsServiceMessenger | TransakServiceMessenger>,
  MessengerEvents<RampsServiceMessenger | TransakServiceMessenger>
>;

const ENVIRONMENT_CASES: [string, string | undefined, 'rc' | 'prod'][] = [
  ['rc', 'rc', 'rc'],
  ['pre-release', 'pre-release', 'prod'],
  ['production', 'production', 'prod'],
  ['beta', 'beta', 'prod'],
  ['exp', 'exp', 'prod'],
  ['flask', 'flask', 'prod'],
  ['dev', 'dev', 'prod'],
  ['test', 'test', 'prod'],
  ['e2e', 'e2e', 'prod'],
  ['local', 'local', 'prod'],
  ['unset', undefined, 'prod'],
];

function mockFetchResponding(body: unknown): jest.Mock {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
  global.fetch = fetchMock;
  return fetchMock;
}

function getRequestedUrl(fetchMock: jest.Mock): URL {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  return new URL(String(fetchMock.mock.calls[0][0]));
}

describe('clientBuild on outgoing ramps requests', () => {
  const originalFetch = global.fetch;
  const originalEnvironment = process.env.METAMASK_ENVIRONMENT;

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalEnvironment === undefined) {
      delete process.env.METAMASK_ENVIRONMENT;
    } else {
      process.env.METAMASK_ENVIRONMENT = originalEnvironment;
    }
  });

  function setEnvironment(environment: string | undefined): void {
    if (environment === undefined) {
      delete process.env.METAMASK_ENVIRONMENT;
    } else {
      process.env.METAMASK_ENVIRONMENT = environment;
    }
  }

  it.each(ENVIRONMENT_CASES)(
    'RampsService getCountries request for METAMASK_ENVIRONMENT=%s',
    async (_label, environment, expectedClientBuild) => {
      setEnvironment(environment);
      const fetchMock = mockFetchResponding([]);
      const rootMessenger: RootMessenger = new Messenger({
        namespace: MOCK_ANY_NAMESPACE,
      });
      const { controller: service } = rampsServiceInit({
        controllerMessenger: getRampsServiceMessenger(rootMessenger),
      } as never);

      await service.getCountries();

      const url = getRequestedUrl(fetchMock);
      expect(url.pathname).toContain('/regions/countries');
      expect(url.searchParams.getAll('clientBuild')).toEqual([
        expectedClientBuild,
      ]);
    },
  );

  it.each(ENVIRONMENT_CASES)(
    'TransakService getOrder request for METAMASK_ENVIRONMENT=%s',
    async (_label, environment, expectedClientBuild) => {
      setEnvironment(environment);
      const fetchMock = mockFetchResponding({
        providerOrderId: 'order-1',
        status: 'COMPLETED',
      });
      const rootMessenger: RootMessenger = new Messenger({
        namespace: MOCK_ANY_NAMESPACE,
      });
      const { controller: service } = transakServiceInit({
        controllerMessenger: getTransakServiceMessenger(rootMessenger),
        initMessenger: {
          call: jest.fn(() => ({ remoteFeatureFlags: {} })),
          subscribe: jest.fn(),
        },
      } as never);

      await service.getOrder('order-1', '0x123');

      const url = getRequestedUrl(fetchMock);
      expect(url.pathname).toContain('/orders/');
      expect(url.searchParams.getAll('clientBuild')).toEqual([
        expectedClientBuild,
      ]);
    },
  );
});
