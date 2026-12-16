import { PerpsMode } from '@metamask/perps-controller';
import { initialState as bridgeInitialState } from '../../../app/core/redux/slices/bridge';
import { BridgeViewMode } from '../../../app/components/UI/Bridge/types';
import type { DeeplinkFixtureState } from '../../../app/core/DeeplinkManager/__fixtures__/deeplinkUriCases';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import { initialStatePerps } from './perpsStatePreset';
import type { StateFixtureBuilder } from '../stateFixture';
import { buildNotificationsState } from './notifications';

/**
 * Baseline Redux state for the deeplink resolve-mode contract suite: unlocked
 * existing account, supported mainnet network, returning Perps user with Pro
 * mode off, Predict home redesign off (flag absent), notifications enabled, and
 * the Rewards-tab layout (Social V1 control). Named variants live below —
 * feature teams add a `DeeplinkFixtureState` plus its remote flags/override
 * when a case needs one.
 */
const baselineBuilder = (): StateFixtureBuilder =>
  initialStatePerps({ socialEnabled: false })
    .withOverrides(buildNotificationsState())
    .withOverrides({
      engine: {
        backgroundState: {
          PerpsController: {
            isFirstTimeUser: { mainnet: false, testnet: false },
          },
        },
      },
    });

const STATE_REMOTE_FLAGS: Partial<
  Record<Exclude<DeeplinkFixtureState, 'baseline'>, Record<string, unknown>>
> = {
  'perps-pro': {
    perpsProModeEnabled: { enabled: true, minimumVersion: '0.0.0' },
  },
  'perps-pro-active': {
    perpsProModeEnabled: { enabled: true, minimumVersion: '0.0.0' },
  },
  'predict-kalshi': {
    predictConfig: {
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true },
      },
      venueSelection: { enabled: false },
    },
  },
};

const STATE_OVERRIDES: Partial<
  Record<Exclude<DeeplinkFixtureState, 'baseline'>, DeepPartial<RootState>>
> = {
  'perps-first-time': {
    engine: {
      backgroundState: {
        PerpsController: {
          isFirstTimeUser: { mainnet: true, testnet: true },
        },
      },
    },
  },
  'perps-pro-active': {
    engine: {
      backgroundState: {
        PerpsController: {
          mode: PerpsMode.Pro,
        },
      },
    },
  },
  'rewards-stale': {
    rewards: {
      pendingDeeplink: { page: 'campaigns', campaign: 'ondo' },
    },
  },
  'swap-session-seeded': {
    bridge: {
      ...bridgeInitialState,
      sourceAmount: '42',
      isMaxSourceAmount: true,
      bridgeViewMode: BridgeViewMode.Unified,
    },
  },
};

export const initialStateDeeplinks = (
  name: DeeplinkFixtureState = 'baseline',
): DeepPartial<RootState> => {
  const builder = baselineBuilder();
  if (name === 'baseline') {
    return builder.build();
  }

  let configured: StateFixtureBuilder = builder;
  const remoteFlags = STATE_REMOTE_FLAGS[name];
  if (remoteFlags) {
    configured = configured.withRemoteFeatureFlags(remoteFlags);
  }
  const overrides = STATE_OVERRIDES[name];
  if (overrides) {
    configured = configured.withOverrides(overrides);
  }
  return configured.build();
};
