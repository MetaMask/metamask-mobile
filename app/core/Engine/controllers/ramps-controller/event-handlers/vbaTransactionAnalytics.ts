import type {
  AutorampDestination,
  AutorampTransactionSummary,
} from '@metamask/ramps-controller';
import { MetaMetricsEvents } from '../../../../Analytics';
import { AnalyticsEventBuilder } from '../../../../../util/analytics/AnalyticsEventBuilder';
import { analytics } from '../../../../../util/analytics/analytics';
import type { JsonMap } from '../../../../../util/analytics/analytics.types';
import {
  ANALYTICS_REGION_UNKNOWN,
  toAnalyticsRegion,
} from '../../../../../util/analytics/analyticsRegion';
import Logger from '../../../../../util/Logger';
import ReduxService from '../../../../redux';
import {
  getAutorampAnalyticsDestination,
  getVbaAutorampDestination,
  type AutorampAnalyticsDestination,
} from '../../../../../components/UI/Ramp/Views/VirtualBankAccount/autorampDestination';
import { readVbaMarket } from '../../../../../components/UI/Ramp/Views/VirtualBankAccount/vbaMarket';
import type { VbaSourceCurrency } from '../../../../../util/region/getVbaSourceCurrency';

/**
 * Payload of `trackAutorampTransactionStatusChanged`. Declared here until
 * `@metamask/ramps-controller` exports `AutorampTransactionStatusChangedPayload`.
 */
export interface AutorampTransactionStatusChangedPayload {
  autorampId: string;
  transaction: AutorampTransactionSummary;
  previousStatus?: string;
}

const PENDING_TRANSACTION_STATUSES = new Set([
  'FundsReviewInProgress',
  'ConversionInProgress',
  'PayoutInProgress',
]);

/**
 * Terminal vendor statuses that mean the transaction failed. The raw value is
 * `transaction_status`. `failure_reason` is the onboarding failure enum and is
 * not sent on this event.
 */
const FAILED_TRANSACTION_STATUSES = new Set([
  'Failed',
  'RejectedAml',
  'RejectedFraud',
  'RejectedMinAmount',
]);
const TRANSACTION_STATUSES = new Set([
  ...PENDING_TRANSACTION_STATUSES,
  'Completed',
  ...FAILED_TRANSACTION_STATUSES,
]);

/** Entry point of the VBA funnel (`metamask-money-vba-base`). */
const VBA_ENTRY_POINT = 'add_funds_bank_account';
/** Vendor allowed by the schema; the KYC controller itself reports `iron`. */
const VBA_ANALYTICS_VENDOR = 'moonpay';
/**
 * A transaction only exists for an approved autoramp, so the autoramp is
 * `ready` whenever this event fires.
 */
const VBA_AUTORAMP_STATUS = 'ready';
/**
 * Destination of an autoramp with no identifiable route: its cursor names
 * neither the route nor its fiat, and no market is selected. Every VBA
 * autoramp delivered mUSD on Monad (CAIP-2 `eip155:143`) before the cursor
 * carried the route.
 */
const LEGACY_VBA_DESTINATION = {
  currency_destination_symbol: 'mUSD',
  token_chain_id: 'eip155:143',
} as const;

interface AutorampCursorShape {
  sourceCurrency?: string;
  destination?: AutorampDestination;
  depositRailsSummary?: { currency?: string };
}

/**
 * Fiat of the route an autoramp belongs to: the route's stored source
 * currency, otherwise its deposit rails currency, otherwise the selected
 * market's currency. Used for both `currency_source` and the destination's
 * fiat fallback so the two cannot name different fiats.
 *
 * @param autoramp - Cursor of the autoramp the transaction belongs to.
 * @returns The route fiat code, when known.
 */
const resolveRouteFiat = (
  autoramp: AutorampCursorShape | undefined,
): string | undefined =>
  autoramp?.sourceCurrency ??
  autoramp?.depositRailsSummary?.currency ??
  readVbaMarket()?.currency;

/**
 * Analytics destination of an autoramp: the route it stores, otherwise the
 * default destination of its fiat, otherwise the selected market's default.
 * Only a transaction none of those identify reports the legacy mUSD pair, and
 * none of the fallbacks borrows the legacy chain for a token they do name.
 *
 * @param autoramp - Cursor of the autoramp the transaction belongs to.
 * @param fiatCode - Route fiat from {@link resolveRouteFiat}.
 * @returns The `currency_destination_symbol` and, when known, `token_chain_id`.
 */
