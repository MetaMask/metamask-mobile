import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { strings } from '../../../../../locales/i18n';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import {
  PERFORMANCE_CONFIG,
  PERPS_CONSTANTS,
  VALIDATION_THRESHOLDS,
  PERPS_ERROR_CODES,
  getMaxOrderValue,
  isLimitExecutionOrderType,
  isTriggerOrderType,
  type OrderParams,
  type OrderFormState,
  type PerpsProviderType,
  type PerpsProvider,
} from '@metamask/perps-controller';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { formatPerpsFiat } from '../utils/formatUtils';
import { handlePerpsError } from '../utils/translatePerpsError';
import {
  getOrderFormFieldIssues,
  isAdvisoryOrderFormFieldIssue,
  canonicalizeOrderPrice,
  type OrderFormFieldIssue,
} from '../utils/triggerOrderValidation';
import { usePerpsTrading } from './usePerpsTrading';
import { useStableArray } from './useStableArray';

interface UsePerpsOrderValidationParams {
  orderForm: OrderFormState;
  positionSize: string;
  assetPrice: number;
  /**
   * Max USD that can collateralize a new position (mirrors
   * AccountState.spendableBalance); undefined while the account is unresolved,
   * which skips the balance check instead of reporting insufficient balance.
   */
  spendableBalance: number | undefined;
  marginRequired: string;
  existingPositionLeverage?: number;
  skipValidation?: boolean;
  originalUsdAmount?: string; // Original USD input for validation (prevents precision loss from recalculation)
  /**
   * The venue's minimum order value in USD (`useMinimumOrderAmount`); omitted
   * while unknown, which skips the local minimum check.
   */
  minimumOrderAmount?: number;
  /** When true, passes reduceOnly through to protocol validation. */
  reduceOnly?: boolean;
  /**
   * When true with reduceOnly, skips the UI minimum-amount check and tells the
   * controller to apply its full-close minimum exemption.
   */
  isFullClose?: boolean;
  /** Trigger price for stop/take placements; omitted for market and limit. */
  triggerPrice?: string;
  /** Live mid price used for trigger placement-side validation. */
  midPrice?: number;
  /** Oracle price the deviation band is measured from; the mid while unknown. */
  referencePrice?: number;
  /** The venue's deviation limit; no band check while unknown. */
  maxOraclePriceDeviation?: number;
  /** Asset size decimals used to canonicalize venue prices. */
  szDecimals?: number;
  /** TWAP running time in whole minutes. */
  twapDuration?: number;
  /** Whether the venue should randomize TWAP suborder sizes. */
  twapRandomize?: boolean;
  /** Provider route required for strategy validation. */
  providerId?: PerpsProviderType;
  /** Protocol error codes whose UI is owned by the calling form. */
  suppressedProtocolErrorCodes?: readonly string[];
  maxLeverage?: number;
}

interface ValidationState {
  protocolErrors: string[];
  protocolInsufficientBalanceErrors: string[];
  warnings: string[];
  protocolValid: boolean;
  isValidating: boolean;
}

export interface ValidationAttempt {
  errors: string[];
  warnings: string[];
  fieldIssues: OrderFormFieldIssue[];
  isValid: boolean;
}

export interface ValidationResult extends ValidationAttempt {
  isValidating: boolean;
  validateNow: () => Promise<ValidationAttempt>;
  /**
   * The subset of `errors` caused by insufficient balance or margin. Callers
   * that render their own insufficient-funds treatment use this to drop the
   * duplicates without hiding the unrelated errors alongside them.
   */
  insufficientBalanceErrors: string[];
}

// Stable empty array references to prevent unnecessary re-renders
const EMPTY_ERRORS: string[] = [];
const EMPTY_WARNINGS: string[] = [];
const FIELD_OWNED_PROTOCOL_ERRORS = new Set<string>([
  PERPS_ERROR_CODES.ORDER_PRICE_REQUIRED,
  PERPS_ERROR_CODES.ORDER_LIMIT_PRICE_REQUIRED,
  PERPS_ERROR_CODES.ORDER_PRICE_POSITIVE,
  PERPS_ERROR_CODES.ORDER_TRIGGER_PRICE_REQUIRED,
  PERPS_ERROR_CODES.ORDER_TRIGGER_PRICE_POSITIVE,
]);
const INSUFFICIENT_BALANCE_PROTOCOL_ERRORS = new Set<string>([
  PERPS_ERROR_CODES.INSUFFICIENT_BALANCE,
  PERPS_ERROR_CODES.INSUFFICIENT_MARGIN,
]);

