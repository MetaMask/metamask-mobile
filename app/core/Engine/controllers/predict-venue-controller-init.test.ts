import {
  getDefaultGeolocationControllerState,
  type GeolocationControllerState,
} from '@metamask/geolocation-controller';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type { PredictVenueControllerMessenger } from '../../../components/UI/PredictNext/implementation/PredictVenueController';
import type { RootState } from '../../../reducers';
import { store } from '../../../store';
import { getPredictVenueControllerMessenger } from '../messengers/predict-venue-controller-messenger';
import type {
  MessengerClientInitRequest,
  RootExtendedMessenger,
} from '../types';
import { buildMessengerClientInitRequestMock } from '../utils/test-utils';
import { predictVenueControllerInit } from './predict-venue-controller-init';
import { takeResolvedVenueChange } from '../../../components/UI/PredictNext/analytics/venueSelectionChange';

jest.mock('../../../store', () => ({
  store: { subscribe: jest.fn(() => jest.fn()) },
}));
jest.mock('../../../util/Logger');

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<PredictVenueControllerMessenger>,
  MessengerEvents<PredictVenueControllerMessenger>
>;

const stateWith = (
  sessionDefaultReady: boolean,
  venueSelectionPreference: 'kalshi' | 'polymarket' | null = null,
  flagsLoaded = true,
) =>
  ({
    settings: { basicFunctionalityEnabled: true },
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          cacheTimestamp: flagsLoaded ? 1 : 0,
          remoteFeatureFlags: flagsLoaded
            ? {
                predictConfig: {
                  enabled: true,
                  venues: {
                    polymarket: { enabled: true },
                    kalshi: { enabled: true },
                  },
                  venueSelection: { enabled: true },
                },
              }
            : {},
        },
        PredictVenueController: {
          venueSelectionPreference,
          lastActiveVenue: null,
          sessionDefault: sessionDefaultReady
            ? { venue: 'kalshi', source: 'geolocation' }
            : null,
        },
      },
    },
  }) as unknown as RootState;

const setup = (
  geolocation: Partial<GeolocationControllerState>,
  persistedState: MessengerClientInitRequest<PredictVenueControllerMessenger>['persistedState'] = {},
) => {
  const rootMessenger: RootMessenger = new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
  rootMessenger.registerActionHandler('GeolocationController:getState', () => ({
    ...getDefaultGeolocationControllerState(),
    ...geolocation,
  }));
  const getState = jest.fn<RootState, []>();
  const request = {
    ...buildMessengerClientInitRequestMock(
      rootMessenger as unknown as RootExtendedMessenger,
    ),
    controllerMessenger: getPredictVenueControllerMessenger(rootMessenger),
    getState,
    persistedState,
  } as unknown as MessengerClientInitRequest<PredictVenueControllerMessenger>;
  return { request, getState };
};

