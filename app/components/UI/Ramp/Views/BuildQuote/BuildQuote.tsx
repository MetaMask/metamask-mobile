import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  useNavigation,
  useFocusEffect,
  useIsFocused,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type { CaipChainId } from '@metamask/utils';
import ScreenLayout from '../../Aggregator/components/ScreenLayout';
import {
  AnimatedAmountDisplay,
  getFontSizeForInputLength,
} from '../../../../../component-library/components-temp/AnimatedAmountDisplay';
import { computeAmountUpdate } from '../../utils/computeAmountUpdate';
import { getRampCallbackBaseUrl } from '../../utils/getRampCallbackBaseUrl';
import { providerSupportsAsset } from '../../utils/providerSupportsAsset';
import { useProviderLimits } from '../../hooks/useProviderLimits';
import Keypad, { type KeypadChangeData, Keys } from '../../../../Base/Keypad';
import PaymentMethodPill from '../../components/PaymentMethodPill';
import QuickAmounts from '../../components/QuickAmounts';
import {
  Text,
  TextVariant,
  TextColor,
  FontFamily,
  FontWeight,
  Button,
  ButtonVariant,
  ButtonSize,
  IconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import useCurrency from '../../../../Base/Keypad/useCurrency';

import Routes from '../../../../../constants/navigation/Routes';
import { useStyles } from '../../../../hooks/useStyles';
import styleSheet from './BuildQuote.styles';
import { useFormatters } from '../../../../hooks/useFormatters';
import { useTokenNetworkInfo } from '../../hooks/useTokenNetworkInfo';
import {
  normalizeRampsAssetId,
  RampsOrderStatus,
} from '@metamask/ramps-controller';
import { useRampsController } from '../../hooks/useRampsController';
import {
  getLastUserProviderPick,
  useBuyScreenOwnsProviderPick,
} from '../../hooks/providerPickCoordination';
import { useRampsQuotes } from '../../hooks/useRampsQuotes';
import { useContinueWithQuote } from '../../hooks/useContinueWithQuote';
import useEmbeddedCheckout from '../../hooks/useEmbeddedCheckout';
import { createSettingsModalNavDetails } from '../Modals/SettingsModal';
import useRampAccountAddress from '../../hooks/useRampAccountAddress';
import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import { BuildQuoteSelectors } from '../../Aggregator/Views/BuildQuote/BuildQuote.testIds';
import { BUILD_QUOTE_TEST_IDS } from './BuildQuote.testIds';
import { createPaymentSelectionModalNavigationDetails } from '../Modals/PaymentSelectionModal';
import { createTokenNotAvailableModalNavigationDetails } from '../Modals/TokenNotAvailableModal';
import {
  useParams,
  navigateWithDetails,
} from '../../../../../util/navigation/navUtils';
import BannerAlert from '../../../../../component-library/components/Banners/Banner/variants/BannerAlert/BannerAlert';
import { BannerAlertSeverity } from '../../../../../component-library/components/Banners/Banner/variants/BannerAlert/BannerAlert.types';
import { parseUserFacingError } from '../../utils/parseUserFacingError';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import TruncatedError from '../../components/TruncatedError';
import { PROVIDER_LINKS } from '../../Aggregator/types';
import { useRampScreenPerformance } from '../../hooks/useRampScreenPerformance';
import {
  RAMP_SCREEN_CONTENT_STATE,
  RAMP_V2_SCREEN_ID,
} from '../../constants/rampScreenPerformance';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { formatAmountWithLocaleSeparators } from '../../../Bridge/utils/formatAmountWithLocaleSeparators';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import MicaDisclaimer from '../../components/MicaDisclaimer';
const BAILED_ORDER_STATUSES = new Set<RampsOrderStatus>([
  RampsOrderStatus.Precreated,
  RampsOrderStatus.IdExpired,
  RampsOrderStatus.Unknown,
]);

export function isBailedOrderStatus(
  status: RampsOrderStatus | undefined,
): boolean {
  return status != null && BAILED_ORDER_STATUSES.has(status);
}

/**
 * Identifies which flow the user used to enter the Buy screen.
 * - 'tokenInfo': Home → Tokens → Token Info → Buy
 * - 'homeTokenList': Home → (token list with Buy buttons) → Buy
 * - undefined: Home → Buy → Token Selection → BuildQuote (standard flow)
 */
export type BuyFlowOrigin = 'tokenInfo' | 'homeTokenList';

export interface BuildQuoteParams {
  assetId?: string;
  nativeFlowError?: string;
  /** Which flow the user used to enter the Buy screen. */
  buyFlowOrigin?: BuyFlowOrigin;
  /** Pre-fill the amount input (e.g. when restoring state after a navigation reset). */
  amount?: number;
}

/**
 * Creates navigation details for the BuildQuote screen (RampAmountInput).
 * This screen is nested inside TokenListRoutes, so navigation must go through
 * the parent route Routes.RAMP.TOKEN_SELECTION, then the intermediate
 * RootStack wrapper Routes.RAMP.TOKEN_SELECTION_ROOT, before reaching the
 * AMOUNT_INPUT leaf screen.
 */
export const createBuildQuoteNavDetails = (
  params?: BuildQuoteParams,
): readonly [
  string,
  {
    screen: string;
    params: {
      screen: string;
      params?: BuildQuoteParams;
    };
  },
] =>
  [
    Routes.RAMP.TOKEN_SELECTION,
    {
      screen: Routes.RAMP.TOKEN_SELECTION_ROOT,
      params: {
        screen: Routes.RAMP.AMOUNT_INPUT,
        params,
      },
    },
  ] as const;

const DEFAULT_AMOUNT = 100;

function BuildQuote() {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const isOnBuildQuoteScreen = useIsFocused();
  const tw = useTailwind();
  const { formatCurrency } = useFormatters();
  const hardwareTier = useMemo(() => getHardwareTier(), []);
  const networkTier = useNetworkTier();
  const amountAnimationEnabled = !(
    hardwareTier === 'LOW' && networkTier === 'SLOW_CELLULAR'
  );

  const params = useParams<BuildQuoteParams>();
  const initialAmount = params?.amount ?? DEFAULT_AMOUNT;

  const [amount, setAmount] = useState<string>(() => String(initialAmount));
  const [amountAsNumber, setAmountAsNumber] = useState<number>(initialAmount);
  const [userHasEnteredAmount, setUserHasEnteredAmount] = useState(
    params?.amount != null,
  );
  const [keyboardIsDirty, setKeyboardIsDirty] = useState(false);
  const [isContinueLoading, setIsContinueLoading] = useState(false);
  const [rampsError, setRampsError] = useState<string | null>(null);

  useEffect(() => {
    if (params?.nativeFlowError) {
      setRampsError(params.nativeFlowError);
      navigation.setParams({ nativeFlowError: undefined });
    }
  }, [params?.nativeFlowError, navigation]);

  const {
    userRegion,
    providers,
    controllerProviders,
    previouslyUsedProviderIds,
    selectedProvider,
    selectProviderForAsset,
    selectedToken,
    paymentMethods,
    paymentMethodsLoading,
    paymentMethodsFetching,
    paymentMethodsStatus,
    selectedPaymentMethod,
  } = useRampsController();
  const { continueWithQuote } = useContinueWithQuote();
  useBuyScreenOwnsProviderPick();

  const { trackEvent, createEventBuilder } = useAnalytics();
  const prevSelectedProviderRef = useRef(selectedProvider);

  /*
   * Resets the native flow error if the selected provider changes.
   */
  useEffect(() => {
    if (prevSelectedProviderRef.current !== selectedProvider) {
      prevSelectedProviderRef.current = selectedProvider;
      setRampsError(null);
    }
  }, [selectedProvider]);

  const tokenStateIsSettled =
    !params?.assetId || selectedToken?.assetId === params.assetId;

  // Every entry path passes the token in route params, while the Redux copy of
  // the selected token can still hold the previous one.
  const effectiveAssetId = params?.assetId ?? selectedToken?.assetId;

  const isTokenUnavailable = useMemo(() => {
    if (!selectedProvider || !effectiveAssetId) {
      return false;
    }

    if (!providerSupportsAsset(selectedProvider, effectiveAssetId)) {
      return true;
    }

    // Only determine unavailability after payment methods have fully settled.
    // This prevents the modal from flashing during loading/idle/error states
    // (e.g. after a provider change while the new query is still in flight).
    // Also wait for background refetches to complete — react-query may return
    // stale cached data (status='success') while refetching for a new provider.
    if (paymentMethodsStatus !== 'success' || paymentMethodsFetching) {
      return false;
    }

    // If payment methods returned results, token IS available
    // (payment methods API is more authoritative than supportedCryptoCurrencies)
    if (paymentMethods.length > 0) {
      return false;
    }

    // Payment methods loaded but empty
    if (tokenStateIsSettled) {
      return true;
    }

    return false;
  }, [
    selectedProvider,
    effectiveAssetId,
    paymentMethodsFetching,
    tokenStateIsSettled,
    paymentMethodsStatus,
    paymentMethods.length,
  ]);

  // Tracks which provider:token combination was last shown the modal,
  // so we don't duplicate-navigate within the same visit but DO re-show
  // when the combination changes.
  const lastShownUnavailableKeyRef = useRef<string>('');

  // Bump a counter on screen focus so the modal effect re-evaluates
  // when the user navigates away (e.g. token selection) and comes back.
  const [focusTrigger, setFocusTrigger] = useState(0);
  useFocusEffect(
    useCallback(() => {
      lastShownUnavailableKeyRef.current = '';
      setFocusTrigger((c) => c + 1);
    }, []),
  );

  // Providers left out for this token and region after they returned no
  // payment methods, so the next pick moves on instead of coming back to them.
  // A provider the user picks by hand gets another try.
  const regionCode = userRegion?.regionCode;
  const excludedProvidersRef = useRef<{
    key: string;
    ids: string[];
    userPickCount: number;
  }>({ key: '', ids: [], userPickCount: 0 });
  const getExcludedProviderIds = useCallback(
    (assetId: string) => {
      const key = `${regionCode}:${assetId}`;
      const userPick = getLastUserProviderPick();
      const excluded = excludedProvidersRef.current;
      if (excluded.key !== key) {
        excludedProvidersRef.current = {
          key,
          ids: [],
          userPickCount: userPick.count,
        };
      } else if (excluded.userPickCount !== userPick.count) {
        excluded.userPickCount = userPick.count;
        excluded.ids = excluded.ids.filter((id) => id !== userPick.providerId);
      }
      return excludedProvidersRef.current.ids;
    },
    [regionCode],
  );

  // Pick the provider for the token whenever the token, the provider list or
  // the history behind the pick changes. The start-up picker stays out while
  // this screen is mounted.
  const hasSelectedProvider = Boolean(selectedProvider);
  useEffect(() => {
    if (!isOnBuildQuoteScreen || !effectiveAssetId || providers.length === 0) {
      return;
    }
    selectProviderForAsset(effectiveAssetId, {
      excludeProviderIds: getExcludedProviderIds(effectiveAssetId),
    });
  }, [
    isOnBuildQuoteScreen,
    effectiveAssetId,
    providers,
    // The picker reads the controller's list, which can arrive after the
    // React Query copy in `providers`.
    controllerProviders,
    previouslyUsedProviderIds,
    hasSelectedProvider,
    selectProviderForAsset,
    getExcludedProviderIds,
  ]);

  const selectedProviderId = selectedProvider?.id;
  const selectedProviderListsToken = Boolean(
    selectedProvider &&
      effectiveAssetId &&
      providerSupportsAsset(selectedProvider, effectiveAssetId),
  );

  // When the selected provider can't serve the token, move to the next pick.
  // Only fall through to the "Token Not Available" modal when no provider is
  // left.
  useEffect(() => {
    if (!isOnBuildQuoteScreen || !isTokenUnavailable) {
      lastShownUnavailableKeyRef.current = '';
      return;
    }

    // Keep providers in deps so a provider list that loads late gets a pick.
    if (providers.length === 0) return;

    if (effectiveAssetId) {
      const excluded = getExcludedProviderIds(effectiveAssetId);
      // A provider that lists the token but returned no payment methods.
      if (
        selectedProviderId &&
        selectedProviderListsToken &&
        !excluded.includes(selectedProviderId)
      ) {
        excluded.push(selectedProviderId);
      }
      const nextProviderId = selectProviderForAsset(effectiveAssetId, {
        excludeProviderIds: excluded,
      });
      if (nextProviderId && nextProviderId !== selectedProviderId) return;
    }

    const key = `${selectedProviderId}:${effectiveAssetId}`;
    if (lastShownUnavailableKeyRef.current === key) return;

    const timer = setTimeout(() => {
      lastShownUnavailableKeyRef.current = key;
      const mainRoutesState = navigation.getState?.();
      const hasPreviousRampScreen = Boolean(
        mainRoutesState && mainRoutesState.index > 0,
      );
      navigateWithDetails(
        navigation,
        createTokenNotAvailableModalNavigationDetails({
          assetId: effectiveAssetId ?? '',
          buyFlowOrigin: params?.buyFlowOrigin,
          hasPreviousRampScreen,
        }),
      );
    }, 600);

    return () => clearTimeout(timer);
  }, [
    isOnBuildQuoteScreen,
    params?.buyFlowOrigin,
    isTokenUnavailable,
    effectiveAssetId,
    navigation,
    focusTrigger,
    providers,
    selectedProviderId,
    selectedProviderListsToken,
    selectProviderForAsset,
    getExcludedProviderIds,
  ]);

  const currency = userRegion?.country?.currency || 'USD';
  const { decimalSeparator } = useCurrency(currency);
  const { currencyPrefix, currencySuffix } = useMemo(() => {
    const formatted = formatCurrency(1, currency, {
      currencyDisplay: 'narrowSymbol',
    });
    // Keep locale spacing around suffix currencies while separating the digits
    // so the input cursor remains immediately beside the editable amount.
    const isDigit = (character: string) => character >= '0' && character <= '9';
    const firstDigitIndex = [...formatted].findIndex(isDigit);
    let lastDigitIndex = formatted.length - 1;

    while (lastDigitIndex >= 0 && !isDigit(formatted[lastDigitIndex])) {
      lastDigitIndex -= 1;
    }

    return {
      currencyPrefix:
        firstDigitIndex >= 0 ? formatted.slice(0, firstDigitIndex) : '',
      currencySuffix:
        lastDigitIndex >= 0 ? formatted.slice(lastDigitIndex + 1) : '',
    };
  }, [currency, formatCurrency]);
  const quickAmounts = userRegion?.country?.quickAmounts ?? [50, 100, 200, 400];
  const formattedAmount = formatAmountWithLocaleSeparators(
    amount,
    decimalSeparator,
  );

  const amountDisplayString = useMemo(
    () => `${currencyPrefix}${formattedAmount}${currencySuffix}`,
    [currencyPrefix, currencySuffix, formattedAmount],
  );
  const amountFontSize = getFontSizeForInputLength(amountDisplayString.length);
  const amountLineHeight = amountFontSize + 10;
  const { styles } = useStyles(styleSheet, { amountFontSize });

  /*
   * Tracks RAMPS_SCREEN_VIEWED
   * @returns {void}
   */
  const hasTrackedScreenViewRef = useRef(false);
  useEffect(() => {
    if (hasTrackedScreenViewRef.current) return;
    hasTrackedScreenViewRef.current = true;
    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_SCREEN_VIEWED)
        .addProperties({
          location: 'Amount Input',
          ramp_type: 'UNIFIED_BUY_2',
        })
        .build(),
    );
  }, [trackEvent, createEventBuilder]);

  /*
   * Sets the default amount for the user's region.
   */
  useEffect(() => {
    if (!userHasEnteredAmount && userRegion?.country?.defaultAmount != null) {
      const regionDefault = userRegion.country.defaultAmount;
      setAmount(String(regionDefault));
      setAmountAsNumber(regionDefault);
      setUserHasEnteredAmount(true);
    }
  }, [userRegion?.country?.defaultAmount, userHasEnteredAmount]);

  const getTokenNetworkInfo = useTokenNetworkInfo();

  const walletAddress = useRampAccountAddress(
    selectedToken?.chainId as CaipChainId,
  );

  const debouncedPollingAmount = useDebouncedValue(amountAsNumber, 500);
  const hasAmount = amountAsNumber > 0;

  const { amountLimitError } = useProviderLimits({
    provider: selectedProvider,
    fiatCurrency: userRegion?.country?.currency,
    paymentMethodId: selectedPaymentMethod?.id,
    amount: amountAsNumber,
    currency,
  });
  const debouncedAmountLimitError = useDebouncedValue(amountLimitError);
  const displayedAmountLimitError =
    amountLimitError === debouncedAmountLimitError ? amountLimitError : null;
  const hasSettledQuoteAmount = amountAsNumber === debouncedPollingAmount;
  const quoteFetchEnabled = !!(
    walletAddress &&
    selectedPaymentMethod &&
    selectedProvider &&
    selectedToken?.assetId &&
    tokenStateIsSettled &&
    debouncedPollingAmount > 0 &&
    !amountLimitError &&
    !isTokenUnavailable
  );

  /*
   * Creates the quote fetch parameters for the useRampsQuotes hook,
   * Fetches only 1 quote for the selected provider and payment method.
   */
  const quoteFetchParams = useMemo(
    () =>
      selectedToken?.assetId &&
      walletAddress &&
      selectedPaymentMethod &&
      selectedProvider
        ? {
            assetId: normalizeRampsAssetId(selectedToken.assetId),
            amount: debouncedPollingAmount,
            walletAddress,
            redirectUrl: getRampCallbackBaseUrl(),
            paymentMethods: [selectedPaymentMethod.id],
            providers: [selectedProvider.id],
          }
        : null,
    [
      selectedToken?.assetId,
      debouncedPollingAmount,
      walletAddress,
      selectedPaymentMethod,
      selectedProvider,
    ],
  );

  const {
    data: quotesResponse,
    loading: selectedQuoteLoading,
    error: quoteFetchError,
  } = useRampsQuotes(quoteFetchEnabled ? quoteFetchParams : null);
  const hasQuoteFetchError = quoteFetchError !== null;

  /*
   * Tracks RAMPS_QUOTE_ERROR
   */
  const lastTrackedQuoteErrorRef = useRef<unknown>(null);
  useEffect(() => {
    if (
      hasQuoteFetchError &&
      quoteFetchError !== lastTrackedQuoteErrorRef.current
    ) {
      lastTrackedQuoteErrorRef.current = quoteFetchError;
      trackEvent(
        createEventBuilder(MetaMetricsEvents.RAMPS_QUOTE_ERROR)
          .addProperties({
            error_message: parseUserFacingError(
              quoteFetchError,
              strings('deposit.buildQuote.quoteFetchError'),
            ),
            amount: amountAsNumber,
            currency_source: currency,
            currency_destination: selectedToken?.assetId,
            payment_method_id: selectedPaymentMethod?.id,
            chain_id: selectedToken?.chainId,
            ramp_type: 'UNIFIED_BUY_2',
          })
          .build(),
      );
    }
    if (!hasQuoteFetchError) {
      lastTrackedQuoteErrorRef.current = null;
    }
  }, [
    hasQuoteFetchError,
    quoteFetchError,
    amountAsNumber,
    currency,
    selectedToken?.assetId,
    selectedToken?.chainId,
    selectedPaymentMethod?.id,
    trackEvent,
    createEventBuilder,
  ]);

  const selectedQuote = useMemo(() => {
    if (
      !quotesResponse?.success ||
      !selectedProvider ||
      !selectedPaymentMethod
    ) {
      return null;
    }
    const targetProvider = selectedProvider.id;
    return (
      quotesResponse.success.find(
        (quote) => quote.provider === targetProvider,
      ) ?? null
    );
  }, [quotesResponse, selectedProvider, selectedPaymentMethod]);

  const networkInfo = useMemo(() => {
    if (!selectedToken) return null;
    return getTokenNetworkInfo(selectedToken.chainId as CaipChainId);
  }, [selectedToken, getTokenNetworkInfo]);

  const handleSettingsPress = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_SETTINGS_CLICKED)
        .addProperties({
          location: 'Amount Input',
          ramp_type: 'UNIFIED_BUY_2',
        })
        .build(),
    );
    navigateWithDetails(navigation, createSettingsModalNavDetails());
  }, [trackEvent, createEventBuilder, navigation]);

  const handleBackPress = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_BACK_BUTTON_CLICKED)
        .addProperties({
          location: 'Amount Input',
          ramp_type: 'UNIFIED_BUY_2',
        })
        .build(),
    );
    navigation.goBack();
  }, [trackEvent, createEventBuilder, navigation]);

  const updateAmount = useCallback(
    (valueOrNumber: string | number, valueAsNumber?: number) => {
      const { amount: nextAmount, amountAsNumber: nextAmountAsNumber } =
        computeAmountUpdate(valueOrNumber, valueAsNumber);
      setAmount(nextAmount);
      setAmountAsNumber(nextAmountAsNumber);
      setKeyboardIsDirty(true);
      setUserHasEnteredAmount(true);
      setRampsError(null);
    },
    [],
  );

  const handleKeypadChange = useCallback(
    ({ value, valueAsNumber, pressedKey }: KeypadChangeData) => {
      if (pressedKey === Keys.Back && !keyboardIsDirty) {
        updateAmount(0);
        return;
      }
      updateAmount(value, valueAsNumber ?? 0);
    },
    [keyboardIsDirty, updateAmount],
  );

  const handleQuickAmountPress = useCallback(
    (quickAmount: number) => {
      updateAmount(quickAmount);
      trackEvent(
        createEventBuilder(MetaMetricsEvents.RAMPS_QUICK_AMOUNT_CLICKED)
          .addProperties({
            amount: quickAmount,
            currency_source: currency,
            location: 'Amount Input',
            ramp_type: 'UNIFIED_BUY_2',
          })
          .build(),
      );
    },
    [currency, trackEvent, createEventBuilder, updateAmount],
  );

  const handlePaymentPillPress = useCallback(() => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.RAMPS_PAYMENT_METHOD_SELECTOR_CLICKED,
      )
        .addProperties({
          current_payment_method: selectedPaymentMethod?.id,
          location: 'Amount Input',
          ramp_type: 'UNIFIED_BUY_2',
        })
        .build(),
    );
    navigateWithDetails(
      navigation,
      createPaymentSelectionModalNavigationDetails({
        amount: debouncedPollingAmount,
      }),
    );
  }, [
    debouncedPollingAmount,
    navigation,
    selectedPaymentMethod?.id,
    trackEvent,
    createEventBuilder,
  ]);

  const handleContinuePress = useCallback(async () => {
    if (!selectedQuote || !selectedProvider) return;
    setRampsError(null);

    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_CONTINUE_BUTTON_CLICKED)
        .addProperties({
          ramp_type: 'UNIFIED_BUY_2',
          amount_source: amountAsNumber,
          payment_method_id: selectedPaymentMethod?.id ?? '',
          provider_onramp: selectedProvider?.name,
          region: userRegion?.regionCode ?? '',
          chain_id: selectedToken?.chainId ?? '',
          currency_destination: selectedToken?.assetId ?? '',
          currency_destination_symbol: selectedToken?.symbol,
          currency_source: currency,
        })
        .build(),
    );

    setIsContinueLoading(true);
    try {
      await continueWithQuote(selectedQuote, {
        amount: amountAsNumber,
        assetId: selectedToken?.assetId ?? '',
      });
    } catch (err) {
      setRampsError((err as Error).message);
    } finally {
      setIsContinueLoading(false);
    }
  }, [
    selectedQuote,
    selectedProvider,
    selectedToken?.assetId,
    selectedToken?.chainId,
    selectedToken?.symbol,
    amountAsNumber,
    currency,
    selectedPaymentMethod?.id,
    userRegion?.regionCode,
    trackEvent,
    createEventBuilder,
    continueWithQuote,
  ]);

  const canContinue =
    hasAmount &&
    !amountLimitError &&
    !selectedQuoteLoading &&
    selectedQuote !== null;

  // A provider's embedded checkout can replace the Continue button on
  // eligible quotes; while it is anything but inactive, Continue stays out
  // of reach so the user is not sent to the browser checkout instead.
  const embeddedCheckout = useEmbeddedCheckout(
    hasSettledQuoteAmount ? selectedQuote : null,
    debouncedPollingAmount,
  );
  const isEmbeddedCheckoutVisible = embeddedCheckout.phase === 'ready';
  const isEmbeddedCheckoutActive = embeddedCheckout.phase !== 'inactive';

  const hasNoQuotes =
    hasAmount &&
    hasSettledQuoteAmount &&
    !selectedQuoteLoading &&
    !hasQuoteFetchError &&
    quotesResponse !== null &&
    selectedQuote === null;

  const providerQuoteError = useMemo(() => {
    if (!hasNoQuotes || !quotesResponse?.error?.length) return undefined;
    const firstError = quotesResponse.error[0];
    return firstError?.error;
  }, [hasNoQuotes, quotesResponse?.error]);

  const inlineQuoteError =
    displayedAmountLimitError ??
    providerQuoteError ??
    embeddedCheckout.error ??
    null;
  const hasGenericNoQuotes = hasNoQuotes && !providerQuoteError;
  const amountInputHasError = Boolean(
    rampsError || quoteFetchError || inlineQuoteError || hasGenericNoQuotes,
  );

  useRampScreenPerformance({
    screenId: RAMP_V2_SCREEN_ID.AMOUNT_INPUT,
    contentReady:
      Boolean(selectedToken) &&
      tokenStateIsSettled &&
      !paymentMethodsLoading &&
      !paymentMethodsFetching &&
      (paymentMethodsStatus === 'success' || paymentMethodsStatus === 'error'),
    contentState:
      amountInputHasError || paymentMethodsStatus === 'error'
        ? RAMP_SCREEN_CONTENT_STATE.ERROR
        : RAMP_SCREEN_CONTENT_STATE.POPULATED,
  });

  const noQuotesErrorMessage = selectedProvider
    ? strings('fiat_on_ramp.no_quotes_error', {
        provider: selectedProvider.name,
      })
    : strings('fiat_on_ramp.no_quotes_available');

  // Same line box as "Powered by …". An empty string collapses, which
  // shortens the action section and shifts the centered amount.
  const actionMessagePlaceholder = (
    <Text
      accessible={false}
      testID={BUILD_QUOTE_TEST_IDS.ACTION_MESSAGE_PLACEHOLDER}
      variant={TextVariant.BodySm}
      style={styles.poweredByText}
    >
      {'\u00a0'}
    </Text>
  );

  const actionSectionMessage = (() => {
    if (rampsError) {
      return (
        <TruncatedError
          error={rampsError}
          providerName={selectedProvider?.name}
          providerSupportUrl={
            selectedProvider?.links?.find(
              (link) => link.name === PROVIDER_LINKS.SUPPORT,
            )?.url
          }
        />
      );
    }
    if (inlineQuoteError) {
      return (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.ErrorDefault}
          style={styles.centeredText}
        >
          {inlineQuoteError}
        </Text>
      );
    }
    if (hasGenericNoQuotes) {
      return (
        <TruncatedError
          error={noQuotesErrorMessage}
          showChangeProvider
          amount={amountAsNumber}
        />
      );
    }
    // The embedded checkout takes this slot and already names the provider,
    // so the attribution would only repeat it. Until then the ordinary
    // Continue button is showing and the attribution stays.
    if (isEmbeddedCheckoutVisible) {
      return null;
    }
    if (selectedProvider && !isTokenUnavailable && tokenStateIsSettled) {
      return (
        <Text variant={TextVariant.BodySm} style={styles.poweredByText}>
          {strings('fiat_on_ramp.powered_by_provider', {
            provider: selectedProvider.name,
          })}
        </Text>
      );
    }
    return actionMessagePlaceholder;
  })();

  const quickAmountsContent =
    quickAmounts.length > 0 ? (
      <>
        {actionMessagePlaceholder}
        <QuickAmounts
          amounts={quickAmounts}
          currency={currency}
          onAmountPress={handleQuickAmountPress}
        />
      </>
    ) : null;

  return (
    <ScreenLayout>
      <ScreenLayout.Body>
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          title={
            selectedToken?.symbol
              ? strings('fiat_on_ramp.buy', { ticker: selectedToken.symbol })
              : undefined
          }
          subtitle={
            networkInfo?.networkName
              ? strings('fiat_on_ramp.on_network', {
                  networkName: networkInfo.networkName,
                })
              : undefined
          }
          onBack={handleBackPress}
          backButtonProps={{ testID: BUILD_QUOTE_TEST_IDS.BACK_BUTTON }}
          endButtonIconProps={[
            {
              iconName: IconName.Setting,
              onPress: handleSettingsPress,
              testID: BUILD_QUOTE_TEST_IDS.SETTINGS_BUTTON,
            },
          ]}
          includesTopInset
        />
        <ScreenLayout.Content style={styles.content}>
          <View style={styles.centerGroup}>
            <View style={styles.amountContainer}>
              <AnimatedAmountDisplay
                accessibilityLabel={amountDisplayString}
                animated={amountAnimationEnabled}
                color={
                  amountInputHasError
                    ? TextColor.ErrorDefault
                    : TextColor.TextDefault
                }
                containerStyle={styles.amountRow}
                cursor={{
                  animated: amountAnimationEnabled,
                  style: styles.cursor,
                  testID: BUILD_QUOTE_TEST_IDS.AMOUNT_CURSOR,
                }}
                fontFamily={FontFamily.Hero}
                fontWeight={FontWeight.Regular}
                prefix={currencyPrefix}
                style={tw.style(
                  `text-[${amountFontSize}px] tracking-tight leading-[${amountLineHeight}px] font-normal text-center`,
                )}
                suffix={currencySuffix || undefined}
                testID={BuildQuoteSelectors.AMOUNT_INPUT}
                value={formattedAmount}
                variant={TextVariant.BodyMd}
              />
              <PaymentMethodPill
                label={
                  selectedPaymentMethod?.name ||
                  strings('fiat_on_ramp.select_payment_method')
                }
                paymentMethod={selectedPaymentMethod}
                isLoading={paymentMethodsLoading}
                onPress={
                  isTokenUnavailable ? undefined : handlePaymentPillPress
                }
                testID={BUILD_QUOTE_TEST_IDS.PAYMENT_PILL}
              />
            </View>
          </View>

          {hasQuoteFetchError ? (
            <BannerAlert
              severity={BannerAlertSeverity.Error}
              description={parseUserFacingError(
                quoteFetchError,
                strings('deposit.buildQuote.quoteFetchError'),
              )}
            />
          ) : null}

          <View style={styles.actionSection}>
            {hasAmount ? (
              <>
                {actionSectionMessage}
                {embeddedCheckout.renderOverlay?.({
                  interactive: canContinue,
                })}
                {selectedQuote?.quote &&
                'termsIds' in selectedQuote.quote &&
                Array.isArray(selectedQuote.quote.termsIds) ? (
                  <MicaDisclaimer termsIds={selectedQuote.quote.termsIds} />
                ) : null}
                {isEmbeddedCheckoutVisible ? null : (
                  <Button
                    variant={ButtonVariant.Primary}
                    size={ButtonSize.Lg}
                    onPress={handleContinuePress}
                    isFullWidth
                    isDisabled={!canContinue || isEmbeddedCheckoutActive}
                    isLoading={
                      selectedQuoteLoading ||
                      isContinueLoading ||
                      isTokenUnavailable ||
                      !tokenStateIsSettled ||
                      isEmbeddedCheckoutActive
                    }
                    loadingText={
                      embeddedCheckout.phase === 'settling'
                        ? strings(
                            'fiat_on_ramp_aggregator.order_status_processing',
                          )
                        : undefined
                    }
                    testID={BuildQuoteSelectors.CONTINUE_BUTTON}
                  >
                    {strings('fiat_on_ramp.continue')}
                  </Button>
                )}
              </>
            ) : (
              quickAmountsContent
            )}
          </View>
          <Keypad
            currency={currency}
            value={amount}
            onChange={handleKeypadChange}
          />
        </ScreenLayout.Content>
      </ScreenLayout.Body>
    </ScreenLayout>
  );
}

export default BuildQuote;