type OrderFormValidationData = Pick<
  OrderFormState,
  'asset' | 'direction' | 'leverage' | 'limitPrice' | 'type'
>;

interface BuildOrderParamsInput {
  orderForm: OrderFormValidationData;
  positionSize: string;
  assetPrice: number;
  existingPositionLeverage?: number;
  originalUsdAmount?: string;
  reduceOnly?: boolean;
  isFullClose?: boolean;
  triggerPrice?: string;
  szDecimals?: number;
  twapDuration?: number;
  twapRandomize?: boolean;
  providerId?: PerpsProviderType;
}

interface ImmediateValidationInput {
  marginRequired: string;
  spendableBalance: number | undefined;
  originalUsdAmount?: string;
  minimumOrderSize?: number;
  reduceOnly?: boolean;
  isFullClose?: boolean;
}

type ProtocolValidationResult = Awaited<
  ReturnType<PerpsProvider['validateOrder']>
>;

interface ProtocolValidationErrorsInput {
  protocolValidation: ProtocolValidationResult;
  localErrors: string[];
  requestFieldIssues: OrderFormFieldIssue[];
  orderForm: OrderFormValidationData;
  existingPositionLeverage?: number;
  minimumOrderSize?: number;
  suppressedProtocolErrors: ReadonlySet<string>;
  maxLeverage?: number;
}

interface BuildValidationOutcomeInput {
  requestFieldIssues: OrderFormFieldIssue[];
  requestLocalErrors: string[];
  protocolErrors: string[];
  protocolInsufficientBalanceErrors?: string[];
  warnings: string[];
  protocolValid: boolean;
}

/** Errors split by whether they describe an insufficient balance or margin. */
interface ErrorsWithInsufficientBalance {
  errors: string[];
  insufficientBalanceErrors: string[];
}

interface ValidationOutcome {
  attempt: ValidationAttempt;
  state: ValidationState;
}

const isValidationReady = ({
  assetPrice,
  positionSize,
}: {
  assetPrice: number;
  positionSize: string;
}): boolean => {
  if (!(assetPrice > 0)) {
    return false;
  }

  const numericPositionSize = Number.parseFloat(positionSize);
  return Number.isFinite(numericPositionSize) && numericPositionSize > 0;
};

const getImmediateValidationErrors = ({
  marginRequired,
  spendableBalance,
  originalUsdAmount,
  minimumOrderSize,
  reduceOnly,
  isFullClose,
}: ImmediateValidationInput): ErrorsWithInsufficientBalance => {
  const errors: string[] = [];
  const insufficientBalanceErrors: string[] = [];
  const requiredMargin = Number.parseFloat(marginRequired);

  if (spendableBalance !== undefined && requiredMargin > spendableBalance) {
    const insufficientBalanceError = strings(
      'perps.order.validation.insufficient_balance',
      {
        required: marginRequired,
        available: spendableBalance.toString(),
      },
    );
    errors.push(insufficientBalanceError);
    insufficientBalanceErrors.push(insufficientBalanceError);
  }

  const usdAmount = Number.parseFloat(originalUsdAmount || '0');
  const skipMinimumAmount = Boolean(reduceOnly && isFullClose);
  if (
    !skipMinimumAmount &&
    minimumOrderSize !== undefined &&
    usdAmount > 0 &&
    usdAmount < minimumOrderSize
  ) {
    errors.push(
      strings('perps.order.validation.minimum_amount', {
        amount: formatPerpsFiat(minimumOrderSize, { symbol: false }),
      }),
    );
  }

  return { errors, insufficientBalanceErrors };
};