const resolveAnalyticsDestination = (
  autoramp: AutorampCursorShape | undefined,
  fiatCode: string | undefined,
): AutorampAnalyticsDestination => {
  if (autoramp?.destination) {
    return getAutorampAnalyticsDestination(autoramp.destination);
  }
  if (!fiatCode) {
    return LEGACY_VBA_DESTINATION;
  }
  // Stored fiats are the market currencies; core's default still answers for
  // any code it does not know.
  return getAutorampAnalyticsDestination(
    getVbaAutorampDestination(fiatCode as VbaSourceCurrency),
  );
};

type AnalyticsStatus = 'pending' | 'completed' | 'failed';

interface KycSessionShape {
  finalStatus?: string;
}

interface BackgroundControllers {
  RampsController?: {
    autoramps?: (AutorampCursorShape & { id?: string })[];
  };
  KycController?: {
    vendor?: string | null;
    providerFlowStatus?: string;
    sessionStatus?: KycSessionShape | null;
  };
  GeolocationController?: {
    location?: string;
  };
}

export interface MoneyVbaTransactionUpdatedProperties extends JsonMap {
  status: AnalyticsStatus;
  transaction_status: string;
  previous_status?: string;
  transaction_id: string;
  autoramp_id: string;
  source_amount?: number;
  destination_amount?: number;
  seconds_since_created?: number;
  entry_point: string;
  kyc_status: string;
  autoramp_status: string;
  provider_flow_status: string;
  vendor: string;
  region: string;
  currency_source?: string;
  currency_destination_symbol: string;
  /** Absent when the destination's chain has no CAIP-2 id. */
  token_chain_id?: string;
}

const mapAnalyticsStatus = (rawStatus: string): AnalyticsStatus | undefined => {
  if (PENDING_TRANSACTION_STATUSES.has(rawStatus)) {
    return 'pending';
  }
  if (rawStatus === 'Completed') {
    return 'completed';
  }
  if (FAILED_TRANSACTION_STATUSES.has(rawStatus)) {
    return 'failed';
  }
  return undefined;
};

/**
 * Parses a vendor amount string. Returns undefined for a missing or
 * non-numeric amount so the property is omitted instead of sent as NaN.
 *
 * @param amount - Amount string from the transaction summary.
 * @returns The amount as a number, or undefined.
 */
const parseAmount = (amount: string | undefined): number | undefined => {
  if (amount === undefined || amount.trim() === '') {
    return undefined;
  }
  const parsed = Number(amount);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const secondsSinceCreated = (
  createdAt: string | undefined,
  now: number,
): number | undefined => {
  if (!createdAt) {
    return undefined;
  }
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) {
    return undefined;
  }
  return Math.max(0, Math.round((now - created) / 1000));
};

const KYC_STATUSES = new Set([
  'new',
  'pending',
  'approved',
  'rejected',
  'retry',
]);

/**
 * KYC status for analytics: the session's `finalStatus`, or `none` when there
 * is no session or the value is unknown. Mirrors `getKycAnalyticsStatus` from
 * `@metamask/kyc-controller`; use that once the package is installed.
 */
const resolveKycStatus = (
  session: KycSessionShape | null | undefined,
): string =>
  session?.finalStatus && KYC_STATUSES.has(session.finalStatus)
    ? session.finalStatus
    : 'none';

const readBackgroundControllers = (): BackgroundControllers | undefined => {
  try {
    const state = ReduxService.store.getState() as {
      engine?: { backgroundState?: BackgroundControllers };
    };
    return state.engine?.backgroundState;
  } catch {
    return undefined;
  }
};

/**
 * VBA properties read from state when the transaction event is emitted.
 * Screen name is omitted: this fires from the controller fetch, not from a
 * screen. This function supplies the destination; the constant entry point,
 * vendor and autoramp status are added by
 * {@link buildMoneyVbaTransactionUpdatedProperties}.
 *
 * @param autorampId - Autoramp whose transaction changed.
 * @param backgroundState - Engine background state, when the store is up.
 * @returns Properties to spread onto the analytics event.
 */
export function readVbaTransactionBaseProperties(
  autorampId: string,
  backgroundState: BackgroundControllers | undefined,
): Partial<
  Pick<
    MoneyVbaTransactionUpdatedProperties,
    | 'kyc_status'
    | 'provider_flow_status'
    | 'region'
    | 'currency_source'
    | 'currency_destination_symbol'
    | 'token_chain_id'
  >
