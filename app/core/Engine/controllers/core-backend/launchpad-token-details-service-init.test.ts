import { LaunchpadTokenDetailsService } from '@metamask/core-backend';
import Logger from '../../../../util/Logger';
import { buildMessengerClientInitRequestMock } from '../../utils/test-utils';
import { launchpadTokenDetailsServiceInit } from './launchpad-token-details-service-init';
import { ExtendedMessenger } from '../../../ExtendedMessenger';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';

jest.mock('../../../../util/Logger');
jest.mock('@metamask/core-backend');
jest.mock('../../../../util/trace');

describe('launchpadTokenDetailsServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const arrangeMocks = () => {
    const baseControllerMessenger = new ExtendedMessenger<MockAnyNamespace>({
      namespace: MOCK_ANY_NAMESPACE,
    });
    return buildMessengerClientInitRequestMock(baseControllerMessenger);
  };

  it('constructs LaunchpadTokenDetailsService with the messenger and trace function', () => {
    const mocks = arrangeMocks();

    const result = launchpadTokenDetailsServiceInit(mocks);

    expect(LaunchpadTokenDetailsService).toHaveBeenCalledWith({
      messenger: mocks.controllerMessenger,
      traceFn: expect.any(Function),
    });
    expect(result.controller).toBeDefined();
  });

  it('calls init on the constructed service', () => {
    const mocks = arrangeMocks();

    const result = launchpadTokenDetailsServiceInit(mocks);

    expect(result.controller.init).toHaveBeenCalledTimes(1);
  });

  it('logs initialization messages', () => {
    const mocks = arrangeMocks();

    launchpadTokenDetailsServiceInit(mocks);

    expect(Logger.log).toHaveBeenCalledWith(
      'Initializing LaunchpadTokenDetailsService',
    );
    expect(Logger.log).toHaveBeenCalledWith(
      'LaunchpadTokenDetailsService initialized',
    );
  });
});