const buildOrderParams = ({
  orderForm,
  positionSize,
  assetPrice,
  existingPositionLeverage,
  originalUsdAmount,
  reduceOnly,
  isFullClose,
  triggerPrice,
  szDecimals,
  twapDuration,
  twapRandomize,
  providerId,
}: BuildOrderParamsInput): OrderParams => ({
  symbol: orderForm.asset,
  isBuy: orderForm.direction === 'long',
  size: positionSize,
  orderType: orderForm.type,
  leverage: orderForm.leverage,
  currentPrice: assetPrice,
  existingPositionLeverage,
  ...(originalUsdAmount !== undefined ? { usdAmount: originalUsdAmount } : {}),
  ...(isLimitExecutionOrderType(orderForm.type) && orderForm.limitPrice
    ? {
        price: canonicalizeOrderPrice(orderForm.limitPrice, szDecimals),
      }
    : {}),
  ...(isTriggerOrderType(orderForm.type) && triggerPrice?.trim()
    ? {
        triggerPrice: canonicalizeOrderPrice(triggerPrice, szDecimals),
      }
    : {}),
  ...(reduceOnly !== undefined ? { reduceOnly } : {}),
  ...(isFullClose !== undefined ? { isFullClose } : {}),
  ...(twapDuration !== undefined ? { twapDuration } : {}),
  ...(twapRandomize !== undefined ? { twapRandomize } : {}),
  ...(providerId !== undefined ? { providerId } : {}),
});

const getProtocolErrorContext = ({
  error,
  orderForm,
  existingPositionLeverage,
  minimumOrderSize,
  maxLeverage,
}: {
  error?: string;
  orderForm: OrderFormValidationData;
  existingPositionLeverage?: number;
  minimumOrderSize?: number;
  maxLeverage?: number;
}): Record<string, unknown> => {
  switch (error) {
    case PERPS_ERROR_CODES.ORDER_LEVERAGE_INVALID:
      return {
        min: 1,
        max: maxLeverage ?? PERPS_CONSTANTS.DefaultMaxLeverage,
      };
    case PERPS_ERROR_CODES.ORDER_LEVERAGE_BELOW_POSITION:
      return {
        required: existingPositionLeverage,
        provided: orderForm.leverage,
      };
    case PERPS_ERROR_CODES.ORDER_MAX_VALUE_EXCEEDED: {
      const maxValue = getMaxOrderValue(
        PERPS_CONSTANTS.DefaultMaxLeverage,
        orderForm.type,
      );
      return {
        maxValue: formatPerpsFiat(maxValue, {
          minimumDecimals: 0,
          maximumDecimals: 0,
        }).replace('$', ''),
      };
    }
    case PERPS_ERROR_CODES.ORDER_SIZE_MIN:
      // The copy has a literal `$`: an unknown minimum reads `$---`.
      return {
        amount:
          minimumOrderSize === undefined
            ? PERPS_CONSTANTS.FallbackPriceDisplay.replace('$', '')
            : formatPerpsFiat(minimumOrderSize, { symbol: false }),
      };
    case PERPS_ERROR_CODES.ORDER_UNKNOWN_COIN:
      return { symbol: orderForm.asset };
    default:
      return {};
  }
};

const getProtocolValidationErrors = ({
  protocolValidation,
  localErrors,
  requestFieldIssues,
  orderForm,
  existingPositionLeverage,
  minimumOrderSize,
  suppressedProtocolErrors,
  maxLeverage,
}: ProtocolValidationErrorsInput): ErrorsWithInsufficientBalance => {
  const errors: string[] = [];
  const insufficientBalanceErrors: string[] = [];
  const { error } = protocolValidation;
  const isFieldOwnedError =
    error !== undefined &&
    requestFieldIssues.length > 0 &&
    FIELD_OWNED_PROTOCOL_ERRORS.has(error);

  if (
    !protocolValidation.isValid &&
    error &&
    !isFieldOwnedError &&
    !suppressedProtocolErrors.has(error)
  ) {
    const translatedError = handlePerpsError({
      error,
      context: getProtocolErrorContext({
        error,
        orderForm,
        existingPositionLeverage,
        minimumOrderSize,
        maxLeverage,
      }),
      fallbackMessage: strings('perps.order.validation.failed'),
    });
    const isDuplicate = localErrors.some((existingError) =>
      existingError.includes(translatedError),
    );
    if (!isDuplicate) {
      errors.push(translatedError);
      if (INSUFFICIENT_BALANCE_PROTOCOL_ERRORS.has(error)) {
        insufficientBalanceErrors.push(translatedError);
      }
    }
  }

  if (!protocolValidation.isValid && !protocolValidation.error) {
    errors.push(strings('perps.order.validation.failed'));
  }

  return { errors, insufficientBalanceErrors };
};

