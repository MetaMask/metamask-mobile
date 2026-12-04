import { EVENT_NAME } from '../../../core/Analytics/MetaMetrics.events';
import type { ABTestAnalyticsMapping } from '../../../util/analytics/abTestAnalytics.types';

// String literals (not ActionLocation / AddressListViewedSource) keep this
// module out of the heavy addressListViewedTracking → networks import graph.

/** LaunchDarkly key: `{team}{TICKET}Abtest{Name}`. */
export const HOME_FUNDING_LIST_AB_KEY = 'homeTMCU1950AbtestHomeFundingList';

export enum HomeFundingListVariant {
  Control = 'control',
  Treatment = 'treatment',
}

interface HomeFundingListVariantConfig {
  showFundingList: boolean;
}

export const HOME_FUNDING_LIST_VARIANTS: Record<
  HomeFundingListVariant,
  HomeFundingListVariantConfig
> = {
  [HomeFundingListVariant.Control]: { showFundingList: false },
  [HomeFundingListVariant.Treatment]: { showFundingList: true },
};

export const HOME_FUNDING_LIST_ENTRY_POINT = 'home_funding_sheet';

export const HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS = {
  experimentName: 'Home funding list',
  variationNames: {
    control: 'Onboarding checklist',
    treatment: 'Static funding list (Receive, Buy)',
  },
} as const;

/** Symmetric AB attribution for checklist + funding-list funding surfaces. */
export const HOME_FUNDING_LIST_AB_TEST_ANALYTICS_MAPPING: ABTestAnalyticsMapping =
  {
    flagKey: HOME_FUNDING_LIST_AB_KEY,
    validVariants: Object.values(HomeFundingListVariant),
    eventNames: [
      EVENT_NAME.HOME_VIEWED,
      EVENT_NAME.HOME_FUNDING_SHEET_VIEWED,
      EVENT_NAME.HOME_FUNDING_OPTION_CLICKED,
      EVENT_NAME.RAMPS_BUTTON_CLICKED,
      EVENT_NAME.ADDRESS_LIST_VIEWED,
      EVENT_NAME.ACTION_BUTTON_CLICKED,
    ],
    // Exclude control shell Home Viewed (`is_empty: true`); treatment skips sheet Viewed while awaiting.
    excludeWhenPropertiesMatch: {
      is_empty: true,
    },
    eventPropertyRequirements: {
      [EVENT_NAME.HOME_VIEWED]: {
        interaction_type: 'onboarding_checklist',
      },
      [EVENT_NAME.RAMPS_BUTTON_CLICKED]: {
        location: ['onboarding_checklist', HOME_FUNDING_LIST_ENTRY_POINT],
      },
      [EVENT_NAME.ADDRESS_LIST_VIEWED]: {
        source: ['onboarding_checklist', HOME_FUNDING_LIST_ENTRY_POINT],
      },
      [EVENT_NAME.ACTION_BUTTON_CLICKED]: {
        location: ['onboarding_checklist', HOME_FUNDING_LIST_ENTRY_POINT],
      },
    },
  };
