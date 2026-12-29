import {
  getProfileMetricsOptInBlockReason,
  type ProfileMetricsOptInInputs,
} from './getProfileMetricsOptInBlockReason';

const OPTED_IN: ProfileMetricsOptInInputs = {
  isPna25Acknowledged: true,
  isBasicFunctionalityEnabled: true,
  isBasicFunctionalityConsolidationEnabled: false,
  isAnalyticsEnabled: true,
};

describe('getProfileMetricsOptInBlockReason', () => {
  it('returns null when every condition holds', () => {
    expect(getProfileMetricsOptInBlockReason(OPTED_IN)).toBeNull();
  });

  it('reports PNA25 when the notice is not acknowledged', () => {
    expect(
      getProfileMetricsOptInBlockReason({
        ...OPTED_IN,
        isPna25Acknowledged: false,
      }),
    ).toBe('pna25_not_acknowledged');
  });

  it('reports basic functionality when it is off', () => {
    expect(
      getProfileMetricsOptInBlockReason({
        ...OPTED_IN,
        isBasicFunctionalityEnabled: false,
      }),
    ).toBe('basic_functionality_disabled');
  });

  it('reports analytics when MetaMetrics is off and consolidation is not on', () => {
    expect(
      getProfileMetricsOptInBlockReason({
        ...OPTED_IN,
        isAnalyticsEnabled: false,
      }),
    ).toBe('analytics_disabled');
  });

  it('ignores MetaMetrics when consolidation is on', () => {
    expect(
      getProfileMetricsOptInBlockReason({
        ...OPTED_IN,
        isBasicFunctionalityConsolidationEnabled: true,
        isAnalyticsEnabled: false,
      }),
    ).toBeNull();
  });

  it('reports PNA25 first when several conditions fail', () => {
    expect(
      getProfileMetricsOptInBlockReason({
        isPna25Acknowledged: false,
        isBasicFunctionalityEnabled: false,
        isBasicFunctionalityConsolidationEnabled: false,
        isAnalyticsEnabled: false,
      }),
    ).toBe('pna25_not_acknowledged');
  });

  it('still blocks on basic functionality when consolidation is on', () => {
    expect(
      getProfileMetricsOptInBlockReason({
        ...OPTED_IN,
        isBasicFunctionalityEnabled: false,
        isBasicFunctionalityConsolidationEnabled: true,
      }),
    ).toBe('basic_functionality_disabled');
  });
});
