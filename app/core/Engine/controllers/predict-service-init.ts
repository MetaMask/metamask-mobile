import { Platform } from 'react-native';
import packageJSON from '../../../../package.json';
import {
  KalshiRemoteAdapter,
  KALSHI_VENUE_ID,
} from '../../../components/UI/PredictNext/adapters/remote/KalshiRemoteAdapter';
import { PredictApiReadClient } from '../../../components/UI/PredictNext/adapters/remote/PredictApiReadClient';
import { PredictLiveDataClient } from '../../../components/UI/PredictNext/adapters/remote/PredictLiveDataClient';
import {
  PredictLiveDataService,
  type PredictLiveDataServiceMessenger,
} from '../../../components/UI/PredictNext/services/PredictLiveDataService';
import {
  PredictMarketDataService,
  type PredictMarketDataServiceMessenger,
} from '../../../components/UI/PredictNext/services/PredictMarketDataService';
import {
  PredictOrderService,
  type PredictOrderServiceMessenger,
} from '../../../components/UI/PredictNext/services/PredictOrderService';
import {
  PredictPortfolioService,
  type PredictPortfolioServiceMessenger,
} from '../../../components/UI/PredictNext/services/PredictPortfolioService';
import {
  PredictFundingService,
  type PredictFundingServiceMessenger,
} from '../../../components/UI/PredictNext/services/PredictFundingService';
import type { PredictLiveDataServiceInitMessenger } from '../messengers/predict-live-data-service-messenger';
import type { PredictMarketDataServiceInitMessenger } from '../messengers/predict-market-data-service-messenger';
import type { PredictFundingServiceInitMessenger } from '../messengers/predict-funding-service-messenger';
import type { PredictOrderServiceInitMessenger } from '../messengers/predict-order-service-messenger';
import type { PredictPortfolioServiceInitMessenger } from '../messengers/predict-portfolio-service-messenger';
import { selectActiveVenue } from '../../../components/UI/PredictNext/implementation/activeVenue';
import { subscribeToActiveVenueChanges } from '../../../components/UI/PredictNext/implementation/subscribeToActiveVenueChanges';
import { store } from '../../../store';
import { analytics } from '../../../util/analytics/analytics';
import type { MessengerClientInitFunction } from '../types';
import StorageWrapper from '../../../store/storage-wrapper';
import { createDepositStatusJournal } from '../../../components/UI/PredictNext/services/internal/depositStatusJournal';
import { createOrderDispatchJournal } from '../../../components/UI/PredictNext/services/internal/orderDispatchJournal';
import { bindDepositResumeLifecycle } from '../../../components/UI/PredictNext/services/internal/depositResumeLifecycle';
import { bindOrderRecoveryLifecycle } from '../../../components/UI/PredictNext/services/internal/orderRecoveryLifecycle';
import { getPredictApiUrl } from '../../../components/UI/PredictNext/config/predictClusterUrls';
import {
  parsePredictConfig,
  resolveVenueAuthProfile,
} from '../../../components/UI/PredictNext/config/predictConfig';

export const predictMarketDataServiceInit: MessengerClientInitFunction<
  PredictMarketDataService,
  PredictMarketDataServiceMessenger,
  PredictMarketDataServiceInitMessenger
> = ({ controllerMessenger, initMessenger }) => {
  const getBearerToken = (): Promise<string | undefined> =>
    initMessenger.call('AuthenticationController:getBearerToken');
  const adapter = new KalshiRemoteAdapter(
    new PredictApiReadClient({
      baseUrl: getPredictApiUrl(),
      clientVersion: packageJSON.version,
      clientPlatform: Platform.OS,
      getAnalyticsEnabled: () => analytics.isEnabled(),
      getBearerToken,
    }),
  );
  return {
    controller: new PredictMarketDataService({
      messenger: controllerMessenger,
      marketData: adapter.marketData,
      venueId: adapter.venueId,
      getBearerToken,
    }),
  };
};

