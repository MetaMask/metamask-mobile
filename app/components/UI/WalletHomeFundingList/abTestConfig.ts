import { EVENT_NAME } from '../../../core/Analytics/MetaMetrics.events';
import { ActionLocation } from '../../../util/analytics/actionButtonTracking';
import { AddressListViewedSource } from '../../../util/analytics/addressListViewedTracking';
import type { ABTestAnalyticsMapping } from '../../../util/analytics/abTestAnalytics.types';

// ─── Home funding list (TMCU-1950) ──────────────────────────────────────────

/**
 * LaunchDarkly / remote flag key. Pattern: `{team}{TICKET}Abtest{Name}`.
 * Create the JSON flag in LD with the threshold array (control 0.5, treatment 1.0).
 */
export const HOME_FUNDING_LIST_AB_KEY = 'homeTMCU1950AbtestHomeFundingList';

export enum HomeFundingListVariant {
  Control = 'control',
  Treatment = 'treatment',
}

interface HomeFundingListVariantConfig {
  /** When true, the post-onboarding tile is the static Receive / Buy list. */
  showFundingList: boolean;
}

export const HOME_FUNDING_LIST_VARIANTS: Record<
  HomeFundingListVariant,
  HomeFundingListVariantConfig
> = {
  [HomeFundingListVariant.Control]: {
    showFundingList: false,
  },
  [HomeFundingListVariant.Treatment]: {
    showFundingList: true,
  },
};

/** Shared `entry_point` / location / source value for the treatment surface. */
export const HOME_FUNDING_LIST_ENTRY_POINT = 'home_funding_sheet';

export const HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS = {
  experimentName: 'Home funding list',
  variationNames: {
    control: 'Onboarding checklist',
    treatment: 'Static funding list (Receive, Buy)',
  },
} as const;

/**
 * Business-event attribution for the funding surface. Both arms are tagged
 * on their own surface so the comparison stays symmetric.
 */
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
    // Control fires Home Viewed during the balance shell with `is_empty: true`;
    // treatment skips sheet Viewed until the shell clears. Exclude shell impressions
    // so both arms only attribute real surface views.
    excludeWhenPropertiesMatch: {
      is_empty: true,
    },
    eventPropertyRequirements: {
      [EVENT_NAME.HOME_VIEWED]: {
        interaction_type: 'onboarding_checklist',
      },
      [EVENT_NAME.RAMPS_BUTTON_CLICKED]: {
        location: [
          ActionLocation.ONBOARDING_CHECKLIST,
          HOME_FUNDING_LIST_ENTRY_POINT,
        ],
      },
      [EVENT_NAME.ADDRESS_LIST_VIEWED]: {
        source: [
          AddressListViewedSource.ONBOARDING_CHECKLIST,
          AddressListViewedSource.HOME_FUNDING_SHEET,
        ],
      },
      [EVENT_NAME.ACTION_BUTTON_CLICKED]: {
        location: [
          ActionLocation.ONBOARDING_CHECKLIST,
          ActionLocation.HOME_FUNDING_SHEET,
        ],
      },
    },
  };
