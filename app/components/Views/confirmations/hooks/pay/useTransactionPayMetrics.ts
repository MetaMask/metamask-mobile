import { useEffect, useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  selectConfirmationMetricsById,
  updateConfirmationMetric,
} from '../../../../../core/redux/slices/confirmationMetrics';
import { RootState } from '../../../../../reducers';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useDeepMemo } from '../useDeepMemo';
import { Hex, Json, isCaipChainId, isHexString } from '@metamask/utils';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { useTransactionPayToken } from './useTransactionPayToken';
import {
  useIsTransactionPayQuoteLoading,
  useTransactionPayQuoteError,
  useTransactionPayQuotes,
  useTransactionPayQuotesRaw,
  useTransactionPayRequiredTokens,
} from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import { useAccountTokens } from '../send/useAccountTokens';
import {
  CRYPTO_PAY_SECTION_ID,
  usePaySectionSourceMetrics,
} from './usePaySectionSourceMetrics';
import { usePaySectionRecipientMetrics } from './usePaySectionRecipientMetrics';
import { useTransactionPaySelectedFiatPaymentMethod } from './useTransactionPaySelectedFiatPaymentMethod';
import { useFiatPaymentHighlightedActions } from './useFiatPaymentHighlightedActions';
import { normalizeMetaMaskPayPaymentMethod } from '../../utils/transaction-pay-metrics';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { OnboardingCompletedAccountType } from '../../../../../util/analytics/onboardingCompletedAnalytics';
import { useParams } from '../../../../../util/navigation/navUtils';
import {
  ConfirmationParams,
  PayWithOption,
} from '../../components/confirm/confirm-component';
import {
  PERPS_DEPOSIT_AND_ORDER_TYPES,
  PERPS_DEPOSIT_TYPES,
  PERPS_WITHDRAW_TYPES,
} from '../../constants/confirmations';
import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';

const CRYPTO_ACCOUNT_TYPES = new Set<string>(
  Object.values(OnboardingCompletedAccountType),
);

/**
 * Dispatches UI-only mm_pay_* properties to confirmationMetrics.
 *
 * Core mm_pay_* properties (token, chain, use_case, fees, strategy, etc.)
 * are derived from controller state in getMetaMaskPayProperties and do not
 * depend on the confirmation screen lifecycle.
 *
 * This hook only provides properties that require live UI context:
 * token presented, quote status, available token list size, etc.
 */