/**
 * Mobile's Lighter signer only supports two-order groups, but a Lighter limit
 * order with both TP and SL set signs as a group of three (entry + TP + SL).
 */
const getLighterLimitTpSlErrors = ({
  providerId,
  orderType,
  hasTakeProfitAndStopLoss,
}: {
  providerId?: PerpsProviderType;
  orderType: OrderFormState['type'];
  hasTakeProfitAndStopLoss: boolean;
}): string[] =>
  providerId === PROVIDER_CONFIG.LighterProvider &&
  orderType === 'limit' &&
  hasTakeProfitAndStopLoss
    ? [strings('perps.order.validation.lighter_limit_tpsl_unsupported')]
    : EMPTY_ERRORS;

const getValidationWarnings = (leverage: number): string[] => {
  if (leverage <= VALIDATION_THRESHOLDS.HighLeverageWarning) {
    return EMPTY_WARNINGS;
  }

  return [strings('perps.order.validation.high_leverage_warning')];
};

const buildValidationOutcome = ({
  requestFieldIssues,
  requestLocalErrors,
  protocolErrors,
  protocolInsufficientBalanceErrors = EMPTY_ERRORS,
  warnings,
  protocolValid,
}: BuildValidationOutcomeInput): ValidationOutcome => {
  const resolvedProtocolErrors =
    protocolErrors.length > 0 ? protocolErrors : EMPTY_ERRORS;
  const resolvedErrors =
    requestLocalErrors.length > 0 || resolvedProtocolErrors.length > 0
      ? [...requestLocalErrors, ...resolvedProtocolErrors]
      : EMPTY_ERRORS;
  const resolvedWarnings = warnings.length > 0 ? warnings : EMPTY_WARNINGS;
  const attempt: ValidationAttempt = {
    errors: resolvedErrors,
    warnings: resolvedWarnings,
    fieldIssues: requestFieldIssues,
    isValid:
      protocolValid &&
      requestLocalErrors.length === 0 &&
      !requestFieldIssues.some(
        (issue) => !isAdvisoryOrderFormFieldIssue(issue),
      ),
  };

  return {
    attempt,
    state: {
      protocolErrors: resolvedProtocolErrors,
      protocolInsufficientBalanceErrors:
        protocolInsufficientBalanceErrors.length > 0
          ? protocolInsufficientBalanceErrors
          : EMPTY_ERRORS,
      warnings: resolvedWarnings,
      protocolValid,
      isValidating: false,
    },
  };
};

/**
 * Hook to handle order validation combining protocol-specific and UI-specific rules
 * Uses the existing validateOrder method from the provider
 *
 * Note: Deterministic local errors are derived from the current inputs.
 * Protocol errors are preserved until a newer protocol request completes.
 */
