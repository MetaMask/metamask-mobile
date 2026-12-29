import { UnifiedSwapBridgeEventName } from '@metamask/bridge-controller';
import { ASSET_VIEWED_PROPERTY } from '../../../../core/Analytics/trade-transaction-funnel/assetViewedAnalytics';
import { EVENT_NAME } from '../../../../core/Analytics/MetaMetrics.events';
import type { ABTestAnalyticsMapping } from '../../../../util/analytics/abTestAnalytics.types';

export const MONEY_AS_DEFAULT_DESTINATION_AB_KEY =
  'swapsMoneyAsDefaultDestinationAbTest';

export const MONEY_AS_DEFAULT_DESTINATION_VARIANTS = {
  control: { useMoneyAsDefaultDest: false },
  treatment: { useMoneyAsDefaultDest: true },
} as const;

export const MONEY_AS_DEFAULT_DESTINATION_EXPOSURE_METADATA = {
  experimentName: 'Money as Default Destination',
  variationNames: {
    control: 'Chain default dest token',
    treatment: 'Money account as dest',
  },
} as const;

export const MONEY_AS_DEFAULT_DESTINATION_AB_TEST_ANALYTICS_MAPPING: ABTestAnalyticsMapping =
  {
    flagKey: MONEY_AS_DEFAULT_DESTINATION_AB_KEY,
    validVariants: Object.keys(MONEY_AS_DEFAULT_DESTINATION_VARIANTS),
    eventNames: [
      EVENT_NAME.ADVANCED_ORDER_PAGE_VIEWED,
      EVENT_NAME.SWAP_PAGE_VIEWED,
      EVENT_NAME.ASSET_VIEWED,
      UnifiedSwapBridgeEventName.AssetPickerOpened,
      UnifiedSwapBridgeEventName.QuotesRequested,
      UnifiedSwapBridgeEventName.QuotesReceived,
      UnifiedSwapBridgeEventName.Submitted,
      UnifiedSwapBridgeEventName.Completed,
    ],
    eventPropertyRequirements: {
      [EVENT_NAME.ASSET_VIEWED]: {
        [ASSET_VIEWED_PROPERTY.TRADE_TYPE]: 'Swaps',
      },
    },
  };