export function useTransactionPayMetrics() {
  const dispatch = useDispatch();
  const transactionMeta = useTransactionMetadataRequest();
  const { payToken } = useTransactionPayToken();
  const payTokenAsset = decodePaymentTokenAssetId(payToken);
  const highestBalanceChainId = useHighestBalanceCaipChainId();
  const automaticPayToken = useRef<
    { chainId: Hex; symbol: string } | undefined
  >(undefined);
  const hasLoadedQuoteRef = useRef(false);
  const quoteErrorsRef = useRef<Json[]>([]);
  const wasQuoteLoadingRef = useRef(false);
  const quotes = useTransactionPayQuotes();
  const rawQuotes = useTransactionPayQuotesRaw();
  const isQuoteLoading = useIsTransactionPayQuoteLoading();
  const quoteError = useTransactionPayQuoteError();
  const { availableTokens: tokens, hasTokens } =
    useTransactionPayAvailableTokens();

  const presentedPaymentMethodRef = useRef<string | null>(null);
  const fiatPaymentActions = useFiatPaymentHighlightedActions();
  const selectedFiatMethod = useTransactionPaySelectedFiatPaymentMethod();

  const transactionId = transactionMeta?.id ?? '';
  const storedMetrics = useSelector((state: RootState) =>
    selectConfirmationMetricsById(state, transactionId),
  );

  const accountOverride = useTransactionAccountOverride();
  const { payWithOption } = useParams<ConfirmationParams>({});

  const hasPayToken = !!payToken;
  const source = usePaySectionSourceMetrics(hasPayToken);
  const recipientSource = CRYPTO_ACCOUNT_TYPES.has(source.selected)
    ? CRYPTO_PAY_SECTION_ID
    : source.selected;
  const storedRecipientSwitchCount =
    typeof storedMetrics?.properties
      ?.mm_pay_recipient_mm_account_switch_count === 'number'
      ? storedMetrics.properties.mm_pay_recipient_mm_account_switch_count
      : 0;
  const recipient = usePaySectionRecipientMetrics(
    recipientSource,
    hasPayToken,
    storedRecipientSwitchCount,
  );

  const isQuoteRequested =
    (storedMetrics?.properties?.mm_pay_quote_requested as boolean) ?? false;

  const quoteRequestedAtMs = useRef<number>(0);
  useEffect(() => {
    if (isQuoteRequested && quoteRequestedAtMs.current === 0) {
      quoteRequestedAtMs.current = Date.now();
    }
  }, [isQuoteRequested]);

  const hasQuotes = (quotes?.length ?? 0) > 0;

  // Includes no-op (TransactionPayStrategy.None) quotes, which the filtered
  // `quotes` list drops. A completed same-token / no-conversion route stores
  // only a no-op quote, so it must count as a successful cycle here — not a
  // quote error. Mirrors useNoPayTokenQuotesAlert, which uses raw quotes too.
  const hasRawQuotes = (rawQuotes?.length ?? 0) > 0;

  if (hasQuotes && !hasLoadedQuoteRef.current) {
    hasLoadedQuoteRef.current = true;
  }

  const availableTokens = useMemo(
    () => tokens.filter((t) => !t.disabled),
    [tokens],
  );

  const availablePaymentMethods = useMemo(() => {
    const methods = new Set<string>();

    if (availableTokens.length > 0) {
      methods.add('crypto');
    }

    for (const action of fiatPaymentActions) {
      const method = normalizeMetaMaskPayPaymentMethod(action.paymentType);

      if (method) {
        methods.add(method);
      }
    }

    return [...methods];
  }, [availableTokens, fiatPaymentActions]);

  const currentPaymentMethodSelection =
    normalizeMetaMaskPayPaymentMethod(selectedFiatMethod?.paymentType) ??
    (payToken ? 'crypto' : null);

  if (
    currentPaymentMethodSelection &&
    presentedPaymentMethodRef.current === null
  ) {
    presentedPaymentMethodRef.current = currentPaymentMethodSelection;
  }

  const primaryRequiredToken = useTransactionPayRequiredTokens().find(
    (t) => !t.skipIfBalance,
  );
  const sendingValue = Number(primaryRequiredToken?.amountHuman ?? '0');

  // Detect a failed quote-loading cycle: isLoading transitioned true -> false
  // AND ended with no quotes. One entry appended per failed cycle, oldest-first.
  // Ignore cycles where the amount is zero (nothing to quote for).
  if (
    wasQuoteLoadingRef.current &&
    !isQuoteLoading &&
    !hasRawQuotes &&
    sendingValue > 0
  ) {
    const inputType = storedMetrics?.properties?.mm_pay_amount_input_type as
      | string
      | undefined;
    quoteErrorsRef.current = [
      ...quoteErrorsRef.current,
      {
        pay_token: {
          symbol: payToken?.symbol ?? null,
          chainId: payTokenAsset?.chainId ?? null,
          address: payTokenAsset?.address ?? null,
        },
        amount: sendingValue,
        amount_input_type: inputType ?? null,
        error_message: quoteError?.message ?? 'unknown',
        error_reason: quoteError?.reason ?? null,
        error_detail: quoteError?.detail?.join(' | ') ?? null,
      },
    ];
  }
  wasQuoteLoadingRef.current = isQuoteLoading;

  if (!automaticPayToken.current && payToken && payTokenAsset) {
    automaticPayToken.current = {
      chainId: payTokenAsset.chainId,
      symbol: payToken.symbol,
    };
  }

  const needsAccountSelect = hasTransactionType(transactionMeta, [
    TransactionType.moneyAccountDeposit,
    TransactionType.moneyAccountWithdraw,
  ]);
  const isInfoLoaded =
    hasPayToken && (!needsAccountSelect || Boolean(accountOverride));

  // Anchors the *start* of "time to load info". `confirmation_time_to_open_ms`
  // is owned by `useConfirmationLoadMetrics`, which anchors it at the
  // confirmation body's first paint rather than at this hook's mount.
  const confirmationOpenedAtMs = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (
      confirmationOpenedAtMs.current !== undefined ||
      typeof transactionMeta?.time !== 'number' ||
      transactionMeta.time <= 0
    )
      return;
    confirmationOpenedAtMs.current = Date.now();
  }, [transactionMeta?.time]);

  const didDispatchTimeToLoadInfo = useRef(false);
  useEffect(() => {
    if (
      didDispatchTimeToLoadInfo.current ||
      !isInfoLoaded ||
      confirmationOpenedAtMs.current === undefined
    )
      return;
    didDispatchTimeToLoadInfo.current = true;
    dispatch(
      updateConfirmationMetric({
        id: transactionId,
        params: {
          properties: {
            confirmation_time_to_load_info_ms: Math.round(
              Date.now() - confirmationOpenedAtMs.current,
            ),
          },
        },
      }),
    );
  }, [isInfoLoaded, transactionMeta?.time, dispatch, transactionId]);

  const didDispatchTimeToLoadQuote = useRef(false);
  useEffect(() => {
    if (
      didDispatchTimeToLoadQuote.current ||
      !hasQuotes ||
      quoteRequestedAtMs.current === 0
    )
      return;
    didDispatchTimeToLoadQuote.current = true;
    dispatch(
      updateConfirmationMetric({
        id: transactionId,
        params: {
          properties: {
            mm_pay_time_to_load_quote_ms: Math.round(
              Date.now() - quoteRequestedAtMs.current,
            ),
          },
        },
      }),
    );
  }, [hasQuotes, dispatch, transactionId]);

  const properties: Json = {};
  const sensitiveProperties: Json = {};

  if (payToken) {
    properties.mm_pay_token_presented =
      automaticPayToken.current?.symbol ?? null;

    properties.mm_pay_chain_presented =
      automaticPayToken.current?.chainId ?? null;

    properties.mm_pay_quote_requested =
      (storedMetrics?.properties?.mm_pay_quote_requested as boolean) ?? false;
    properties.mm_pay_quote_loaded = hasLoadedQuoteRef.current;
    properties.mm_pay_chain_highest_balance_caip =
      highestBalanceChainId ?? null;

    properties.mm_pay_account_type_source_presented = source.presented;
    properties.mm_pay_account_type_source_selected = source.selected;
    properties.mm_pay_source_mm_account_switch_count = source.switchCount;

    properties.mm_pay_account_type_recipient_presented = recipient.presented;
    properties.mm_pay_account_type_recipient_selected = recipient.selected;
    properties.mm_pay_recipient_mm_account_switch_count = recipient.switchCount;

    properties.mm_pay_entry_point =
      getEntryPoint(transactionMeta, payWithOption) ?? null;
  }

  properties.mm_pay_payment_method_available = availablePaymentMethods;
  properties.mm_pay_payment_token_list_size = availableTokens.length;

  if (presentedPaymentMethodRef.current) {
    properties.mm_pay_payment_method_presented =
      presentedPaymentMethodRef.current;
  }

  if (quoteErrorsRef.current.length > 0) {
    properties.mm_pay_quote_errors = quoteErrorsRef.current;
  }

  if (
    payToken &&
    (hasTransactionType(transactionMeta, [TransactionType.perpsDeposit]) ||
      hasTransactionType(transactionMeta, [TransactionType.predictDeposit]) ||
      hasTransactionType(transactionMeta, [
        TransactionType.predictDepositAndOrder,
      ]) ||
      hasTransactionType(transactionMeta, [
        TransactionType.predictKalshiDeposit,
      ]) ||
      hasTransactionType(transactionMeta, [
        TransactionType.moneyAccountDeposit,
      ]))
  ) {
    properties.simulation_sending_assets_total_value = sendingValue;
  }

  const params = useDeepMemo(
    () => ({
      properties,
      sensitiveProperties,
    }),
    [properties, sensitiveProperties],
  );

  useEffect(() => {
    dispatch(updateConfirmationMetric({ id: transactionId, params }));
  }, [dispatch, transactionId, params]);
}

