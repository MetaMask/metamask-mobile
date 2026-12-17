import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { isCaipAssetType } from '@metamask/utils';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { navigateWithDetails } from '../../../../util/navigation/navUtils';
import { useSelector } from 'react-redux';
import {
  RampIntent,
  RampType as AggregatorRampType,
} from '../Aggregator/types';
import { createRampNavigationDetails } from '../Aggregator/routes/utils';
import { createTokenSelectionNavDetails } from '../Views/TokenSelection/TokenSelection';
import { createBuildQuoteNavDetails } from '../Views/BuildQuote';
import type { BuyFlowOrigin } from '../Views/BuildQuote/BuildQuote';
import { createRampUnsupportedModalNavigationDetails } from '../components/RampUnsupportedModal/RampUnsupportedModal';
import { createEligibilityFailedModalNavigationDetails } from '../components/EligibilityFailedModal/EligibilityFailedModal';
import { useRampsTokens } from './useRampsTokens';
import { useRampsUserRegion } from './useRampsUserRegion';
import { useRampsCountries } from './useRampsCountries';
import { isRampRegionDefinitivelyUnsupported } from '../utils/rampRegionEligibility';
import { isRampsServiceDisruptionActive } from '../utils/rampsServiceDisruption';
import { createRampsServiceDisruptionModalNavigationDetails } from '../components/RampsServiceDisruptionModal/RampsServiceDisruptionModal';
import { selectRampsServiceDisruptionRegions } from '../../../../selectors/featureFlagController/rampsServiceDisruption';
import Engine from '../../../../core/Engine';
import { selectGeolocationLocation } from '../../../../selectors/geolocationController';
import { UNKNOWN_LOCATION } from '@metamask/geolocation-controller';
import { selectProviders } from '../../../../selectors/rampsController';
import {
  startRampsBuyCufTrace,
  surfaceFromBuyFlowOrigin,
} from '../utils/rampsBuyCufTrace';
import type { RampsBuyCufSurface } from '../constants/rampsBuyCufTags';

/**
 * Hook that returns functions to navigate to ramp flows.
 *
 * @returns An object containing navigation functions:
 * - goToBuy: Unified V2 routing gated by RampsController region/eligibility
 * - goToAggregator: deprecated Always navigates to aggregator BUY flow (bypasses smart routing)
 * - goToSell: Always navigates to aggregator SELL flow
 */
