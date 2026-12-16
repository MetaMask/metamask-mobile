import {
  autorampRouteMatches,
  buildAutorampRequest,
  getAutorampDepositRailReadiness,
  type AutorampDepositRailReadiness,
  type AutorampDestination,
} from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import { TraceName } from '../../../../../util/trace';
import type { VbaSourceCurrency } from '../../../../../util/region/getVbaSourceCurrency';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { buildVbaBaseProperties, trackVbaEvent } from './vbaAnalytics';
import {
  AccountCreateRegistrationError,
  getAccountCreateFiatFailureResult,
  getAccountCreateResultFromError,
  getAccountCreateResultFromResponse,
} from './accountCreateError';
import { endVbaCufChildTrace, startVbaCufChildTrace } from './vbaCufTrace';
import { VBA_CUF_END_REASON, type VbaCufEndReason } from './vbaCufTags';
import {
  getAutorampAnalyticsDestination,
  getVbaAutorampDestination,
} from './autorampDestination';
import { hasDestinationDelegation } from './autorampDelegation';

/** Analytics reasons for a create that failed or was not sent. */
const CREATE_FAILURE_REASON = {
  CREATE_FAILED: 'vba_create_failed',
  TOKEN_UNAVAILABLE: 'vba_token_unavailable',
} as const;

const trackAutorampCreateFailed = (
  sourceCurrency: VbaSourceCurrency,
  failureReason: (typeof CREATE_FAILURE_REASON)[keyof typeof CREATE_FAILURE_REASON] = CREATE_FAILURE_REASON.CREATE_FAILED,
) => {
  trackVbaEvent(MetaMetricsEvents.MONEY_VBA_AUTORAMP_CREATE_UPDATED, () => ({
    ...buildVbaBaseProperties({
      currencySource: sourceCurrency,
      failureReason,
    }),
    status: 'failed',
  }));
};

/**
 * `awaiting_provider`: KYC is approved, but the MoonPay customer or the
 * deposit rail for the requested fiat is not Active yet.
 * `terminal`: only Rejected or Cancelled autoramps, and no replacement asked.
 */
export type AutorampSetupOutcome =
  | 'ready'
  | 'waiting'
  | 'awaiting_provider'
  | 'failed'
  | 'terminal';

interface AutorampCursor {
  walletAddress: string;
  status: string;
  depositRailsSummary?: { currency?: string };
  /** Source fiat of the route, when the remote named it. */
  sourceCurrency?: string;
  /** Token and chain the autoramp delivers to, when the remote named them. */
  destination?: AutorampDestination;
}

/** Route a caller asks an autoramp to serve. An absent field matches anything. */
export interface AutorampRoute {
  sourceCurrency?: string;
  destination?: AutorampDestination;
}

/** Only `ready` means an autoramp exists, so every other outcome ends with a reason. */
const SETUP_END_REASON = {
  ready: undefined,
  waiting: VBA_CUF_END_REASON.KYC_PENDING,
  awaiting_provider: VBA_CUF_END_REASON.KYC_PENDING,
  terminal: VBA_CUF_END_REASON.KYC_REJECTED,
  failed: VBA_CUF_END_REASON.ERROR,
} as const satisfies Record<AutorampSetupOutcome, VbaCufEndReason | undefined>;

const setupByWallet = new Map<string, Promise<AutorampSetupOutcome>>();

/** Clears the in-flight setup guard between tests. */
export const resetAutorampSetupGuard = (): void => {
  setupByWallet.clear();
};

const isForWallet = (autoramp: AutorampCursor, walletAddress: string) =>
  autoramp.walletAddress.toLowerCase() === walletAddress.toLowerCase();

const isTerminal = (autoramp: AutorampCursor) =>
  autoramp.status === 'Rejected' || autoramp.status === 'Cancelled';

const isAccountCreateFailure = (autoramp: AutorampCursor) =>
  getAccountCreateFiatFailureResult(autoramp.status) !== null;

const knownCurrency = (autoramp: AutorampCursor): string | undefined =>
  autoramp.depositRailsSummary?.currency;

const routeCurrency = (autoramp: AutorampCursor): string | undefined =>
  autoramp.sourceCurrency ?? knownCurrency(autoramp);