export function usePerpsOrderValidation(
  params: UsePerpsOrderValidationParams,
): ValidationResult {
  const {
    orderForm,
    positionSize,
    assetPrice,
    spendableBalance,
    marginRequired,
    existingPositionLeverage,
    skipValidation,
    originalUsdAmount,
    minimumOrderAmount,
    reduceOnly,
    isFullClose,
    triggerPrice,
    midPrice = assetPrice,
    referencePrice = midPrice,
    maxOraclePriceDeviation,
    szDecimals,
    twapDuration,
    twapRandomize,
    providerId,
    suppressedProtocolErrorCodes = EMPTY_ERRORS,
    maxLeverage,
  } = params;

  const { validateOrder } = usePerpsTrading();
  const orderFormValidationData = useMemo<OrderFormValidationData>(
    () => ({
      asset: orderForm.asset,
      direction: orderForm.direction,
      leverage: orderForm.leverage,
      limitPrice: orderForm.limitPrice,
      type: orderForm.type,
    }),
    [
      orderForm.asset,
      orderForm.direction,
      orderForm.leverage,
      orderForm.limitPrice,
      orderForm.type,
    ],
  );

  const [validation, setValidation] = useState<ValidationState>({
    protocolErrors: EMPTY_ERRORS,
    protocolInsufficientBalanceErrors: EMPTY_ERRORS,
    warnings: EMPTY_WARNINGS,
    protocolValid: false,
    isValidating: false, // Start with false to prevent initial flickering
  });

  const stableSuppressedProtocolErrorCodes = useStableArray([
    ...suppressedProtocolErrorCodes,
  ]);
  const suppressedProtocolErrors = useMemo(
    () => new Set(stableSuppressedProtocolErrorCodes),
    [stableSuppressedProtocolErrorCodes],
  );
  const fieldIssues = useMemo(
    () =>
      getOrderFormFieldIssues({
        orderType: orderForm.type,
        direction: orderForm.direction,
        triggerPrice,
        limitPrice: orderForm.limitPrice,
        midPrice,
        referencePrice,
        maxDeviation: maxOraclePriceDeviation,
        szDecimals,
      }),
    [
      maxOraclePriceDeviation,
      midPrice,
      referencePrice,
      orderForm.direction,
      orderForm.limitPrice,
      orderForm.type,
      szDecimals,
      triggerPrice,
    ],
  );

  // Unknown minimum: skip the local check; protocol validation still runs.
  const minimumOrderSize = minimumOrderAmount;
  const immediateValidation = useMemo(
    () =>
      getImmediateValidationErrors({
        marginRequired,
        spendableBalance,
        originalUsdAmount,
        minimumOrderSize,
        reduceOnly,
        isFullClose,
      }),
    [
      isFullClose,
      marginRequired,
      minimumOrderSize,
      originalUsdAmount,
      reduceOnly,
      spendableBalance,
    ],
  );
  const hasLighterLimitTakeProfitAndStopLoss = Boolean(
    orderForm.takeProfitPrice && orderForm.stopLossPrice,
  );
  const lighterLimitTpSlErrors = useMemo(
    () =>
      getLighterLimitTpSlErrors({
        providerId,
        orderType: orderForm.type,
        hasTakeProfitAndStopLoss: hasLighterLimitTakeProfitAndStopLoss,
      }),
    [providerId, orderForm.type, hasLighterLimitTakeProfitAndStopLoss],
  );
  const localErrors = useMemo(
    () => [...immediateValidation.errors, ...lighterLimitTpSlErrors],
    [immediateValidation.errors, lighterLimitTpSlErrors],
  );
  const localInsufficientBalanceErrors =
    immediateValidation.insufficientBalanceErrors;

  // An unresolved account has no known balance: no insufficient-balance copy,
  // but the order stays blocked until the balance is known.
  const isBalanceKnown = spendableBalance !== undefined;
  const isLocallyValid =
    isBalanceKnown &&
    localErrors.length === 0 &&
    !fieldIssues.some((issue) => !isAdvisoryOrderFormFieldIssue(issue));

  const combinedErrors = useMemo(
    () =>
      localErrors.length > 0 || validation.protocolErrors.length > 0
        ? [...localErrors, ...validation.protocolErrors]
        : EMPTY_ERRORS,
    [localErrors, validation.protocolErrors],
  );

  const combinedInsufficientBalanceErrors = useMemo(
    () =>
      localInsufficientBalanceErrors.length > 0 ||
      validation.protocolInsufficientBalanceErrors.length > 0
        ? [
            ...localInsufficientBalanceErrors,
            ...validation.protocolInsufficientBalanceErrors,
          ]
        : EMPTY_ERRORS,
    [
      localInsufficientBalanceErrors,
      validation.protocolInsufficientBalanceErrors,
    ],
  );

  // Use stable array references to prevent unnecessary re-renders
  const stableErrors = useStableArray(combinedErrors);
  const stableWarnings = useStableArray(validation.warnings);
  const stableInsufficientBalanceErrors = useStableArray(
    combinedInsufficientBalanceErrors,
  );

  // Use ref to track debounce timer
  const validationTimerRef = useRef<NodeJS.Timeout | null>(null);
  const validationRequestIdRef = useRef(0);
  // Track whether we've completed the first validation so we can skip the debounce for it
  const hasValidatedOnceRef = useRef(false);
  const wasLocallyValidRef = useRef(isLocallyValid);
  const inFlightValidationRef = useRef<{
    requestId: number;
    inputsKey: string;
  } | null>(null);

  const orderParams = useMemo(
    () =>
      buildOrderParams({
        orderForm: orderFormValidationData,
        positionSize,
        assetPrice,
        existingPositionLeverage,
        originalUsdAmount,
        reduceOnly,
        isFullClose,
        triggerPrice,
        szDecimals,
        twapDuration,
        twapRandomize,
        providerId,
      }),
    [
      orderFormValidationData,
      positionSize,
      assetPrice,
      existingPositionLeverage,
      originalUsdAmount,
      reduceOnly,
      isFullClose,
      triggerPrice,
      szDecimals,
      twapDuration,
      twapRandomize,
      providerId,
    ],
  );
  // The request without its live price. A price tick must not supersede an
  // in-flight validation of the same request: when a provider validates
  // slower than prices tick, every result would be discarded as stale.
  // Providers re-derive the size from a USD amount, so a size that moved only
  // because the price ticked is not a real input change either.
  const inputsKey = JSON.stringify({
    ...orderParams,
    currentPrice: undefined,
    size: orderParams.usdAmount === undefined ? orderParams.size : undefined,
  });

  const clearValidationTimer = useCallback(() => {
    if (validationTimerRef.current) {
      clearTimeout(validationTimerRef.current);
      validationTimerRef.current = null;
    }
  }, []);

  const performValidation = useCallback(
    async (
      requestId: number,
      requestFieldIssues: OrderFormFieldIssue[],
      requestLocalErrors: string[],
    ): Promise<ValidationAttempt> => {
      const finalizeValidation = (
        input: BuildValidationOutcomeInput,
      ): ValidationAttempt => {
        const outcome = buildValidationOutcome(input);
        if (inFlightValidationRef.current?.requestId === requestId) {
          inFlightValidationRef.current = null;
        }
        if (requestId === validationRequestIdRef.current) {
          setValidation(outcome.state);
        }
        return outcome.attempt;
      };

      // Set validation state to indicate we're validating
      // but preserve existing errors to prevent flashing
      setValidation((prev) => ({
        ...prev,
        isValidating: true,
      }));

      const validationReady = isValidationReady({
        assetPrice,
        positionSize,
      });
      if (!validationReady) {
        return finalizeValidation({
          requestFieldIssues,
          requestLocalErrors,
          protocolErrors: EMPTY_ERRORS,
          warnings: EMPTY_WARNINGS,
          protocolValid: false,
        });
      }

      try {
        // Get protocol-specific validation
        DevLogger.log(
          'usePerpsOrderValidation: Validating order params',
          orderParams,
        );
        const protocolValidation = await validateOrder(orderParams);
        DevLogger.log(
          'usePerpsOrderValidation: Validation result',
          protocolValidation,
        );

        const protocolResult = getProtocolValidationErrors({
          protocolValidation,
          localErrors: requestLocalErrors,
          requestFieldIssues,
          orderForm: orderFormValidationData,
          existingPositionLeverage,
          minimumOrderSize,
          suppressedProtocolErrors,
          maxLeverage,
        });

        return finalizeValidation({
          requestFieldIssues,
          requestLocalErrors,
          protocolErrors: protocolResult.errors,
          protocolInsufficientBalanceErrors:
            protocolResult.insufficientBalanceErrors,
          warnings: getValidationWarnings(orderFormValidationData.leverage),
          protocolValid: protocolValidation.isValid,
        });
      } catch (error) {
        DevLogger.log(
          'usePerpsOrderValidation: Error during validation',
          error,
        );
        return finalizeValidation({
          requestFieldIssues,
          requestLocalErrors,
          protocolErrors: [strings('perps.order.validation.error')],
          warnings: EMPTY_WARNINGS,
          protocolValid: false,
        });
      }
    },
    [
      assetPrice,
      existingPositionLeverage,
      minimumOrderSize,
      orderFormValidationData,
      orderParams,
      positionSize,
      maxLeverage,
      suppressedProtocolErrors,
      validateOrder,
    ],
  );

  useEffect(() => {
    const inFlight = inFlightValidationRef.current;
    if (
      !skipValidation &&
      inFlight?.requestId === validationRequestIdRef.current &&
      inFlight.inputsKey === inputsKey
    ) {
      // Only the live price moved: let the in-flight request land.
      return;
    }
    const requestId = ++validationRequestIdRef.current;
    const becameLocallyValid = !wasLocallyValidRef.current && isLocallyValid;

    clearValidationTimer();

    // Synchronous field validation is derived during render. Lite also uses
    // this pending state to block submission throughout the debounce window;
    // Pro intentionally maps its CTA spinner only to active placement.
    setValidation((prev) => ({
      ...prev,
      // Values typed while validation is suspended have never been checked.
      // Invalidate the previous result synchronously so the CTA cannot submit
      // one render with stale validity when the keypad closes.
      protocolValid: skipValidation ? false : prev.protocolValid,
      isValidating: !skipValidation,
    }));

    // Skip protocol validation during keypad input to prevent flickering.
    if (skipValidation) {
      return;
    }
    wasLocallyValidRef.current = isLocallyValid;

    // Run first validation immediately to enable the place-order button ASAP;
    // also skip the debounce whenever all deterministic local errors clear.
    if (!hasValidatedOnceRef.current || becameLocallyValid) {
      hasValidatedOnceRef.current = true;
      if (requestId === validationRequestIdRef.current) {
        inFlightValidationRef.current = { requestId, inputsKey };
        performValidation(requestId, fieldIssues, localErrors).catch(
          (error: unknown) => {
            DevLogger.log(
              'usePerpsOrderValidation: Unexpected validation failure',
              error,
            );
          },
        );
      }
      return;
    }

    validationTimerRef.current = setTimeout(() => {
      if (requestId === validationRequestIdRef.current) {
        inFlightValidationRef.current = { requestId, inputsKey };
        performValidation(requestId, fieldIssues, localErrors).catch(
          (error: unknown) => {
            DevLogger.log(
              'usePerpsOrderValidation: Unexpected validation failure',
              error,
            );
          },
        );
      }
      validationTimerRef.current = null;
    }, PERFORMANCE_CONFIG.ValidationDebounceMs);

    // Cleanup
    return (): void => {
      clearValidationTimer();
    };
  }, [
    assetPrice,
    clearValidationTimer,
    midPrice,
    orderForm.direction,
    orderForm.limitPrice,
    orderForm.type,
    fieldIssues,
    inputsKey,
    isLocallyValid,
    localErrors,
    performValidation,
    positionSize,
    skipValidation,
    szDecimals,
    triggerPrice,
  ]);

  const validateNow = useCallback(async (): Promise<ValidationAttempt> => {
    clearValidationTimer();
    const requestId = ++validationRequestIdRef.current;
    hasValidatedOnceRef.current = true;

    if (skipValidation) {
      return {
        errors: localErrors,
        warnings: EMPTY_WARNINGS,
        fieldIssues,
        isValid: false,
      };
    }

    const attempt = await performValidation(
      requestId,
      fieldIssues,
      localErrors,
    );
    return isBalanceKnown ? attempt : { ...attempt, isValid: false };
  }, [
    clearValidationTimer,
    isBalanceKnown,
    fieldIssues,
    localErrors,
    performValidation,
    skipValidation,
  ]);

  // Return validation with stable array references
  return {
    errors: stableErrors,
    warnings: stableWarnings,
    fieldIssues,
    isValid: validation.protocolValid && isLocallyValid,
    isValidating: validation.isValidating,
    validateNow,
    insufficientBalanceErrors: stableInsufficientBalanceErrors,
  };
}
