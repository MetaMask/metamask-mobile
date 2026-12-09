import { buildMessengerClientInitRequestMock } from '../utils/test-utils';
import { ExtendedMessenger } from '../../ExtendedMessenger';
import { getDataLakeApiServiceMessenger } from '../messengers/data-lake-api-service-messenger';
import { dataLakeApiServiceInit } from './data-lake-api-service-init';
import {
  DataLakeApiService,
  type DataLakeApiServiceMessenger,
} from '@metamask/perps-controller';
import { MessengerClientInitRequest } from '../types';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';

jest.mock('@metamask/perps-controller', () => ({
  DataLakeApiService: jest.fn(),
}));

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<DataLakeApiServiceMessenger>
> {
  const baseMessenger = new ExtendedMessenger<MockAnyNamespace, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  return {
    ...buildMessengerClientInitRequestMock(baseMessenger),
    controllerMessenger: getDataLakeApiServiceMessenger(baseMessenger),
  };
}

describe('dataLakeApiServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('instantiates the DataLakeApiService', () => {
    const { controller } = dataLakeApiServiceInit(getInitRequestMock());

    expect(controller).toBeInstanceOf(DataLakeApiService);
  });

  it('passes the messenger and a fetch function to the service', () => {
    const request = getInitRequestMock();

    dataLakeApiServiceInit(request);

    expect(DataLakeApiService).toHaveBeenCalledWith({
      messenger: request.controllerMessenger,
      fetch: expect.any(Function),
    });
  });
});