function useHighestBalanceCaipChainId(): string | undefined {
  const tokens = useAccountTokens();

  return useMemo(() => {
    // Aggregate fiat balances by chainId
    const balanceByChain = tokens.reduce<Record<string, number>>(
      (acc, token) => {
        const { chainId, fiat } = token;
        if (!chainId || !fiat?.balance) {
          return acc;
        }
        acc[chainId] = (acc[chainId] ?? 0) + fiat.balance;
        return acc;
      },
      {},
    );

    let highestChainId: string | undefined;
    let highestBalance = 0;

    for (const [chainId, balance] of Object.entries(balanceByChain)) {
      if (balance > highestBalance) {
        highestBalance = balance;
        highestChainId = chainId;
      }
    }

    if (isCaipChainId(highestChainId)) {
      return highestChainId;
    }

    if (isHexString(highestChainId)) {
      return toEvmCaipChainId(highestChainId as Hex);
    }

    return highestChainId;
  }, [tokens]);
}

type MmPayEntryPoint =
  | 'money_account'
  | 'perps'
  | 'predict'
  | 'money_hub'
  | 'activity';

const ENTRY_POINT_MAP: [TransactionType[], MmPayEntryPoint][] = [
  [
    [
      ...PERPS_DEPOSIT_TYPES,
      ...PERPS_DEPOSIT_AND_ORDER_TYPES,
      ...PERPS_WITHDRAW_TYPES,
    ],
    'perps',
  ],
  [
    [
      TransactionType.predictDeposit,
      TransactionType.predictDepositAndOrder,
      TransactionType.predictKalshiDeposit,
      TransactionType.predictWithdraw,
    ],
    'predict',
  ],
  [
    [TransactionType.moneyAccountDeposit, TransactionType.moneyAccountWithdraw],
    'money_account',
  ],
];

function getEntryPoint(
  transactionMeta: Parameters<typeof hasTransactionType>[0],
  payWithOption: PayWithOption | undefined,
): MmPayEntryPoint | undefined {
  // The transaction type describes the destination, so a perps / predict
  // deposit started from the Money account UI would otherwise report the
  // destination as its entry point. Only the Money UI passes this nav param.
  if (payWithOption === PayWithOption.MoneyAccount) {
    return 'money_account';
  }

  for (const [types, entryPoint] of ENTRY_POINT_MAP) {
    if (hasTransactionType(transactionMeta, types)) {
      return entryPoint;
    }
  }
  return undefined;
}
