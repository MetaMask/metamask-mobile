import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, Linking, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import Clipboard from '@react-native-clipboard/clipboard';
import Share from 'react-native-share';
import {
  Box,
  BoxBackgroundColor,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  ListItem,
  Text,
  TextColor,
  TextButton,
  TextVariant,
  TitleStandard,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type { AutorampDepositInstructions } from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import {
  fireImpact,
  ImpactMoment,
  playSelection,
} from '../../../../../util/haptics';
import type { RootState } from '../../../../../reducers';
import { TraceName } from '../../../../../util/trace';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { strings } from '../../../../../../locales/i18n';
import { selectSelectedVbaWalletAddress } from '../../../../../selectors/rampsController';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import {
  pickLatestTransaction,
  type AutorampTransactionSummary,
} from './pickLatestTransaction';
import { isVbaDepositDebugEnabled } from './vbaDepositDebug';
import VbaDepositDebugSheet from './VbaDepositDebugSheet';
import { ensureMusdAutoramp, findUsableAutoramp } from './ensureMusdAutoramp';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { buildVbaBaseProperties, trackVbaEvent } from './vbaAnalytics';
import {
  getCachedDepositInstructions,
  setCachedDepositInstructions,
} from './vbaDepositInstructionsCache';
import {
  AccountCreateRegistrationError,
  ACCOUNT_CREATE_ERROR_DESTINATION,
  getAccountCreateFiatFailureResult,
  getAccountCreateFailureLogFields,
  logAccountCreateFailure,
} from './accountCreateError';
import {
  exitVbaOnboardingToMoneyHome,
  navigateToVbaOnboardingDestination,
} from './hooks/useVbaOnboardingRouting';
import { useVbaEligibility } from './hooks/useVbaEligibility';
import VbaCreatingAccount from './VbaCreatingAccount';
import { useScreenPerformance } from '../../../../../hooks/useScreenPerformance';
import {
  VBA_SCREEN_CONTENT_STATE,
  VBA_SCREEN_ID,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  type VbaScreenContentState,
} from './vbaScreenPerformance';
import {
  endVbaCufChildTrace,
  endVbaCufJourney,
  startVbaCufChildTrace,
} from './vbaCufTrace';
import { VBA_CUF_END_REASON, type VbaCufEndReason } from './vbaCufTags';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { AVENIA_URL, MOONPAY_RISK_URL } from './constants';
import { markVbaAccountDetailsViewed } from './vbaAccountDetailsViewedStorage';
import { formatIbanForDisplay } from './formatIban';

const DEFAULT_POLL_INTERVAL_MS = 10_000;
const CONSTRAINED_POLL_INTERVAL_MS = 30_000;
const MAX_RETRIES = 5;

export const VbaDetailsSelectorsIDs = {
  CONTAINER: 'vba-details-container',
  HEADER: 'vba-details-header',
  BACK_BUTTON: 'vba-details-back-button',
  TITLE: 'vba-details-title',
  COPY_BUTTON: 'vba-details-copy-button',
  PIX_CODE: 'vba-details-pix-code',
  PIX_KEY: 'vba-details-pix-key',
  ACCOUNT_HOLDER: 'vba-details-account-holder',
  ROUTING_NUMBER: 'vba-details-routing-number',
  ACCOUNT_NUMBER: 'vba-details-account-number',
  BANK_NAME: 'vba-details-bank-name',
  IBAN: 'vba-details-iban',
  BIC: 'vba-details-bic',
  PAYMENT_REFERENCE: 'vba-details-payment-reference',
  PROVIDER_DISCLOSURE: 'vba-details-provider-disclosure',
  PROVIDER_DISCLOSURE_LINK: 'vba-details-provider-disclosure-link',
  RISK_DISCLOSURE: 'vba-details-risk-disclosure',
  RISK_DISCLOSURE_LINK: 'vba-details-risk-disclosure-link',
  LOADING: 'vba-details-loading',
  LOADING_ROW: 'vba-details-loading-row',
  LOAD_ERROR: 'vba-details-load-error',
  DEBUG_BUTTON: 'vba-details-debug-button',
  DONE_BUTTON: 'vba-details-done-button',
  SHARE_BUTTON: 'vba-details-share-button',
} as const;

interface AutorampCursor {
  id: string;
  walletAddress: string;
  status: string;
  depositRailsSummary?: { currency?: string };
}

interface DepositNeoBank {
  getDepositInstructions: (
    autorampId: string,
  ) => Promise<AutorampDepositInstructions | null>;
}

interface DetailRow {
  id: string;
  testID: string;
  label: string;
  value: string;
  /** Copied instead of `value` when the display form is not paste-safe. */
  copyValue?: string;
}

interface DepositRamps {
  state?: { autoramps?: AutorampCursor[] };
  refreshAutoramp?: (autorampId: string) => Promise<AutorampCursor>;
  refreshAutorampTransactions?: (
    autorampId: string,
  ) => Promise<AutorampTransactionSummary[]>;
}

const isTerminalStatus = (status: string): boolean =>
  status === 'Rejected' || status === 'Cancelled';

const readAutoramps = (): AutorampCursor[] =>
  (Engine.context.RampsController as DepositRamps).state?.autoramps ?? [];

const readCachedInstructions = (
  walletAddress: string | null | undefined,
  sourceCurrency: string | undefined,
): AutorampDepositInstructions | null => {
  if (!walletAddress) {
    return null;
  }
  const autoramp = findUsableAutoramp(
    readAutoramps(),
    walletAddress,
    sourceCurrency,
  );
  if (autoramp?.status !== 'Approved') {
    return null;
  }
  // An account without a stored fiat may be in another currency; refreshDeposit
  // must confirm it before its details can show for this one.
  if (
    sourceCurrency &&
    autoramp.depositRailsSummary?.currency !== sourceCurrency
  ) {
    return null;
  }
  return getCachedDepositInstructions(autoramp.id);
};

const buildDetailRows = (
  instructions: AutorampDepositInstructions | null,
): DetailRow[] => {
  if (instructions?.type === 'UsBank') {
    return [
      {
        id: 'account-holder',
        testID: VbaDetailsSelectorsIDs.ACCOUNT_HOLDER,
        label: strings('virtual_bank_account.vba_details.account_holder_label'),
        value: instructions.accountHolder,
      },
      {
        id: 'routing-number',
        testID: VbaDetailsSelectorsIDs.ROUTING_NUMBER,
        label: strings('virtual_bank_account.vba_details.routing_number_label'),
        value: instructions.routingNumber,
      },
      {
        id: 'account-number',
        testID: VbaDetailsSelectorsIDs.ACCOUNT_NUMBER,
        label: strings('virtual_bank_account.vba_details.account_number_label'),
        value: instructions.accountNumber,
      },
      {
        id: 'bank-name',
        testID: VbaDetailsSelectorsIDs.BANK_NAME,
        label: strings('virtual_bank_account.vba_details.bank_name_label'),
        value: instructions.bankName,
      },
    ];
  }
  if (instructions?.type === 'Sepa') {
    const rows: DetailRow[] = [];
    if (instructions.accountHolder) {
      rows.push({
        id: 'account-holder',
        testID: VbaDetailsSelectorsIDs.ACCOUNT_HOLDER,
        label: strings('virtual_bank_account.vba_details.account_holder_label'),
        value: instructions.accountHolder,
      });
    }
    // Only the IBAN is guaranteed. Display it grouped, copy it without spaces.
    rows.push({
      id: 'iban',
      testID: VbaDetailsSelectorsIDs.IBAN,
      label: strings('virtual_bank_account.vba_details.iban_label'),
      value: formatIbanForDisplay(instructions.iban),
      copyValue: instructions.iban.replace(/\s+/gu, ''),
    });
    // Pay-by-reference accounts need this in the SEPA reference so MoonPay can
    // match the incoming transfer. Dedicated-IBAN accounts omit it.
    if (instructions.paymentReference) {
      rows.push({
        id: 'payment-reference',
        testID: VbaDetailsSelectorsIDs.PAYMENT_REFERENCE,
        label: strings(
          'virtual_bank_account.vba_details.payment_reference_label',
        ),
        value: instructions.paymentReference,
      });
    }
    if (instructions.bic) {
      rows.push({
        id: 'bic',
        testID: VbaDetailsSelectorsIDs.BIC,
        label: strings('virtual_bank_account.vba_details.bic_label'),
        value: instructions.bic,
      });
    }
    if (instructions.bankName) {
      rows.push({
        id: 'bank-name',
        testID: VbaDetailsSelectorsIDs.BANK_NAME,
        label: strings('virtual_bank_account.vba_details.bank_name_label'),
        value: instructions.bankName,
      });
    }
    return rows;
  }
  if (instructions?.type !== 'Pix') {
    return [];
  }
  // Pix key first, Copia e Cola second (TRAM-4210).
  const rows: DetailRow[] = [];
  if (instructions.pixKey) {
    rows.push({
      id: 'pix-key',
      testID: VbaDetailsSelectorsIDs.PIX_KEY,
      label: strings('virtual_bank_account.vba_details.pix_key_label'),
      value: instructions.pixKey,
    });
  }
  rows.push({
    id: 'copia-cola',
    testID: VbaDetailsSelectorsIDs.PIX_CODE,
    label: strings('virtual_bank_account.vba_details.copia_cola_label'),
    value: instructions.brCode,
  });
  return rows;
};

/** Notes-friendly block: each label on its own line, a blank line between fields. */
export const formatBankDetailsForCopy = (
  rows: readonly { label: string; value: string; copyValue?: string }[],
): string =>
  rows
    .filter((row) => row.value.length > 0)
    .map((row) => `${row.label}\n${row.copyValue ?? row.value}`)
    .join('\n\n');

/**
 * Virtual bank account screen. This is the only place that registers the
 * wallet and creates the autoramp, in the currency of the open market flag
 * listing the effective location (`moneyMovementNeobank.regionOverride` when
 * set, otherwise the IP country).
 * Until the autoramp is Approved it shows the creating state. Polling stops
 * once deposit details load or the autoramp is Rejected or Cancelled; only
 * Retry creates a replacement. Pushed on the root stack
 * (`Routes.RAMP.VBA_DETAILS`) with the same horizontal transition as
 * onboarding. PIX, US bank, or SEPA details come from
 * `NeoBankService.getDepositInstructions`.
 */
const VbaDetails = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const walletAddress = useSelector(selectSelectedVbaWalletAddress);
  const { market } = useVbaEligibility();
  const sourceCurrency = market?.currency;
  const hardwareTier = getHardwareTier();
  const networkTier = useNetworkTier();
  const debugEnabled = isVbaDepositDebugEnabled();
  const [instructions, setInstructions] =
    useState<AutorampDepositInstructions | null>(() =>
      readCachedInstructions(walletAddress, sourceCurrency),
    );
  const [revalidateCount, setRevalidateCount] = useState(0);
  const [autorampId, setAutorampId] = useState<string | null>(null);
  const [autorampStatus, setAutorampStatus] = useState<string | null>(() =>
    walletAddress
      ? (findUsableAutoramp(readAutoramps(), walletAddress, sourceCurrency)
          ?.status ?? null)
      : null,
  );
  const [transactionStatus, setTransactionStatus] = useState<string | null>(
    null,
  );
  const [loadError, setLoadError] = useState(false);
  const [awaitingProviderApproval, setAwaitingProviderApproval] =
    useState(false);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  const isMountedRef = useRef(true);
  const pollingDoneRef = useRef(false);
  const retryCountRef = useRef(0);
  const pixFetchTraceIdRef = useRef<string | null>(null);
  const pixFetchTraceSettledRef = useRef(false);
  const transactionsFetchedForRef = useRef<string | null>(null);
  const accountKey = `${walletAddress ?? ''}:${sourceCurrency ?? ''}`;
  const accountKeyRef = useRef(accountKey);
  const [stateAccountKey, setStateAccountKey] = useState(accountKey);

  const finishPixFetchTrace = useCallback(
    (
      success: boolean,
      reason?: VbaCufEndReason,
      expectedTraceId = pixFetchTraceIdRef.current,
    ) => {
      const traceId = pixFetchTraceIdRef.current;
      if (!traceId || traceId !== expectedTraceId) {
        return;
      }
      pixFetchTraceIdRef.current = null;
      pixFetchTraceSettledRef.current = true;
      if (reason) {
        endVbaCufChildTrace(traceId, success, reason);
      } else {
        endVbaCufChildTrace(traceId, success);
      }
    },
    [],
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      queueMicrotask(() => {
        if (!isMountedRef.current) {
          finishPixFetchTrace(false, VBA_CUF_END_REASON.BAILED);
        }
      });
    };
  }, [finishPixFetchTrace]);

  const refreshDeposit = useCallback(
    async (replaceTerminal = false) => {
      if (!walletAddress) {
        return;
      }
      const requestKey = `${walletAddress}:${sourceCurrency ?? ''}`;
      const stillCurrent = () =>
        isMountedRef.current && accountKeyRef.current === requestKey;
      const ramps = Engine.context.RampsController as DepositRamps;
      let autoramp = findUsableAutoramp(
        readAutoramps(),
        walletAddress,
        sourceCurrency,
      );
      // An Approved account from before currency was stored must be refreshed
      // before it can satisfy this fiat. Otherwise a BRL account is reused for USD.
      if (
        autoramp &&
        sourceCurrency &&
        autoramp.status === 'Approved' &&
        !autoramp.depositRailsSummary?.currency &&
        ramps.refreshAutoramp
      ) {
        await ramps.refreshAutoramp(autoramp.id);
        if (!stillCurrent()) {
          return;
        }
        autoramp = findUsableAutoramp(
          readAutoramps(),
          walletAddress,
          sourceCurrency,
        );
      }
      if (!autoramp) {
        if (!sourceCurrency) {
          if (!stillCurrent()) {
            return;
          }
          pollingDoneRef.current = true;
          navigateToVbaOnboardingDestination(
            navigation,
            ACCOUNT_CREATE_ERROR_DESTINATION.generic,
          );
          return;
        }
        const outcome = await ensureMusdAutoramp(
          walletAddress,
          sourceCurrency,
          { replaceTerminal },
        );
        if (!stillCurrent()) {
          return;
        }
        if (outcome === 'failed') {
          pollingDoneRef.current = true;
          navigateToVbaOnboardingDestination(
            navigation,
            ACCOUNT_CREATE_ERROR_DESTINATION.generic,
            undefined,
            undefined,
            sourceCurrency,
            true,
          );
          return;
        }
        if (outcome === 'terminal') {
          pollingDoneRef.current = true;
          navigateToVbaOnboardingDestination(
            navigation,
            ACCOUNT_CREATE_ERROR_DESTINATION.generic,
            undefined,
            undefined,
            sourceCurrency,
          );
          return;
        }
        autoramp = findUsableAutoramp(
          readAutoramps(),
          walletAddress,
          sourceCurrency,
        );
        if (!autoramp) {
          setAwaitingProviderApproval(outcome === 'awaiting_provider');
          setAutorampId(null);
          setAutorampStatus(null);
          setInstructions(null);
          return;
        }
        retryCountRef.current = 0;
      }
      if (!stillCurrent()) {
        return;
      }
      setAwaitingProviderApproval(false);

      let status = autoramp.status;
      if (status !== 'Approved' && ramps.refreshAutoramp) {
        const refreshed = await ramps.refreshAutoramp(autoramp.id);
        if (!stillCurrent()) {
          return;
        }
        status = refreshed.status;
      }
      const accountCreateFailure = getAccountCreateFiatFailureResult(status);
      if (accountCreateFailure) {
        throw new AccountCreateRegistrationError(accountCreateFailure);
      }
      setAutorampId(autoramp.id);
      setAutorampStatus(status);
      const terminal = isTerminalStatus(status);
      if (terminal) {
        pollingDoneRef.current = true;
        finishPixFetchTrace(false, VBA_CUF_END_REASON.ERROR);
        setInstructions(null);
        navigateToVbaOnboardingDestination(
          navigation,
          ACCOUNT_CREATE_ERROR_DESTINATION.generic,
          undefined,
          undefined,
          sourceCurrency,
        );
        return;
      }
      if (status !== 'Approved') {
        return;
      }

      const neoBank = (
        Engine.context as unknown as { NeoBankService?: DepositNeoBank }
      ).NeoBankService;
      let depositError: unknown;
      if (neoBank) {
        // One logical trace covers all retries so polling cannot flood Sentry.
        // Deposit details stay independent of the transaction refresh.
        if (!pixFetchTraceIdRef.current && !pixFetchTraceSettledRef.current) {
          pixFetchTraceIdRef.current = startVbaCufChildTrace(
            TraceName.VbaPixFetch,
          );
        }
        const requestTraceId = pixFetchTraceIdRef.current;
        try {
          const details = await neoBank.getDepositInstructions(autoramp.id);
          if (!stillCurrent()) {
            finishPixFetchTrace(
              false,
              isMountedRef.current
                ? VBA_CUF_END_REASON.SUPERSEDED
                : VBA_CUF_END_REASON.BAILED,
              requestTraceId,
            );
            return;
          }
          // The autoramp may have been rejected, cancelled or replaced while
          // this request was in flight (for example by a background hydrate).
          // Poll again right away instead of showing details for it.
          if (
            findUsableAutoramp(readAutoramps(), walletAddress, sourceCurrency)
              ?.id !== autoramp.id
          ) {
            setRevalidateCount((count) => count + 1);
            return;
          }
          if (details) {
            finishPixFetchTrace(true, undefined, requestTraceId);
            setCachedDepositInstructions(autoramp.id, details);
            setInstructions(details);
            // Debug builds keep polling so the latest deposit stays visible.
            pollingDoneRef.current = !debugEnabled;
          }
        } catch (error) {
          if (!stillCurrent()) {
            finishPixFetchTrace(
              false,
              isMountedRef.current
                ? VBA_CUF_END_REASON.SUPERSEDED
                : VBA_CUF_END_REASON.BAILED,
              requestTraceId,
            );
            return;
          }
          Logger.error(error as Error, {
            message: 'VbaDetails: failed to load deposit instructions',
          });
          depositError = error;
        }
      }

      const shouldRefreshTransactions =
        Boolean(ramps.refreshAutorampTransactions) &&
        (debugEnabled || transactionsFetchedForRef.current !== autoramp.id);
      if (
        stillCurrent() &&
        shouldRefreshTransactions &&
        ramps.refreshAutorampTransactions
      ) {
        try {
          const transactions = await ramps.refreshAutorampTransactions(
            autoramp.id,
          );
          if (!stillCurrent()) {
            return;
          }
          if (!debugEnabled) {
            transactionsFetchedForRef.current = autoramp.id;
          }
          if (debugEnabled) {
            setTransactionStatus(
              pickLatestTransaction(transactions)?.status ?? null,
            );
          }
        } catch (error) {
          Logger.error(error as Error, {
            message: 'VbaDetails: failed to refresh autoramp transactions',
          });
        }
      }

      if (depositError) {
        throw depositError;
      }
    },
    [
      debugEnabled,
      finishPixFetchTrace,
      navigation,
      sourceCurrency,
      walletAddress,
    ],
  );

  useEffect(() => {
    const nextKey = `${walletAddress ?? ''}:${sourceCurrency ?? ''}`;
    if (accountKeyRef.current === nextKey) {
      return;
    }
    accountKeyRef.current = nextKey;
    finishPixFetchTrace(false, VBA_CUF_END_REASON.SUPERSEDED);
    pixFetchTraceSettledRef.current = false;
    setStateAccountKey(nextKey);
    // A reused route or an account switch must not keep the previous details.
    pollingDoneRef.current = false;
    transactionsFetchedForRef.current = null;
    setInstructions(readCachedInstructions(walletAddress, sourceCurrency));
    setLoadError(false);
    setAwaitingProviderApproval(false);
    setAutorampId(null);
    setAutorampStatus(
      walletAddress
        ? (findUsableAutoramp(readAutoramps(), walletAddress, sourceCurrency)
            ?.status ?? null)
        : null,
    );
  }, [finishPixFetchTrace, sourceCurrency, walletAddress]);

  // Opening from Money can skip the loading screen, so hydrate may land after
  // details are shown. When it changes the usable autoramp (Rejected,
  // Cancelled or replaced), drop the shown details and poll again so
  // refreshDeposit routes or reloads.
  const usableAutorampKey = useSelector((state: RootState) => {
    if (!walletAddress) {
      return null;
    }
    const autoramps =
      (
        state.engine?.backgroundState?.RampsController as
          | { autoramps?: AutorampCursor[] }
          | undefined
      )?.autoramps ?? [];
    const autoramp = findUsableAutoramp(
      autoramps,
      walletAddress,
      sourceCurrency,
    );
    return autoramp ? `${autoramp.id}:${autoramp.status}` : '';
  });
  const lastUsableAutorampRef = useRef({ accountKey, usableAutorampKey });

  useEffect(() => {
    const last = lastUsableAutorampRef.current;
    lastUsableAutorampRef.current = { accountKey, usableAutorampKey };
    if (
      last.accountKey !== accountKey ||
      last.usableAutorampKey === usableAutorampKey
    ) {
      return;
    }
    setInstructions(readCachedInstructions(walletAddress, sourceCurrency));
    if (pollingDoneRef.current) {
      pollingDoneRef.current = false;
      retryCountRef.current = 0;
      setRevalidateCount((count) => count + 1);
    }
  }, [accountKey, sourceCurrency, usableAutorampKey, walletAddress]);

  useEffect(() => {
    if (networkTier === 'NONE') {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    const tick = async () => {
      const requestKey = accountKeyRef.current;
      if (cancelled || inFlight || pollingDoneRef.current) {
        return;
      }
      inFlight = true;
      try {
        await refreshDeposit();
        if (!cancelled && accountKeyRef.current === requestKey) {
          retryCountRef.current = 0;
          setLoadError(false);
        }
      } catch (error) {
        if (error instanceof AccountCreateRegistrationError) {
          if (cancelled || accountKeyRef.current !== requestKey) {
            return;
          }
          // HTTP 409 errors should retry with inline error, not navigate away
          const isRetryable409 =
            error.result.kind === 'http' && error.result.status === 409;
          if (isRetryable409) {
            retryCountRef.current += 1;
            if (retryCountRef.current >= MAX_RETRIES) {
              pollingDoneRef.current = true;
            }
            setLoadError(true);
            Logger.error(error, {
              message: 'VbaDetails: createAutoramp 409, will retry',
              data: { retryCount: retryCountRef.current },
            });
            return;
          }
          const destinationId = logAccountCreateFailure(error.result);
          if (!destinationId) {
            return;
          }
          pollingDoneRef.current = true;
          navigateToVbaOnboardingDestination(
            navigation,
            destinationId,
            undefined,
            getAccountCreateFailureLogFields(error.result),
            sourceCurrency,
          );
          return;
        }
        if (!cancelled && accountKeyRef.current === requestKey) {
          retryCountRef.current += 1;
          if (retryCountRef.current >= MAX_RETRIES) {
            pollingDoneRef.current = true;
          }
          setLoadError(true);
        }
        Logger.error(error as Error, {
          message: 'VbaDetails: deposit refresh failed',
          data: { retryCount: retryCountRef.current },
        });
      } finally {
        inFlight = false;
      }
    };
    tick().catch(() => undefined);
    const timer = setInterval(
      () => {
        tick().catch(() => undefined);
      },
      hardwareTier === 'LOW' || networkTier === 'SLOW_CELLULAR'
        ? CONSTRAINED_POLL_INTERVAL_MS
        : DEFAULT_POLL_INTERVAL_MS,
    );
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    hardwareTier,
    navigation,
    networkTier,
    refreshDeposit,
    revalidateCount,
    sourceCurrency,
  ]);

  const isApproved = autorampStatus === 'Approved';
  const detailsViewedRef = useRef(false);

  // The account-ready screen shows once the autoramp is approved. A return to
  // an existing account reports it too; the ref keeps polling re-renders quiet.
  useEffect(() => {
    if (!isApproved || detailsViewedRef.current) {
      return;
    }
    detailsViewedRef.current = true;
    trackVbaEvent(MetaMetricsEvents.MONEY_VBA_DETAILS_VIEWED, () =>
      buildVbaBaseProperties({
        screenName: 'vba_details',
        currencySource: sourceCurrency,
      }),
    );
  }, [isApproved, sourceCurrency]);

  useEffect(() => {
    if (!loadError || !isApproved || instructions) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(
      strings('virtual_bank_account.vba_details.load_error'),
    );
  }, [instructions, isApproved, loadError]);

  const handleDone = useCallback(() => {
    finishPixFetchTrace(false, VBA_CUF_END_REASON.BAILED);
    endVbaCufJourney(false, VBA_CUF_END_REASON.BAILED);
    exitVbaOnboardingToMoneyHome(navigation);
  }, [finishPixFetchTrace, navigation]);

  const handleBack = useCallback(() => {
    finishPixFetchTrace(false, VBA_CUF_END_REASON.BAILED);
    endVbaCufJourney(false, VBA_CUF_END_REASON.BAILED);
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    handleDone();
  }, [finishPixFetchTrace, handleDone, navigation]);

  const handleDonePress = useCallback(() => {
    fireImpact(ImpactMoment.PrimaryCTA);
    handleBack();
  }, [handleBack]);

  const handleCopy = useCallback(
    (value: string, label: string) => () => {
      Clipboard.setString(value);
      playSelection().catch(() => undefined);
      const copiedMessage = strings(
        'virtual_bank_account.vba_details.copied_label',
        { field: label },
      );
      AccessibilityInfo.announceForAccessibility(copiedMessage);
      toast({
        title: copiedMessage,
        severity: ToastSeverity.Success,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    },
    [],
  );

  const handleOpenProviderInfo = useCallback(() => {
    Linking.openURL(AVENIA_URL).catch((error) => {
      Logger.error(error as Error, {
        message: 'VbaDetails: failed to open the provider link',
      });
    });
  }, []);

  const handleOpenRiskInfo = useCallback(() => {
    Linking.openURL(MOONPAY_RISK_URL).catch((error) => {
      Logger.error(error as Error, {
        message: 'VbaDetails: failed to open the risk link',
      });
    });
  }, []);

  const handleOpenDebug = useCallback(() => {
    setIsDebugOpen(true);
  }, []);

  const handleCloseDebug = useCallback(() => {
    setIsDebugOpen(false);
  }, []);

  const rows = useMemo(() => buildDetailRows(instructions), [instructions]);
  const handleShareDetails = useCallback(() => {
    const message = formatBankDetailsForCopy(rows);
    playSelection().catch(() => undefined);
    Share.open({ message, failOnCancel: false }).catch((error) => {
      Logger.error(error as Error, {
        message: 'VbaDetails: failed to open the share sheet',
      });
    });
  }, [rows]);
  const hasCurrentAccountState = stateAccountKey === accountKey;
  let accountDetailsContentState: VbaScreenContentState =
    VBA_SCREEN_CONTENT_STATE.EMPTY;
  if (loadError) {
    accountDetailsContentState = VBA_SCREEN_CONTENT_STATE.ERROR;
  } else if (rows.length > 0) {
    accountDetailsContentState = VBA_SCREEN_CONTENT_STATE.POPULATED;
  }

  useScreenPerformance({
    config: VBA_SCREEN_PERFORMANCE_CONFIG,
    screenId: VBA_SCREEN_ID.ACCOUNT_DETAILS,
    resetKey: accountKey,
    enabled: isApproved && hasCurrentAccountState,
    contentReady: hasCurrentAccountState && (rows.length > 0 || loadError),
    contentState: accountDetailsContentState,
  });
  useEffect(() => {
    if (hasCurrentAccountState && rows.length > 0) {
      endVbaCufJourney(true);
    }
  }, [hasCurrentAccountState, rows.length]);
  // Once deposit details are on screen, Money home stops showing the
  // account-ready card for this wallet. Every entry point lands here, so this
  // is the one place that records it. The ref keeps polling re-renders quiet.
  const detailsMarkedForWalletRef = useRef<string | null>(null);
  const hasShownDetails =
    isApproved && hasCurrentAccountState && rows.length > 0;
  useEffect(() => {
    if (
      !hasShownDetails ||
      !walletAddress ||
      detailsMarkedForWalletRef.current === walletAddress
    ) {
      return;
    }
    detailsMarkedForWalletRef.current = walletAddress;
    markVbaAccountDetailsViewed(walletAddress).catch((error) => {
      Logger.error(error as Error, {
        message: 'VbaDetails: failed to record that details were viewed',
      });
    });
  }, [hasShownDetails, walletAddress]);
  const isBankTransfer =
    instructions?.type === 'UsBank' ||
    instructions?.type === 'Sepa' ||
    (!instructions && (sourceCurrency === 'USD' || sourceCurrency === 'EUR'));
  // Share lives in the header, and only for a US or SEPA bank transfer with
  // rows; Pix has no share action.
  const showShareButton =
    (instructions?.type === 'UsBank' || instructions?.type === 'Sepa') &&
    rows.length > 0;
  const endButtonIconProps = useMemo(
    () =>
      showShareButton
        ? [
            {
              iconName: IconName.Share,
              onPress: handleShareDetails,
              testID: VbaDetailsSelectorsIDs.SHARE_BUTTON,
              accessibilityLabel: strings(
                'virtual_bank_account.vba_details.share_details_button',
              ),
            },
          ]
        : undefined,
    [showShareButton, handleShareDetails],
  );
  // MoonPay's legal line names Brazil, so it follows the Pix (BRL) rail, not
  // the user's country. The US and SEPA bank transfer layouts never show it.
  const showProviderDisclosure = instructions
    ? instructions.type === 'Pix'
    : sourceCurrency === 'BRL';
  const showRiskDisclosure =
    instructions?.type === 'UsBank' && rows.length > 0 && !loadError;

  const skeletonMotion = hardwareTier === 'LOW' ? { autoPlay: false } : {};
  // The row count mirrors the rail's real rows: four for a SEPA or US bank
  // transfer, two for Pix.
  let skeletonRowIds = ['pix-key', 'copia-cola'];
  if (sourceCurrency === 'EUR') {
    skeletonRowIds = ['account-holder', 'iban', 'bic', 'bank-name'];
  } else if (isBankTransfer) {
    skeletonRowIds = [
      'account-holder',
      'routing-number',
      'account-number',
      'bank-name',
    ];
  }
  const isTerminalError = loadError && retryCountRef.current >= MAX_RETRIES;
  const errorMessage = loadError
    ? isTerminalError
      ? strings('virtual_bank_account.vba_details.load_error_terminal')
      : strings('virtual_bank_account.vba_details.load_error')
    : null;

  // Show terminal error UI even during creation if retry cap is reached
  if (isTerminalError) {
    return (
      <SafeAreaView
        edges={['right', 'bottom', 'left']}
        style={tw.style('flex-1 bg-default')}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating
          onBack={handleBack}
          backButtonProps={{
            testID: VbaDetailsSelectorsIDs.HEADER_BACK,
          }}
          includesTopInset
        />
        <Box
          className="flex-1 px-4 pb-4"
          justifyContent={BoxJustifyContent.Center}
        >
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.ErrorDefault}
            className="text-center"
            testID={VbaDetailsSelectorsIDs.LOAD_ERROR}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {errorMessage}
          </Text>
          <Box marginTop={4} className="flex-row gap-3">
            <Box className="flex-1">
              <Button
                variant={ButtonVariant.Secondary}
                size={ButtonSize.Md}
                onPress={handleBack}
              >
                {strings('virtual_bank_account.vba_details.back')}
              </Button>
            </Box>
            <Box className="flex-1">
              <Button
                variant={ButtonVariant.Primary}
                size={ButtonSize.Md}
                onPress={() => {
                  retryCountRef.current = 0;
                  pollingDoneRef.current = false;
                  setLoadError(false);
                  setRevalidateCount((count) => count + 1);
                }}
              >
                {strings('virtual_bank_account.vba_details.retry')}
              </Button>
            </Box>
          </Box>
        </Box>
      </SafeAreaView>
    );
  }

  if (!isApproved) {
    return (
      <VbaCreatingAccount
        onBack={handleBack}
        awaitingProviderApproval={awaitingProviderApproval}
      />
    );
  }

  return (
    <SafeAreaView
      edges={['right', 'bottom', 'left']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        onBack={handleBack}
        backButtonProps={{ testID: VbaDetailsSelectorsIDs.BACK_BUTTON }}
        endButtonIconProps={endButtonIconProps}
        includesTopInset
        testID={VbaDetailsSelectorsIDs.HEADER}
      />
      <ScrollView
        contentContainerStyle={tw.style('flex-grow px-4 pb-4')}
        testID={VbaDetailsSelectorsIDs.CONTAINER}
      >
        <TitleStandard
          title={strings(
            isBankTransfer
              ? 'virtual_bank_account.vba_details.bank_transfer_title'
              : 'virtual_bank_account.vba_details.title',
          )}
          bottomLabel={strings(
            isBankTransfer
              ? 'virtual_bank_account.vba_details.bank_transfer_description'
              : 'virtual_bank_account.vba_details.description',
          )}
          titleProps={{ testID: VbaDetailsSelectorsIDs.TITLE }}
        />
        {rows.length > 0 ? (
          <Box
            backgroundColor={BoxBackgroundColor.BackgroundMuted}
            marginTop={6}
            className="overflow-hidden rounded-xl"
          >
            {rows.map((row) => (
              <ListItem
                key={row.id}
                testID={row.testID}
                title={row.label}
                titleProps={{
                  variant: TextVariant.BodySm,
                  fontWeight: FontWeight.Regular,
                  color: TextColor.TextAlternative,
                }}
                description={row.value}
                descriptionProps={{
                  variant: TextVariant.BodyMd,
                  color: TextColor.TextDefault,
                  numberOfLines: 1,
                }}
                endAccessory={
                  <ButtonIcon
                    iconName={IconName.Copy}
                    size={ButtonIconSize.Md}
                    onPress={handleCopy(row.copyValue ?? row.value, row.label)}
                    accessibilityLabel={strings(
                      'virtual_bank_account.vba_details.copy_label',
                      { field: row.label },
                    )}
                    testID={`${VbaDetailsSelectorsIDs.COPY_BUTTON}-${row.id}`}
                  />
                }
                accessoryGap={3}
              />
            ))}
          </Box>
        ) : errorMessage ? (
          <>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.ErrorDefault}
              className="mt-6 text-center"
              testID={VbaDetailsSelectorsIDs.LOAD_ERROR}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {errorMessage}
            </Text>
            {isTerminalError && (
              <Box marginTop={4} className="flex-row gap-3 px-4">
                <Box className="flex-1">
                  <Button
                    variant={ButtonVariant.Secondary}
                    size={ButtonSize.Md}
                    onPress={handleBack}
                  >
                    {strings('virtual_bank_account.vba_details.back')}
                  </Button>
                </Box>
                <Box className="flex-1">
                  <Button
                    variant={ButtonVariant.Primary}
                    size={ButtonSize.Md}
                    onPress={() => {
                      retryCountRef.current = 0;
                      pollingDoneRef.current = false;
                      setLoadError(false);
                      setRevalidateCount((count) => count + 1);
                    }}
                  >
                    {strings('virtual_bank_account.vba_details.retry')}
                  </Button>
                </Box>
              </Box>
            )}
          </>
        ) : (
          <Box
            backgroundColor={BoxBackgroundColor.BackgroundMuted}
            marginTop={6}
            className="overflow-hidden rounded-xl"
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={strings(
              'virtual_bank_account.vba_details.loading_details',
            )}
            testID={VbaDetailsSelectorsIDs.LOADING}
          >
            {/* Reuses ListItem so each placeholder row gets the same padding
                and min height as a loaded two-line row, so the card doesn't
                jump when the details land. Both bars sit in the title slot
                because it is the only full-width slot, so the 85% bar has a
                width to resolve against. */}
            {skeletonRowIds.map((id) => (
              <ListItem
                key={id}
                testID={`${VbaDetailsSelectorsIDs.LOADING_ROW}-${id}`}
                title={
                  <Box gap={2} className="flex-1">
                    <Skeleton
                      width={96}
                      height={14}
                      className="rounded"
                      {...skeletonMotion}
                    />
                    <Skeleton
                      width="85%"
                      height={18}
                      className="rounded"
                      {...skeletonMotion}
                    />
                  </Box>
                }
                endAccessory={
                  // Matches the copy ButtonIcon at ButtonIconSize.Md (32px).
                  <Skeleton
                    width={32}
                    height={32}
                    className="rounded"
                    {...skeletonMotion}
                  />
                }
                accessoryGap={3}
              />
            ))}
          </Box>
        )}
      </ScrollView>
      <Box gap={4} paddingHorizontal={4} paddingTop={4} paddingBottom={2}>
        {showProviderDisclosure ? (
          <Text
            variant={TextVariant.BodyXs}
            color={TextColor.TextAlternative}
            className="text-center"
            testID={VbaDetailsSelectorsIDs.PROVIDER_DISCLOSURE}
          >
            {strings('virtual_bank_account.vba_details.provider_disclosure')}{' '}
            <TextButton
              variant={TextVariant.BodyXs}
              onPress={handleOpenProviderInfo}
              testID={VbaDetailsSelectorsIDs.PROVIDER_DISCLOSURE_LINK}
            >
              {strings(
                'virtual_bank_account.vba_details.provider_disclosure_link',
              )}
            </TextButton>
          </Text>
        ) : null}
        {showRiskDisclosure ? (
          <Text
            variant={TextVariant.BodyXs}
            color={TextColor.TextAlternative}
            className="text-center"
            testID={VbaDetailsSelectorsIDs.RISK_DISCLOSURE}
          >
            {strings('virtual_bank_account.vba_details.risk_disclosure')}{' '}
            <TextButton
              variant={TextVariant.BodyXs}
              onPress={handleOpenRiskInfo}
              testID={VbaDetailsSelectorsIDs.RISK_DISCLOSURE_LINK}
            >
              {/* Non-breaking spaces keep the link label on one line. */}
              {strings(
                'virtual_bank_account.vba_details.provider_disclosure_link',
              ).replace(/ /g, '\u00A0')}
            </TextButton>
          </Text>
        ) : null}
        {debugEnabled ? (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={handleOpenDebug}
            testID={VbaDetailsSelectorsIDs.DEBUG_BUTTON}
          >
            {'Debug'}
          </Button>
        ) : null}
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={handleDonePress}
          testID={VbaDetailsSelectorsIDs.DONE_BUTTON}
        >
          {strings('virtual_bank_account.vba_details.button')}
        </Button>
      </Box>
      {debugEnabled && isDebugOpen ? (
        <VbaDepositDebugSheet
          autorampId={autorampId}
          autorampStatus={autorampStatus}
          transactionStatus={transactionStatus}
          loadError={loadError}
          onClose={handleCloseDebug}
          onRefresh={() => {
            refreshDeposit().catch(() => undefined);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
};

export default VbaDetails;