> {
  if (!backgroundState) {
    return {};
  }

  const autoramp = backgroundState.RampsController?.autoramps?.find(
    (candidate) => candidate.id === autorampId,
  );
  const fiatCode = resolveRouteFiat(autoramp);
  const kyc = backgroundState.KycController;
  const region = toAnalyticsRegion(
    backgroundState.GeolocationController?.location,
  );

  return {
    ...(kyc
      ? {
          kyc_status: resolveKycStatus(kyc.sessionStatus),
          ...(kyc.providerFlowStatus
            ? { provider_flow_status: kyc.providerFlowStatus }
            : {}),
        }
      : {}),
    region,
    ...(fiatCode ? { currency_source: fiatCode } : {}),
    ...resolveAnalyticsDestination(autoramp, fiatCode),
  };
}

/**
 * Destination properties the event sends. A symbol with no chain is a
 * destination on a chain the CAIP-2 map does not name: the symbol stays and
 * the chain is omitted, never replaced with the legacy Monad one. A base with
 * no destination at all is the pre-cursor case and reports the legacy pair.
 *
 * @param base - VBA properties read from state.
 * @returns The destination properties to spread onto the event.
 */
const resolveEventDestination = (
  base: ReturnType<typeof readVbaTransactionBaseProperties>,
): AutorampAnalyticsDestination =>
  base.currency_destination_symbol === undefined
    ? LEGACY_VBA_DESTINATION
    : {
        currency_destination_symbol: base.currency_destination_symbol,
        token_chain_id: base.token_chain_id,
      };

/**
 * Maps one autoramp transaction change onto Money VBA Transaction Updated.
 *
 * @param payload - Controller event payload.
 * @param base - VBA properties already known at emission time.
 * @param now - Epoch ms used for `seconds_since_created`.
 * @returns Event properties, or null when the vendor status is outside the
 * schema. `previous_status` is absent for a new transaction and for a previous
 * status outside the schema.
 */
export function buildMoneyVbaTransactionUpdatedProperties(
  payload: AutorampTransactionStatusChangedPayload,
  base: ReturnType<typeof readVbaTransactionBaseProperties>,
  now: number,
): MoneyVbaTransactionUpdatedProperties | null {
  const { transaction, previousStatus, autorampId } = payload;
  const status = mapAnalyticsStatus(transaction.status);
  if (!status) {
    return null;
  }
  const seconds = secondsSinceCreated(transaction.createdAt, now);
  const sourceAmount = parseAmount(transaction.sourceAmount);
  const destinationAmount = parseAmount(transaction.destinationAmount);
  const destination = resolveEventDestination(base);

  return {
    entry_point: VBA_ENTRY_POINT,
    vendor: VBA_ANALYTICS_VENDOR,
    autoramp_status: VBA_AUTORAMP_STATUS,
    kyc_status: base.kyc_status ?? 'none',
    provider_flow_status: base.provider_flow_status ?? 'not_started',
    currency_destination_symbol: destination.currency_destination_symbol,
    ...(destination.token_chain_id === undefined
      ? {}
      : { token_chain_id: destination.token_chain_id }),
    region: base.region ?? ANALYTICS_REGION_UNKNOWN,
    ...(base.currency_source ? { currency_source: base.currency_source } : {}),
    status,
    transaction_status: transaction.status,
    ...(previousStatus !== undefined && TRANSACTION_STATUSES.has(previousStatus)
      ? { previous_status: previousStatus }
      : {}),
    transaction_id: transaction.id,
    autoramp_id: autorampId,
    ...(sourceAmount === undefined ? {} : { source_amount: sourceAmount }),
    ...(destinationAmount === undefined
      ? {}
      : { destination_amount: destinationAmount }),
    ...(seconds === undefined ? {} : { seconds_since_created: seconds }),
  };
}

/**
 * Tracks Money VBA Transaction Updated for one controller status change.
 *
 * @param payload - Autoramp transaction change from the controller.
 */
export function handleAutorampTransactionStatusChangedForMetrics(
  payload: AutorampTransactionStatusChangedPayload,
): void {
  try {
    const properties = buildMoneyVbaTransactionUpdatedProperties(
      payload,
      readVbaTransactionBaseProperties(
        payload.autorampId,
        readBackgroundControllers(),
      ),
      Date.now(),
    );
    if (!properties) {
      return;
    }
    analytics.trackEvent(
      AnalyticsEventBuilder.createEventBuilder(
        MetaMetricsEvents.MONEY_VBA_TRANSACTION_UPDATED,
      )
        .addProperties(properties)
        .build(),
    );
  } catch (error) {
    Logger.error(error as Error, {
      message: 'RampsController: Failed to track Money VBA Transaction Updated',
    });
  }
}
