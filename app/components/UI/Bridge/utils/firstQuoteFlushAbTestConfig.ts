import type { RootState } from '../../../../reducers';
import {
  selectFeatureFlagThresholdGroups,
  selectRemoteFeatureFlags,
} from '../../../../selectors/featureFlagController';
import { resolveABTestAssignment } from '../../../../util/abTest';

export const IMMEDIATE_FIRST_QUOTE_FETCH_AB_KEY =
  'swapsSWAPS5347AbtestImmediateFirstQuoteFetch';
export const YIELD_AFTER_FIRST_QUOTE_AB_KEY =
  'swapsSWAPS5348AbtestYieldAfterFirstQuote';
export const CONNECTION_WARMUP_AB_KEY = 'swapsAbtestConnectionWarmup';
export const SELECT_ASSET_INPUT_CACHE_AB_KEY =
  'swapsAbtestSelectAssetInputCache';
export const REQUEST_FIRST_QUOTE_FETCH_AB_KEY =
  'swapsAbtestRequestFirstQuoteFetch';

export enum FirstQuoteAbTestVariant {
  Control = 'control',
  Treatment = 'treatment',
}

export const selectFirstQuoteAbTestVariant = (
  state: RootState,
  flagKey: string,
): string =>
  resolveABTestAssignment(
    selectRemoteFeatureFlags(state),
    flagKey,
    Object.values(FirstQuoteAbTestVariant),
    selectFeatureFlagThresholdGroups(state),
  ).variantName;
