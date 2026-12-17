/** Why profile metrics sync is blocked, in check order. */
export type ProfileMetricsOptInBlockReason =
  | 'pna25_not_acknowledged'
  | 'basic_functionality_disabled'
  | 'analytics_disabled';

export interface ProfileMetricsOptInInputs {
  isPna25Acknowledged: boolean;
  isBasicFunctionalityEnabled: boolean;
  /** When on, MetaMetrics is not required. */
  isBasicFunctionalityConsolidationEnabled: boolean;
  isAnalyticsEnabled: boolean;
}

/**
 * The opt-in check behind profile metrics sync, shared by the controller gate
 * and the UI.
 *
 * @param inputs - Local state only.
 * @returns The first failing condition, or `null` when opted in.
 */
export const getProfileMetricsOptInBlockReason = ({
  isPna25Acknowledged,
  isBasicFunctionalityEnabled,
  isBasicFunctionalityConsolidationEnabled,
  isAnalyticsEnabled,
}: ProfileMetricsOptInInputs): ProfileMetricsOptInBlockReason | null => {
  if (!isPna25Acknowledged) {
    return 'pna25_not_acknowledged';
  }
  if (!isBasicFunctionalityEnabled) {
    return 'basic_functionality_disabled';
  }
  if (!isBasicFunctionalityConsolidationEnabled && !isAnalyticsEnabled) {
    return 'analytics_disabled';
  }
  return null;
};