export const predictLiveDataServiceInit: MessengerClientInitFunction<
  PredictLiveDataService,
  PredictLiveDataServiceMessenger,
  PredictLiveDataServiceInitMessenger
> = ({ controllerMessenger, initMessenger }) => {
  const controller = new PredictLiveDataService({
    messenger: controllerMessenger,
    venueId: KALSHI_VENUE_ID,
    resolveEvent: (venueId, eventId, options) =>
      options
        ? initMessenger.call(
            'PredictMarketDataService:getEvent',
            venueId,
            eventId,
            options,
          )
        : initMessenger.call(
            'PredictMarketDataService:getEvent',
            venueId,
            eventId,
          ),
    createClient: ({
      onGameUpdate,
      onQuoteUpdate,
      onIndexSnapshot,
      onIndexUpdate,
      onIndexError,
      onIndexReleased,
    }) =>
      new PredictLiveDataClient({
        baseUrl: getPredictApiUrl(),
        getBearerToken: () =>
          initMessenger.call('AuthenticationController:getBearerToken'),
        onGameUpdate,
        onQuoteUpdate,
        onIndexSnapshot,
        onIndexUpdate,
        onIndexError,
        onIndexReleased,
      }),
  });

  return { controller };
};

export const predictPortfolioServiceInit: MessengerClientInitFunction<
  PredictPortfolioService,
  PredictPortfolioServiceMessenger,
  PredictPortfolioServiceInitMessenger
> = ({ controllerMessenger, initMessenger }) => {
  const adapter = new KalshiRemoteAdapter(
    new PredictApiReadClient({
      baseUrl: getPredictApiUrl(),
      clientVersion: packageJSON.version,
      clientPlatform: Platform.OS,
      getAnalyticsEnabled: () => analytics.isEnabled(),
      getBearerToken: () =>
        initMessenger.call('AuthenticationController:getBearerToken'),
      // Balance and position reads are device-signed; without signRead the
      // client refuses to send them (PredictRequestNotSentError) and the
      // balance card always shows the generic error.
      signRead: (proposed) =>
        initMessenger.call('PredictDeviceAuthService:signRead', proposed),
      invalidateSigningSession: () =>
        initMessenger.call('PredictDeviceAuthService:invalidateA2t'),
    }),
  );
  return {
    controller: new PredictPortfolioService({
      messenger: controllerMessenger,
      portfolio: adapter.portfolio,
      venueId: adapter.venueId,
    }),
  };
};

export const predictOrderServiceInit: MessengerClientInitFunction<
  PredictOrderService,
  PredictOrderServiceMessenger,
  PredictOrderServiceInitMessenger