/**
 * First autoramp for this wallet that is not Rejected or Cancelled and serves
 * the requested route. Core's `autorampRouteMatches` decides what serves it, so
 * a route stored before the cursor carried one still matches. An exact route
 * wins over an earlier autoramp whose route is only partly known, and an
 * autoramp with no route still matches when nothing else does, so a create that
 * has not received deposit rails is not repeated. With no route requested, the
 * first usable autoramp is returned.
 */
export const findUsableAutoramp = <T extends AutorampCursor>(
  autoramps: readonly T[],
  walletAddress: string,
  route?: AutorampRoute,
): T | undefined => {
  const usable = autoramps.filter(
    (autoramp) =>
      isForWallet(autoramp, walletAddress) &&
      !isTerminal(autoramp) &&
      !isAccountCreateFailure(autoramp),
  );
  if (!route?.sourceCurrency && !route?.destination) {
    return usable[0];
  }
  const matches = (autoramp: T) =>
    autorampRouteMatches(
      {
        // Core reads the route's fiat before the deposit-rail summary; resolving
        // it here keeps the mobile cursor's looser summary type out of core.
        sourceCurrency: routeCurrency(autoramp),
        destination: autoramp.destination,
      },
      route,
    );
  const hasKnownFiat = (autoramp: T) => Boolean(routeCurrency(autoramp));
  return (
    usable.find(
      (autoramp) =>
        hasKnownFiat(autoramp) &&
        autoramp.destination !== undefined &&
        matches(autoramp),
    ) ??
    usable.find((autoramp) => hasKnownFiat(autoramp) && matches(autoramp)) ??
    usable.find((autoramp) => !hasKnownFiat(autoramp) && matches(autoramp))
  );
};

const isTerminalForCurrency = (
  autoramp: AutorampCursor,
  walletAddress: string,
  sourceCurrency: string,
): boolean =>
  isForWallet(autoramp, walletAddress) &&
  isTerminal(autoramp) &&
  routeCurrency(autoramp) === sourceCurrency;

const readAutoramps = (): AutorampCursor[] =>
  Engine.context.RampsController.state?.autoramps ?? [];

const throwExistingAccountCreateFailure = (
  autoramps: readonly AutorampCursor[],
  walletAddress: string,
  sourceCurrency: VbaSourceCurrency,
): void => {
  const failedAutoramps = autoramps.filter(
    (autoramp) =>
      isForWallet(autoramp, walletAddress) && isAccountCreateFailure(autoramp),
  );
  const failedAutoramp = failedAutoramps.find(
    (autoramp) => routeCurrency(autoramp) === sourceCurrency,
  );
  const result = getAccountCreateFiatFailureResult(failedAutoramp?.status);
  if (result) {
    throw new AccountCreateRegistrationError(result);
  }
};

/**
 * Creates the fiat to destination autoramp and reports the call as
 * `Money VBA Autoramp Create Updated`. A failure is reported once, then thrown
 * as an account-creation error for the caller's existing handling.
 */
const createAutoramp = async (
  walletAddress: string,
  sourceCurrency: VbaSourceCurrency,
  destination: AutorampDestination,
): Promise<void> => {
  try {
    const response = await Engine.context.RampsController.createAutoramp(
      buildAutorampRequest(walletAddress, sourceCurrency, destination),
    );
    const result = getAccountCreateResultFromResponse(response);
    if (
      result?.kind === 'fiat' &&
      (result.status === 'AuthorizationFailed' ||
        result.status === 'RegistrationFailed')
    ) {
      trackAutorampCreateFailed(sourceCurrency);
      throw new AccountCreateRegistrationError(result);
    }
    trackVbaEvent(MetaMetricsEvents.MONEY_VBA_AUTORAMP_CREATE_UPDATED, () => ({
      ...buildVbaBaseProperties({ currencySource: sourceCurrency }),
      status: 'succeeded',
      autoramp_id: response.id,
      ...getAutorampAnalyticsDestination(destination),
    }));
  } catch (error) {
    if (error instanceof AccountCreateRegistrationError) {
      throw error;
    }
    const result = getAccountCreateResultFromError(error);
    trackAutorampCreateFailed(
      sourceCurrency,
      result.kind === 'unavailable'
        ? CREATE_FAILURE_REASON.TOKEN_UNAVAILABLE
        : CREATE_FAILURE_REASON.CREATE_FAILED,
    );
    throw new AccountCreateRegistrationError(result);
  }
};