describe('predictVenueControllerInit', () => {
  beforeEach(() => {
    jest.mocked(store.subscribe).mockClear();
    takeResolvedVenueChange();
  });

  it('hydrates the persisted Venue history', () => {
    const { request } = setup(
      { status: 'complete', location: 'GB' },
      {
        PredictVenueController: {
          venueSelectionPreference: 'kalshi',
          lastActiveVenue: 'kalshi',
        },
      },
    );

    const { controller } = predictVenueControllerInit(request);

    expect(controller.state).toEqual({
      venueSelectionPreference: 'kalshi',
      lastActiveVenue: 'kalshi',
      sessionDefault: { venue: 'polymarket', source: 'geolocation' },
    });
  });

  it('records each Active Venue the store resolves', () => {
    const { request, getState } = setup({ status: 'complete', location: 'US' });
    const { controller } = predictVenueControllerInit(request);
    const onStoreChange = jest.mocked(store.subscribe).mock.calls[0][0];

    getState.mockReturnValue(stateWith(false));
    onStoreChange();
    const whileResolving = controller.state.lastActiveVenue;
    getState.mockReturnValue(stateWith(true));
    onStoreChange();

    expect(whileResolving).toBeNull();
    expect(controller.state.lastActiveVenue).toBe('kalshi');
  });

  it('holds a regional default that differs from the last Venue for the next visit', () => {
    const { request, getState } = setup(
      { status: 'complete', location: 'US' },
      { PredictVenueController: { lastActiveVenue: 'polymarket' } },
    );
    predictVenueControllerInit(request);
    const onStoreChange = jest.mocked(store.subscribe).mock.calls[0][0];

    getState.mockReturnValue(stateWith(true));
    onStoreChange();
    onStoreChange();

    expect(takeResolvedVenueChange()).toEqual({
      previous_venue: 'polymarket',
      selected_venue: 'kalshi',
      selection_reason: 'geolocation',
      preference_ignored_reason: undefined,
      had_prior_preference: false,
    });
  });

  it('holds nothing on an unchanged relaunch', () => {
    const { request, getState } = setup(
      { status: 'complete', location: 'US' },
      { PredictVenueController: { lastActiveVenue: 'kalshi' } },
    );
    predictVenueControllerInit(request);
    const onStoreChange = jest.mocked(store.subscribe).mock.calls[0][0];

    getState.mockReturnValue(stateWith(true));
    onStoreChange();

    expect(takeResolvedVenueChange()).toBeUndefined();
  });

  it('leaves a picker choice to the picker', () => {
    const { request, getState } = setup(
      { status: 'complete', location: 'GB' },
      { PredictVenueController: { lastActiveVenue: 'polymarket' } },
    );
    const { controller } = predictVenueControllerInit(request);
    const onStoreChange = jest.mocked(store.subscribe).mock.calls[0][0];

    getState.mockReturnValue(stateWith(true, 'kalshi'));
    onStoreChange();

    expect(takeResolvedVenueChange()).toBeUndefined();
    expect(controller.state.lastActiveVenue).toBe('kalshi');
  });

  it('reports nothing for the default config before remote flags load', () => {
    const { request, getState } = setup(
      { status: 'complete', location: 'GB' },
      { PredictVenueController: { lastActiveVenue: 'kalshi' } },
    );
    predictVenueControllerInit(request);
    const onStoreChange = jest.mocked(store.subscribe).mock.calls[0][0];

    getState.mockReturnValue(stateWith(false, null, false));
    onStoreChange();
    expect(takeResolvedVenueChange()).toBeUndefined();

    // Flags arrive: both Venues rolled out, the session default is Kalshi.
    getState.mockReturnValue(stateWith(true));
    onStoreChange();
    expect(takeResolvedVenueChange()).toBeUndefined();
  });

  const holdKalshiChange = () => {
    const { request, getState } = setup(
      { status: 'complete', location: 'US' },
      { PredictVenueController: { lastActiveVenue: 'polymarket' } },
    );
    const { controller } = predictVenueControllerInit(request);
    const subscribeCalls = jest.mocked(store.subscribe).mock;
    const onStoreChange =
      subscribeCalls.calls[subscribeCalls.calls.length - 1][0];
    const unsubscribe = subscribeCalls.results[
      subscribeCalls.results.length - 1
    ].value as jest.Mock;
    getState.mockReturnValue(stateWith(true));
    onStoreChange();
    return { controller, unsubscribe };
  };

  it('drops a held change and its store subscription when the Engine is destroyed', () => {
    const { controller, unsubscribe } = holdKalshiChange();

    controller.destroy();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(takeResolvedVenueChange()).toBeUndefined();
  });

  it('starts a new Engine with no change held by the previous one', () => {
    holdKalshiChange();
    const { request } = setup(
      { status: 'complete', location: 'US' },
      { PredictVenueController: { lastActiveVenue: 'kalshi' } },
    );

    predictVenueControllerInit(request);

    expect(takeResolvedVenueChange()).toBeUndefined();
  });

  it('drops a held change on a wallet reset', () => {
    const { controller } = holdKalshiChange();

    controller.clearState();

    expect(takeResolvedVenueChange()).toBeUndefined();
  });
});
