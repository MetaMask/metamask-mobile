import { PerpsMode } from '@metamask/perps-controller';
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
const perpsControllerOverrides = (
  state: Record<string, unknown>,
): DeepPartial<RootState> => ({
  engine: { backgroundState: { PerpsController: state } },
});

const baselineBuilder = (): StateFixtureBuilder =>
  initialStatePerps({ socialEnabled: false })
    .withOverrides(buildNotificationsState())
    .withOverrides(
      perpsControllerOverrides({
        isFirstTimeUser: { mainnet: false, testnet: false },
      }),
    );

const PERPS_PRO_FLAGS = {
  perpsProModeEnabled: { enabled: true, minimumVersion: '0.0.0' },
};

const STATE_REMOTE_FLAGS: Partial<
  Record<Exclude<DeeplinkFixtureState, 'baseline'>, Record<string, unknown>>
> = {
  'perps-pro': PERPS_PRO_FLAGS,
  'perps-pro-active': PERPS_PRO_FLAGS,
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
  'perps-first-time': perpsControllerOverrides({
    isFirstTimeUser: { mainnet: true, testnet: true },
  }),
  'perps-pro-active': perpsControllerOverrides({ mode: PerpsMode.Pro }),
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
