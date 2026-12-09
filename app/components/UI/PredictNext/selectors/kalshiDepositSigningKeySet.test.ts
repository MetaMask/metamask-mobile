import type { RootState } from '../../../../reducers';
import { BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS } from '../auth/kalshiDepositSigningKeys';
import type { PredictConfig } from '../config/predictConfig';
import {
  isKalshiDepositVerificationEnabled,
  selectKalshiDepositSigningKeySet,
} from './kalshiDepositSigningKeySet';

const DEMO_KID = 'kalshi-demo-isv-deposit-2026-12';

const configOf = ({
  predict = true,
  kalshi = true,
  revokedPayloadSigningKeyIds = [],
}: {
  predict?: boolean;
  kalshi?: boolean;
  revokedPayloadSigningKeyIds?: string[];
} = {}): PredictConfig => ({
  enabled: predict,
  venues: {
    polymarket: { enabled: false },
    kalshi: { enabled: kalshi, revokedPayloadSigningKeyIds },
  },
  venueSelection: { enabled: false },
});

/**
 * The selector reads its environment from `process.env.MM_API_ENV`, which the
 * test Babel config inlines at transform time. An assertion here therefore
 * pins the environment-independent parts of the result: the flag-driven
 * refusals, and that the answer always comes from the bundled map.
 */
const createState = (config: PredictConfig): RootState =>
  ({
    settings: { basicFunctionalityEnabled: true },
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          remoteFeatureFlags: { predictConfig: config },
          localOverrides: {},
        },
      },
    },
  }) as unknown as RootState;

describe('isKalshiDepositVerificationEnabled', () => {
  it('is on only while Predict and the Kalshi venue are both on', () => {
    expect(isKalshiDepositVerificationEnabled(configOf())).toBe(true);
    expect(
      isKalshiDepositVerificationEnabled(configOf({ predict: false })),
    ).toBe(false);
    expect(
      isKalshiDepositVerificationEnabled(configOf({ kalshi: false })),
    ).toBe(false);
  });
});

describe('selectKalshiDepositSigningKeySet', () => {
  it('reports verification as off, with no alert, while the Kalshi venue is off', () => {
    expect(
      selectKalshiDepositSigningKeySet(
        createState(configOf({ kalshi: false })),
      ),
    ).toMatchObject({
      usable: false,
      refusal: 'verification-disabled',
      alert: false,
    });
  });

  it('reports verification as off, with no alert, while Predict itself is off', () => {
    expect(
      selectKalshiDepositSigningKeySet(
        createState(configOf({ predict: false })),
      ),
    ).toMatchObject({
      usable: false,
      refusal: 'verification-disabled',
      alert: false,
    });
  });

  it('names the environment and the bundled revision it read', () => {
    const result = selectKalshiDepositSigningKeySet(createState(configOf()));

    expect(result.revision).toBe(
      BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[result.env].revision,
    );
    if (result.usable) {
      expect(result.keys).toStrictEqual(
        BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[result.env].keys,
      );
      expect(result.audience).toBe(
        BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[result.env].audience,
      );
    }
  });

  it('refuses and alerts once the flag revokes the bundled demo kid', () => {
    const result = selectKalshiDepositSigningKeySet(
      createState(configOf({ revokedPayloadSigningKeyIds: [DEMO_KID] })),
    );

    // Revoking the only bundled demo key leaves demo nothing to verify with.
    // Any other environment already has nothing, so this holds everywhere.
    expect(result).toMatchObject({ usable: false, alert: true });
  });

  it('gets no key and no audience from the flag', () => {
    const attackerKid = 'attacker';
    const attackerAudience = 'attacker-audience';
    const smuggled = {
      ...configOf(),
      venues: {
        ...configOf().venues,
        kalshi: {
          ...configOf().venues.kalshi,
          keys: [{ kid: attackerKid, alg: 'ES256' }],
          trustedKeys: [{ kid: attackerKid, alg: 'ES256' }],
          revokedPayloadSigningKeyIds: [],
        },
      },
      aud: attackerAudience,
      trustedDepositKeys: [{ kid: attackerKid, alg: 'ES256' }],
    } as unknown as PredictConfig;

    const result = selectKalshiDepositSigningKeySet(createState(smuggled));

    // Whatever the flag says, the answer is the bundled answer. The flag's
    // only lever, `revokedPayloadSigningKeyIds`, is empty here.
    expect(result.revision).toBe(
      BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[result.env].revision,
    );
    expect(JSON.stringify(result)).not.toContain(attackerKid);
    expect(JSON.stringify(result)).not.toContain(attackerAudience);
  });
});