export const useRampNavigation = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const geolocationLocation = useSelector(selectGeolocationLocation);
  const rampsServiceDisruptionRegions = useSelector(
    selectRampsServiceDisruptionRegions,
  );
  const { userRegion } = useRampsUserRegion();
  const { countries } = useRampsCountries();
  const {
    setSelectedToken,
    tokens: rampsTokens,
    isLoading: tokensLoading,
    error: tokensError,
  } = useRampsTokens();
  const {
    data: providers,
    isLoading: providersLoading,
    error: providersError,
  } = useSelector(selectProviders);

  const goToBuy = useCallback(
    async (
      intent?: RampIntent,
      options?: {
        overrideUnifiedRouting?: boolean;
        buyFlowOrigin?: BuyFlowOrigin;
        surface?: RampsBuyCufSurface;
      },
    ) => {
      const { overrideUnifiedRouting = false } = options || {};

      const isUnifiedRoutingEnabled = !overrideUnifiedRouting;

      const startBuyCufIfUnified = () => {
        if (!isUnifiedRoutingEnabled) {
          return;
        }
        startRampsBuyCufTrace({
          surface:
            options?.surface ??
            surfaceFromBuyFlowOrigin(options?.buyFlowOrigin),
        });
      };

      // Resolve the best available geolocation; only the unified path refreshes.
      let location: string | undefined = geolocationLocation;
      if (
        isUnifiedRoutingEnabled &&
        (!location || location === UNKNOWN_LOCATION)
      ) {
        location = await Promise.resolve(
          Engine.context.GeolocationController?.refreshGeolocation?.(),
        ).catch(() => undefined);
      }

      // Region service disruption kill-switch — applies to every buy entry point (including
      // the deprecated aggregator/reorder path) and takes precedence over the
      // eligibility/unsupported gating below.
      if (
        isRampsServiceDisruptionActive(
          rampsServiceDisruptionRegions,
          userRegion,
          location,
        )
      ) {
        navigateWithDetails(
          navigation,
          createRampsServiceDisruptionModalNavigationDetails(),
        );
        return;
      }

      // Treat a fully-loaded V2 catalog with no providers or no buyable tokens
      // as region-unavailable. Only fires once provider/token data has settled
      // (not loading, no error) so transient states don't trip the modal.
      const v2CatalogHasLoaded =
        !overrideUnifiedRouting &&
        !providersLoading &&
        !tokensLoading &&
        !providersError &&
        !tokensError;
      const v2CatalogHasNoProviders =
        v2CatalogHasLoaded && rampsTokens && providers.length === 0;
      const v2CatalogHasNoBuyableTokens =
        v2CatalogHasLoaded &&
        rampsTokens &&
        !rampsTokens.allTokens.some((token) => token.tokenSupported);
      const isV2CatalogUnsupported =
        v2CatalogHasNoProviders || v2CatalogHasNoBuyableTokens;

      if (isUnifiedRoutingEnabled) {
        if (!location || location === UNKNOWN_LOCATION) {
          navigateWithDetails(
            navigation,
            createEligibilityFailedModalNavigationDetails(),
          );
          return;
        }

        if (isRampRegionDefinitivelyUnsupported(userRegion, countries)) {
          navigateWithDetails(
            navigation,
            createRampUnsupportedModalNavigationDetails(),
          );
          return;
        }

        if (isV2CatalogUnsupported) {
          navigateWithDetails(
            navigation,
            createRampUnsupportedModalNavigationDetails(),
          );
          return;
        }
      }

      if (intent?.assetId && !overrideUnifiedRouting) {
        // Fail closed on a structurally malformed id, independent of catalog
        // load state: a bad CAIP-19 id must never reach BuildQuote. Mirror
        // `handleRampUrl` and fall back to manual token selection so the user
        // can still buy.
        if (!isCaipAssetType(intent.assetId)) {
          startBuyCufIfUnified();
          navigateWithDetails(navigation, createTokenSelectionNavDetails());
          return;
        }

        // Ask the controller for the catalog's canonical spelling. Pure read:
        // `undefined` means unlisted or the catalog has not loaded (structurally
        // malformed ids were already routed to token selection above).
        const canonicalAssetId =
          Engine.context.RampsController.getCanonicalAssetId(intent.assetId);

        if (rampsTokens) {
          // Catalog is loaded: fail closed. An unlisted id yields no canonical
          // match, so the gate routes it to the unsupported modal (malformed
          // ids were already routed to token selection above).
          const matchedToken = canonicalAssetId
            ? rampsTokens.allTokens.find(
                (tok) => tok.assetId === canonicalAssetId,
              )
            : undefined;
          if (!matchedToken || !matchedToken.tokenSupported) {
            navigateWithDetails(
              navigation,
              createRampUnsupportedModalNavigationDetails(),
            );
            return;
          }
        }

        // Pass the raw intent id to the controller; it validates and
        // canonicalizes at its own boundary. It can throw before the catalog
        // has loaded (the id is a valid CAIP type by now, just not yet listed),
        // which we tolerate here.
        try {
          setSelectedToken(intent.assetId);
        } catch {
          // Token may not be in the controller's list yet (still loading) or
          // unlisted, so navigate with the best id we have.
        }
        startBuyCufIfUnified();
        // When the catalog has not loaded `canonicalAssetId` is undefined; fall
        // back to the raw id so the deep-linked token still opens (today's
        // tolerant passthrough). Once loaded, the gate above guarantees a
        // canonical match, so this is the catalog spelling.
        const buildQuoteAssetId = canonicalAssetId ?? intent.assetId;
        // Forward the intent amount (TMCU-1950 Home funding list) so BuildQuote
        // opens with the region default instead of the hardcoded fallback.
        const intentAmount =
          intent.amount !== undefined && intent.amount !== ''
            ? Number(intent.amount)
            : undefined;
        navigateWithDetails(
          navigation,
          createBuildQuoteNavDetails({
            assetId: buildQuoteAssetId,
            buyFlowOrigin: options?.buyFlowOrigin,
            ...(intentAmount !== undefined &&
              Number.isFinite(intentAmount) &&
              intentAmount > 0 && { amount: intentAmount }),
          }),
        );
        return;
      }

      if (!intent?.assetId && !overrideUnifiedRouting) {
        startBuyCufIfUnified();
        navigateWithDetails(navigation, createTokenSelectionNavDetails());
        return;
      }

      navigateWithDetails(
        navigation,
        createRampNavigationDetails(AggregatorRampType.BUY, intent),
      );
    },
    [
      setSelectedToken,
      navigation,
      userRegion,
      countries,
      rampsTokens,
      tokensLoading,
      tokensError,
      providers,
      providersLoading,
      providersError,
      geolocationLocation,
      rampsServiceDisruptionRegions,
    ],
  );

  /**
   * @deprecated Use goToBuy instead. This function always navigates to the aggregator BUY flow,
   * bypassing unified routing. Use goToBuy for smart routing that respects user preferences.
   */
  const goToAggregator = useCallback(
    (intent?: RampIntent) => {
      void goToBuy(intent, { overrideUnifiedRouting: true });
    },
    [goToBuy],
  );

  const goToSell = useCallback(
    (intent?: RampIntent) => {
      navigateWithDetails(
        navigation,
        createRampNavigationDetails(AggregatorRampType.SELL, intent),
      );
    },
    [navigation],
  );

  return { goToBuy, goToAggregator, goToSell };
};
