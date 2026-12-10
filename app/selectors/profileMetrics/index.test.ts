import { getDefaultAnalyticsControllerState } from '@metamask/analytics-controller';
import type { RootState } from '../../reducers';
import { selectIsBasicFunctionalityConsolidationEnabled } from '../featureFlagController/basicFunctionalityConsolidation';
import {
  selectIsProfileMetricsSyncing,
  selectProfileMetricsOptInBlockReason,
} from '.';

jest.mock('../featureFlagController/basicFunctionalityConsolidation', () => ({
  selectIsBasicFunctionalityConsolidationEnabled: jest.fn(() => false),
}));

const buildState = ({
  isPna25Acknowledged = true,
  basicFunctionalityEnabled = true,
  analyticsOptedIn = true,
}: {
  isPna25Acknowledged?: boolean;
  basicFunctionalityEnabled?: boolean;
  analyticsOptedIn?: boolean;
} = {}): RootState =>
  ({
    legalNotices: { isPna25Acknowledged },
    settings: { basicFunctionalityEnabled },
    engine: {
      backgroundState: {
        AnalyticsController: {
          ...getDefaultAnalyticsControllerState(),
          optedIn: analyticsOptedIn,
        },
      },
    },
  }) as unknown as RootState;

describe('selectProfileMetricsOptInBlockReason', () => {
  beforeEach(() => {
    jest
      .mocked(selectIsBasicFunctionalityConsolidationEnabled)
      .mockReturnValue(false);
  });

  it('returns null for an opted-in user', () => {
    expect(selectProfileMetricsOptInBlockReason(buildState())).toBeNull();
  });

  it('reports PNA25 for a wallet that never acknowledged it, even with MetaMetrics off', () => {
    expect(
      selectProfileMetricsOptInBlockReason(
        buildState({ isPna25Acknowledged: false, analyticsOptedIn: false }),
      ),
    ).toBe('pna25_not_acknowledged');
  });

  it('reports basic functionality when it is off', () => {
    expect(
      selectProfileMetricsOptInBlockReason(
        buildState({ basicFunctionalityEnabled: false }),
      ),
    ).toBe('basic_functionality_disabled');
  });

  it('reports analytics when MetaMetrics is off', () => {
    expect(
      selectProfileMetricsOptInBlockReason(
        buildState({ analyticsOptedIn: false }),
      ),
    ).toBe('analytics_disabled');
  });

  it('does not need MetaMetrics when consolidation is on', () => {
    jest
      .mocked(selectIsBasicFunctionalityConsolidationEnabled)
      .mockReturnValue(true);

    expect(
      selectProfileMetricsOptInBlockReason(
        buildState({ analyticsOptedIn: false }),
      ),
    ).toBeNull();
  });

  it('still reports PNA25 when the AnalyticsController state is not loaded', () => {
    const state = buildState({ isPna25Acknowledged: false });
    delete (state.engine.backgroundState as unknown as Record<string, unknown>)
      .AnalyticsController;

    expect(selectProfileMetricsOptInBlockReason(state)).toBe(
      'pna25_not_acknowledged',
    );
  });
});

describe('selectIsProfileMetricsSyncing', () => {
  it('returns true when profileMetricsSyncStatus is syncing', () => {
    const state = {
      engine: {
        backgroundState: {
          ProfileMetricsController: { profileMetricsSyncStatus: 'syncing' },
        },
      },
    } as unknown as RootState;

    expect(selectIsProfileMetricsSyncing(state)).toBe(true);
  });

  it('returns false when idle or controller state is missing', () => {
    const idleState = {
      engine: {
        backgroundState: {
          ProfileMetricsController: { profileMetricsSyncStatus: 'idle' },
        },
      },
    } as unknown as RootState;

    expect(selectIsProfileMetricsSyncing(idleState)).toBe(false);
    expect(selectIsProfileMetricsSyncing({} as RootState)).toBe(false);
  });
});