const getRailReadiness = async (
  sourceCurrency: VbaSourceCurrency,
  destination: AutorampDestination,
): Promise<AutorampDepositRailReadiness> => {
  try {
    const abilities =
      await Engine.context.RampsController.refreshCustomerAbilities();
    return getAutorampDepositRailReadiness(
      abilities,
      sourceCurrency,
      destination,
    );
  } catch (error) {
    // Fail open: a closed rail still comes back from create as a 422.
    Logger.error(error as Error, {
      tags: { feature: 'vba-onboarding' },
      context: { name: 'getRailReadiness', data: { sourceCurrency } },
    });
    return 'active';
  }
};

/**
 * Creates the autoramp only once its deposit rail is Active, so MoonPay never
 * answers the create with a 422. A pending rail keeps the user waiting. A
 * customer whose destination the standing delegation does not cover, or who is
 * not offered it, fails without sending the create.
 */
const createAutorampWhenRailActive = async (
  walletAddress: string,
  sourceCurrency: VbaSourceCurrency,
  destination: AutorampDestination,
): Promise<AutorampSetupOutcome> => {
  const readiness = await getRailReadiness(sourceCurrency, destination);
  if (readiness === 'pending') {
    return 'awaiting_provider';
  }
  if (readiness === 'unavailable') {
    trackAutorampCreateFailed(
      sourceCurrency,
      CREATE_FAILURE_REASON.TOKEN_UNAVAILABLE,
    );
    throw new AccountCreateRegistrationError({ kind: 'unavailable' });
  }
  if (readiness === 'blocked') {
    // Reported and thrown like MoonPay's 422, without sending the create.
    trackAutorampCreateFailed(sourceCurrency);
    throw new AccountCreateRegistrationError({ kind: 'http', status: 422 });
  }
  // The standing delegation is signed for mUSD until TRAM-4578, so a create
  // for another token is reported as not sent instead of rejected by MoonPay.
  if (!hasDestinationDelegation(destination)) {
    trackAutorampCreateFailed(
      sourceCurrency,
      CREATE_FAILURE_REASON.TOKEN_UNAVAILABLE,
    );
    throw new AccountCreateRegistrationError({ kind: 'unavailable' });
  }
  await createAutoramp(walletAddress, sourceCurrency, destination);
  return 'ready';
};

/**
 * Whether account setup would stop because the market's destination is not
 * covered by the standing delegation, or is not offered to this customer.
 * Reports it like a create that was not sent, since the caller then skips
 * setup. A wallet that already has an autoramp is left to account details,
 * which handles Rejected, Cancelled and failed ones.
 */
export const isSetupUnavailable = async (
  walletAddress: string,
  sourceCurrency: VbaSourceCurrency,
  destination: AutorampDestination = getVbaAutorampDestination(sourceCurrency),
): Promise<boolean> => {
  if (
    readAutoramps().some((autoramp) => isForWallet(autoramp, walletAddress))
  ) {
    return false;
  }
  if (
    !hasDestinationDelegation(destination) ||
    (await getRailReadiness(sourceCurrency, destination)) === 'unavailable'
  ) {
    trackAutorampCreateFailed(
      sourceCurrency,
      CREATE_FAILURE_REASON.TOKEN_UNAVAILABLE,
    );
    return true;
  }
  return false;
};