> = ({ controllerMessenger, initMessenger, getState }) => {
  // Trading-capable composition lives here, at the Engine composition root —
  // product modules never import concrete adapters (see PredictNext/docs/architecture.md).
  // Quote and Commit requests are single-flight workflow calls that must
  // bypass the shared query cache, so they get their own client instead of
  // the Engine-registered data services' cached reads.
  const adapter = new KalshiRemoteAdapter(
    new PredictApiReadClient({
      baseUrl: getPredictApiUrl(),
      clientVersion: packageJSON.version,
      clientPlatform: Platform.OS,
      getAnalyticsEnabled: () => analytics.isEnabled(),
      getBearerToken: () =>
        initMessenger.call('AuthenticationController:getBearerToken'),
      // The Commit is a device-signed call: without signOperation the client
      // refuses to send it (PredictRequestNotSentError) and Approve & Submit
      // always fails with the generic invalid-response error.
      signOperation: (operation, input) =>
        initMessenger.call(
          'PredictDeviceAuthService:signOperation',
          operation,
          input,
        ),
      // Receipt observation can request a signed reconciliation scan.
      signRead: (proposed) =>
        initMessenger.call('PredictDeviceAuthService:signRead', proposed),
      invalidateSigningSession: () =>
        initMessenger.call('PredictDeviceAuthService:invalidateA2t'),
    }),
    {
      getApprovalGeneration: () =>
        initMessenger.call('PredictDeviceAuthService:getApprovalGeneration'),
      previewOperation: (intent, input) =>
        initMessenger.call(
          'PredictDeviceAuthService:previewOperation',
          intent,
          input,
        ),
    },
  );
  const controller = new PredictOrderService({
    messenger: controllerMessenger,
    trading: adapter.trading,
    venueId: adapter.venueId,
    journal: createOrderDispatchJournal(StorageWrapper),
  });
  // An Active Venue change cancels every Preview that has not crossed the
  // submission boundary. It is watched here, not on a screen, so it applies
  // whether or not the Order sheet is mounted; committed operations keep
  // being observed.
  const unsubscribeVenue = subscribeToActiveVenueChanges(
    { getState, subscribe: (listener) => store.subscribe(listener) },
    () => controller.cancelUncommittedPreviews(),
  );
  let recoverySignedIn = initMessenger.call(
    'AuthenticationController:getState',
  ).isSignedIn;
  const cleanupRecovery = bindOrderRecoveryLifecycle({
    service: controller,
    isUnlocked: () =>
      initMessenger.call('KeyringController:getState').isUnlocked,
    isSignedIn: () =>
      initMessenger.call('AuthenticationController:getState').isSignedIn,
    isEnabled: () =>
      resolveVenueAuthProfile(
        parsePredictConfig(
          getState().engine.backgroundState.RemoteFeatureFlagController
            ?.remoteFeatureFlags?.predictConfig,
        ),
      ) !== undefined,
    getIdentityScope: async () => {
      const profile = await initMessenger.call(
        'AuthenticationController:getSessionProfile',
      );
      return profile.canonicalProfileId || undefined;
    },
    subscribeSession: (listener) => {
      const changed = () => listener();
      const authenticationChanged = () => {
        const signedIn = initMessenger.call(
          'AuthenticationController:getState',
        ).isSignedIn;
        if (signedIn !== recoverySignedIn) {
          recoverySignedIn = signedIn;
          controller.suspendRecovery();
          listener();
        }
      };
      const profileChanged = () => {
        controller.suspendRecovery();
        listener();
      };
      initMessenger.subscribe('KeyringController:lock', changed);
      initMessenger.subscribe('KeyringController:unlock', changed);
      initMessenger.subscribe(
        'AuthenticationController:stateChange',
        authenticationChanged,
      );
      initMessenger.subscribe(
        'AuthenticationController:profileSignIn',
        profileChanged,
      );
      initMessenger.subscribe(
        'RemoteFeatureFlagController:stateChange',
        changed,
      );
      return () => {
        initMessenger.unsubscribe('KeyringController:lock', changed);
        initMessenger.unsubscribe('KeyringController:unlock', changed);
        initMessenger.unsubscribe(
          'AuthenticationController:stateChange',
          authenticationChanged,
        );
        initMessenger.unsubscribe(
          'AuthenticationController:profileSignIn',
          profileChanged,
        );
        initMessenger.unsubscribe(
          'RemoteFeatureFlagController:stateChange',
          changed,
        );
      };
    },
  });
  controller.setLifecycleCleanup(() => {
    unsubscribeVenue();
    cleanupRecovery();
  });
  return { controller };
};

export const predictFundingServiceInit: MessengerClientInitFunction<
  PredictFundingService,
  PredictFundingServiceMessenger,
  PredictFundingServiceInitMessenger
