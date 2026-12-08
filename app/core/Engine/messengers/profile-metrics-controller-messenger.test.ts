import { MOCK_ANY_NAMESPACE, Messenger } from '@metamask/messenger';
import {
  getProfileMetricsControllerInitMessenger,
  getProfileMetricsControllerMessenger,
} from './profile-metrics-controller-messenger';

const getRootMessenger = () =>
  new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });

describe('getProfileMetricsControllerMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger();
    const profileMetricsControllerMessenger =
      getProfileMetricsControllerMessenger(messenger);

    expect(profileMetricsControllerMessenger).toBeInstanceOf(Messenger);
  });

  it('delegates required actions to the messenger', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getProfileMetricsControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'AccountsController:getState',
          'KeyringController:isUnlocked',
          'ProfileMetricsService:submitMetrics',
          'ProfileMetricsService:fetchNonces',
          'ProofOfOwnershipService:sign',
        ]),
      }),
    );
  });

  it('delegates required events to the messenger', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getProfileMetricsControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        events: expect.arrayContaining([
          'AccountsController:accountAdded',
          'AccountsController:accountRemoved',
          'KeyringController:lock',
          'KeyringController:unlock',
          'TransactionController:transactionSubmitted',
        ]),
      }),
    );
  });
});

describe('getProfileMetricsControllerInitMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger();
    const initMessenger = getProfileMetricsControllerInitMessenger(messenger);

    expect(initMessenger).toBeInstanceOf(Messenger);
  });

  it('delegates the analytics actions and telemetry events', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getProfileMetricsControllerInitMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: [
          'AnalyticsController:getState',
          'AnalyticsController:trackEvent',
        ],
        events: [
          'ProfileMetricsController:syncQueueProcessed',
          'ProfileMetricsController:proofReconciliationCompleted',
        ],
      }),
    );
  });
});