const runSetup = async (
  walletAddress: string,
  sourceCurrency: VbaSourceCurrency,
  destination: AutorampDestination,
  replaceTerminal: boolean,
): Promise<AutorampSetupOutcome> => {
  const route: AutorampRoute = { sourceCurrency, destination };
  throwExistingAccountCreateFailure(
    readAutoramps(),
    walletAddress,
    sourceCurrency,
  );
  if (findUsableAutoramp(readAutoramps(), walletAddress, route)) {
    return 'ready';
  }

  const snapshot = await Engine.context.RampsController.hydrateVbaOnboarding({
    walletAddress,
    refreshKyc: false,
    refreshAutoramps: true,
    sourceCurrency,
    destination,
  });

  throwExistingAccountCreateFailure(
    readAutoramps(),
    walletAddress,
    sourceCurrency,
  );
  if (findUsableAutoramp(readAutoramps(), walletAddress, route)) {
    return 'ready';
  }

  // Hydrate reports ready when any fiat is usable. A different known route
  // does not satisfy this request, so create one for the requested currency.
  if (snapshot.autorampStatus === 'ready') {
    return await createAutorampWhenRailActive(
      walletAddress,
      sourceCurrency,
      destination,
    );
  }

  if (
    !replaceTerminal &&
    readAutoramps().some((autoramp) =>
      isTerminalForCurrency(autoramp, walletAddress, sourceCurrency),
    )
  ) {
    return 'terminal';
  }

  // IDOS is approved and MoonPay has not activated the customer yet.
  if (
    snapshot.autorampStatus === 'not_ready' &&
    snapshot.kycStatus === 'approved'
  ) {
    return 'awaiting_provider';
  }

  // KYC is still open, or another read is settling.
  if (
    snapshot.autorampStatus === 'not_ready' ||
    snapshot.autorampStatus === 'in_progress'
  ) {
    return 'waiting';
  }

  if (snapshot.autorampStatus === 'retryable_failure') {
    return 'failed';
  }

  if (snapshot.autorampStatus === 'needs_wallet_registration') {
    const registration = await (async () => {
      try {
        return await Engine.context.RampsController.registerMoneyAccountWallet({
          address: walletAddress,
        });
      } catch (error) {
        throw new AccountCreateRegistrationError(
          getAccountCreateResultFromError(error),
        );
      }
    })();
    if (registration.type === 'lookupUnavailable') {
      throw new AccountCreateRegistrationError(
        getAccountCreateResultFromError(registration.error),
      );
    }
  } else if (snapshot.autorampStatus !== 'needs_source_currency') {
    return 'waiting';
  }

  throwExistingAccountCreateFailure(
    readAutoramps(),
    walletAddress,
    sourceCurrency,
  );
  if (findUsableAutoramp(readAutoramps(), walletAddress, route)) {
    return 'ready';
  }

  return await createAutorampWhenRailActive(
    walletAddress,
    sourceCurrency,
    destination,
  );
};

/**
 * Registers the wallet when needed, then creates the fiat to destination
 * autoramp. Overlapping calls for the same wallet, currency and destination
 * share one run. Rejected or Cancelled autoramps are only replaced when
 * `replaceTerminal` is set (Retry).
 */
export const ensureAutoramp = (
  walletAddress: string,
  sourceCurrency: VbaSourceCurrency,
  {
    destination = getVbaAutorampDestination(sourceCurrency),
    replaceTerminal = false,
  }: { destination?: AutorampDestination; replaceTerminal?: boolean } = {},
): Promise<AutorampSetupOutcome> => {
  const key = `${walletAddress.toLowerCase()}:${sourceCurrency}:${
    destination.token
  }:${destination.blockchain}`;
  const inFlight = setupByWallet.get(key);
  if (inFlight) {
    return inFlight;
  }

  const setupTraceId = startVbaCufChildTrace(TraceName.VbaAutorampSetup);
  const run = runSetup(
    walletAddress,
    sourceCurrency,
    destination,
    replaceTerminal,
  )
    .then((outcome) => {
      endVbaCufChildTrace(
        setupTraceId,
        outcome === 'ready',
        SETUP_END_REASON[outcome],
      );
      return outcome;
    })
    .catch((error: unknown) => {
      endVbaCufChildTrace(setupTraceId, false, VBA_CUF_END_REASON.ERROR);
      if (error instanceof AccountCreateRegistrationError) {
        throw error;
      }
      Logger.error(error as Error, {
        tags: { feature: 'vba-onboarding' },
        context: { name: 'ensureAutoramp', data: { sourceCurrency } },
      });
      return 'failed' as const;
    })
    .finally(() => {
      if (setupByWallet.get(key) === run) {
        setupByWallet.delete(key);
      }
    });

  setupByWallet.set(key, run);
  return run;
};