> = ({ controllerMessenger, initMessenger, getState }) => {
  // Funding composition lives here, at the Engine composition root, with its
  // own client: funding calls are single-flight workflow calls, never cached
  // reads. Deposits are device-signed (`funding.deposit`), while Withdrawals
  // are bearer-only: Kalshi refuses device signatures on
  // `/isv/withdraw/crypto`, and the backend resolves the user, the
  // destination, and the idempotency key. So this client needs the deposit
  // signing hooks and no dispatch journal.
  const adapter = new KalshiRemoteAdapter(
    new PredictApiReadClient({
      baseUrl: getPredictApiUrl(),
      clientVersion: packageJSON.version,
      clientPlatform: Platform.OS,
      getAnalyticsEnabled: () => analytics.isEnabled(),
      getBearerToken: () =>
        initMessenger.call('AuthenticationController:getBearerToken'),
      // The deposit address request is device-signed (funding.deposit).
      signOperation: (operation, input) =>
        initMessenger.call(
          'PredictDeviceAuthService:signOperation',
          operation,
          input,
        ),
      invalidateSigningSession: () =>
        initMessenger.call('PredictDeviceAuthService:invalidateA2t'),
    }),
    {
      getApprovalGeneration: () =>
        initMessenger.call('PredictDeviceAuthService:getApprovalGeneration'),
    },
  );
  const controller = new PredictFundingService({
    messenger: controllerMessenger,
    funding: adapter.funding,
    venueId: adapter.venueId,
    getTransactions: () => {
      const state = initMessenger.call('TransactionController:getState');
      return Array.isArray(state?.transactions) ? state.transactions : [];
    },
    journal: createDepositStatusJournal(StorageWrapper),
    getIdentityScope: async () => {
      const profile = await initMessenger.call(
        'AuthenticationController:getSessionProfile',
      );
      return profile?.canonicalProfileId || undefined;
    },
  });

  // Lock stops observation; replacing the identity also detaches funding state.
  // Deposit resume/polling also follows unlock, sign-in, and Active Venue.
  let notifyDepositLifecycle: (forceResume?: boolean) => void = () => undefined;
  const onLock = () => {
    controller.stopObserving();
    notifyDepositLifecycle();
  };
  const onUnlock = () => {
    notifyDepositLifecycle();
  };
  const onProfileSignIn = () => {
    controller.changeIdentity();
    notifyDepositLifecycle(true);
  };
  let signedIn = Boolean(
    initMessenger.call('AuthenticationController:getState')?.isSignedIn,
  );
  const authenticationChanged = () => {
    const next = Boolean(
      initMessenger.call('AuthenticationController:getState')?.isSignedIn,
    );
    if (next !== signedIn) {
      signedIn = next;
      controller.changeIdentity();
      notifyDepositLifecycle();
    }
  };
  initMessenger.subscribe('KeyringController:lock', onLock);
  initMessenger.subscribe('KeyringController:unlock', onUnlock);
  initMessenger.subscribe(
    'AuthenticationController:profileSignIn',
    onProfileSignIn,
  );
  initMessenger.subscribe(
    'AuthenticationController:stateChange',
    authenticationChanged,
  );
  // An Active Venue change means the observed funding operations belong to a
  // Venue this session no longer serves.
  const unsubscribeVenue = subscribeToActiveVenueChanges(
    { getState, subscribe: (listener) => store.subscribe(listener) },
    () => {
      controller.changeIdentity();
      notifyDepositLifecycle();
    },
  );
  const cleanupDepositResume = bindDepositResumeLifecycle({
    service: controller,
    isKalshiActive: () => {
      const active = selectActiveVenue(getState());
      return active.status === 'ready' && active.venue === KALSHI_VENUE_ID;
    },
    isUnlocked: () =>
      Boolean(initMessenger.call('KeyringController:getState')?.isUnlocked),
    isSignedIn: () =>
      Boolean(
        initMessenger.call('AuthenticationController:getState')?.isSignedIn,
      ),
    subscribeSession: (listener) => {
      notifyDepositLifecycle = listener;
      return () => {
        notifyDepositLifecycle = () => undefined;
      };
    },
  });

  controller.setLifecycleCleanup(() => {
    cleanupDepositResume();
    initMessenger.unsubscribe('KeyringController:lock', onLock);
    initMessenger.unsubscribe('KeyringController:unlock', onUnlock);
    initMessenger.unsubscribe(
      'AuthenticationController:profileSignIn',
      onProfileSignIn,
    );
    initMessenger.unsubscribe(
      'AuthenticationController:stateChange',
      authenticationChanged,
    );
    unsubscribeVenue();
  });
  return { controller };
};
