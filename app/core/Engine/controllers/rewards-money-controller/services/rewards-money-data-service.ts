import type { Messenger } from '@metamask/messenger';
import type { AuthenticationController } from '@metamask/profile-sync-controller';
import { getVersion } from 'react-native-device-info';
import type {
  CardEarningsSummaryDto,
  ClaimDto,
  ClaimHistoryPageDto,
  ClaimInitiateDto,
  ClaimProofRequiredDto,
  CardLedgerPage,
  CardSummaryResponse,
  ClaimRouteSlug,
  InitiateClaimBody,
  InitiateClaimResult,
  CommissionsPageDto,
  EarningOriginType,
  EarningsLedgerPageDto,
  EarningsSummaryDto,
  EarningsSummaryQuery,
  OwnReferralCodesDto,
  RebateQuoteBody,
  RebateQuoteResponse,
  ReferralFunnelDto,
  ReferralMeDto,
  ReferrerOriginType,
  RegisterRefereeDto,
  TaxAnswerResultDto,
  TaxFormTokenDto,
  TaxMeDto,
} from '../types';
import {
  canChangeRewardsMoneyEnvUrl,
  getDefaultRewardsMoneyApiBaseUrlForMetaMaskEnv,
} from '../utils/rewards-money-api-url';
import Logger from '../../../../../util/Logger';

const SERVICE_NAME = 'RewardsMoneyDataService';

/** Default timeout for all Rewards Money API requests. */
const DEFAULT_REQUEST_TIMEOUT_MS = 10000;

/** The ledger page size the client asks for. */
export const EARNINGS_LEDGER_PAGE_SIZE = 20;

/** The server clamps `limit` to 1..100; 20 matches the ledger's page size. */
export const CLAIM_HISTORY_PAGE_SIZE = 20;

/** The server clamps `limit` to 1..100; 20 matches the ledger's page size. */
export const COMMISSIONS_PAGE_SIZE = 20;

/**
 * The Rewards Money API rejected the Hydra bearer token, or none was
 * available. Distinct from a transport failure so the UI can prompt a sign-in
 * rather than a retry.
 */
export class RewardsMoneyAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RewardsMoneyAuthorizationError';
  }
}

/**
 * Why `POST /earnings/rebate/quote` did not return a quote. A 200 whose
 * `reason` is set is not this: that quote is the answer, and the screen
 * shows no row. These are the responses the screen has to tell apart.
 */
export type RewardsMoneyRebateQuoteFailure =
  | 'INVALID_REQUEST'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'FAILED';

/**
 * A rebate quote the server refused. `failure` is the status the confirmation
 * screen branches on; `detail` is the server's message when it sent one.
 * A `401` is {@link RewardsMoneyAuthorizationError} and is not retried.
 *
 * A `503` is `failure: 'UNAVAILABLE'`: the server is unavailable. That covers
 * a busy pod (`reason: 'SERVER_BUSY'`, message `Server busy, retry shortly`,
 * `Retry-After: 2`) and token verification down
 * (`reason: 'JWKS_UNAVAILABLE'`). Both are handled the same way. A `429` is
 * `failure: 'RATE_LIMITED'`: the profile spent the read budget it shares with
 * the Earnings reads, 60 requests per 30 seconds. `retryAfterSeconds` is the
 * `Retry-After` header when the refusal carried one, and `undefined` when the
 * header is missing. There is no default.
 */
export class RewardsMoneyRebateQuoteError extends Error {
  readonly status: number;

  readonly failure: RewardsMoneyRebateQuoteFailure;

  /** Nest `message`, or `reason` when that is all the body carries. */
  readonly detail: string | undefined;

  /**
   * Seconds from a `Retry-After` header, when the refusal carried one.
   * `undefined` when the header is missing. There is no default.
   */
  readonly retryAfterSeconds: number | undefined;

  constructor(
    status: number,
    failure: RewardsMoneyRebateQuoteFailure,
    detail?: string,
    retryAfterSeconds?: number,
  ) {
    super(
      detail && detail.length > 0
        ? detail
        : `Get rebate quote failed: ${status}`,
    );
    this.name = 'RewardsMoneyRebateQuoteError';
    this.status = status;
    this.failure = failure;
    this.detail = detail;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * A non-OK Rewards Money response whose status and body the caller has to act
 * on. Register refuses a referee with a 403 or 409 that carries the product
 * reason, so the status cannot be flattened into a generic Error.
 */
/**
 * A claim route refused the request. `reason` is the server's refusal code
 * (`BELOW_MINIMUM`, `UNDER_REVIEW`, and the rest). A `428` is not this: the
 * proof challenge is returned from `initiateClaim`.
 */
export class RewardsMoneyClaimRefusalError extends Error {
  readonly status: number;

  readonly reason: string;

  /** Seconds from a `Retry-After` header, when the refusal carried one. */
  readonly retryAfterSeconds: number | undefined;

  constructor(status: number, reason: string, retryAfterSeconds?: number) {
    super(reason);
    this.name = 'RewardsMoneyClaimRefusalError';
    this.status = status;
    this.reason = reason;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class RewardsMoneyHttpError extends Error {
  readonly status: number;

  readonly bodyText: string | undefined;

  /** Seconds from a `Retry-After` header, when the refusal carried one. */
  readonly retryAfterSeconds: number | undefined;

  /**
   * True when this refusal is the answer to the service's own busy retry, so
   * callers must not ask again.
   */
  readonly alreadyRetried: boolean;

  constructor(
    message: string,
    status: number,
    bodyText?: string,
    retryAfterSeconds?: number,
    alreadyRetried = false,
  ) {
    super(message);
    this.name = 'RewardsMoneyHttpError';
    this.status = status;
    this.bodyText = bodyText;
    this.retryAfterSeconds = retryAfterSeconds;
    this.alreadyRetried = alreadyRetried;
  }
}

/**
 * A tax route refused the request. `code` is Nest's `message`
 * (`ANSWER_ON_FILE`, `SERVER_BUSY`, and the rest). Provider 503s leave
 * `retryAfterSeconds` unset: that header is not a retry signal for them.
 */
export class RewardsMoneyTaxError extends Error {
  readonly status: number;

  readonly code: string;

  readonly retryAfterSeconds: number | undefined;

  constructor(status: number, code: string, retryAfterSeconds?: number) {
    super(`Tax request failed: ${status} ${code}`);
    this.name = 'RewardsMoneyTaxError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Tax error codes live in Nest's `message`. A body that is not JSON, or a
 * message that is not a string, is `UNKNOWN`.
 */
export function taxErrorCode(bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as { message?: unknown };
    if (typeof parsed.message === 'string' && parsed.message.length > 0) {
      return parsed.message;
    }
  } catch {
    // A non-JSON body still refuses the call; the toast stays generic.
  }
  return 'UNKNOWN';
}

// ─── Action types ─────────────────────────────────────────────────────────────

export interface RewardsMoneyDataServiceGetReferralMeAction {
  type: `${typeof SERVICE_NAME}:getReferralMe`;
  handler: RewardsMoneyDataService['getReferralMe'];
}

export interface RewardsMoneyDataServiceGetReferralFunnelAction {
  type: `${typeof SERVICE_NAME}:getReferralFunnel`;
  handler: RewardsMoneyDataService['getReferralFunnel'];
}

export interface RewardsMoneyDataServiceGetReferralCodesAction {
  type: `${typeof SERVICE_NAME}:getReferralCodes`;
  handler: RewardsMoneyDataService['getReferralCodes'];
}

export interface RewardsMoneyDataServiceValidateReferralCodeAction {
  type: `${typeof SERVICE_NAME}:validateReferralCode`;
  handler: RewardsMoneyDataService['validateReferralCode'];
}

export interface RewardsMoneyDataServiceRegisterRefereeAction {
  type: `${typeof SERVICE_NAME}:registerReferee`;
  handler: RewardsMoneyDataService['registerReferee'];
}

export interface RewardsMoneyDataServiceGetEarningsSummaryAction {
  type: `${typeof SERVICE_NAME}:getEarningsSummary`;
  handler: RewardsMoneyDataService['getEarningsSummary'];
}

export interface RewardsMoneyDataServiceGetCardEarningsSummaryAction {
  type: `${typeof SERVICE_NAME}:getCardEarningsSummary`;
  handler: RewardsMoneyDataService['getCardEarningsSummary'];
}

export interface RewardsMoneyDataServiceGetEarningsLedgerAction {
  type: `${typeof SERVICE_NAME}:getEarningsLedger`;
  handler: RewardsMoneyDataService['getEarningsLedger'];
}

export interface RewardsMoneyDataServiceGetCardSummaryAction {
  type: `${typeof SERVICE_NAME}:getCardSummary`;
  handler: RewardsMoneyDataService['getCardSummary'];
}

export interface RewardsMoneyDataServiceGetCardLedgerAction {
  type: `${typeof SERVICE_NAME}:getCardLedger`;
  handler: RewardsMoneyDataService['getCardLedger'];
}

export interface RewardsMoneyDataServiceGetCardClaimHistoryAction {
  type: `${typeof SERVICE_NAME}:getCardClaimHistory`;
  handler: RewardsMoneyDataService['getCardClaimHistory'];
}

export interface RewardsMoneyDataServiceGetCardClaimAction {
  type: `${typeof SERVICE_NAME}:getCardClaim`;
  handler: RewardsMoneyDataService['getCardClaim'];
}

export interface RewardsMoneyDataServiceGetClaimHistoryAction {
  type: `${typeof SERVICE_NAME}:getClaimHistory`;
  handler: RewardsMoneyDataService['getClaimHistory'];
}

export interface RewardsMoneyDataServiceGetCommissionsAction {
  type: `${typeof SERVICE_NAME}:getCommissions`;
  handler: RewardsMoneyDataService['getCommissions'];
}

export interface RewardsMoneyDataServiceGetClaimByIdAction {
  type: `${typeof SERVICE_NAME}:getClaimById`;
  handler: RewardsMoneyDataService['getClaimById'];
}

export interface RewardsMoneyDataServiceGetRebateQuoteAction {
  type: `${typeof SERVICE_NAME}:getRebateQuote`;
  handler: RewardsMoneyDataService['getRebateQuote'];
}

export interface RewardsMoneyDataServiceInitiateClaimAction {
  type: `${typeof SERVICE_NAME}:initiateClaim`;
  handler: RewardsMoneyDataService['initiateClaim'];
}

export interface RewardsMoneyDataServiceGetTaxMeAction {
  type: `${typeof SERVICE_NAME}:getTaxMe`;
  handler: RewardsMoneyDataService['getTaxMe'];
}

export interface RewardsMoneyDataServiceSubmitTaxAttestationAction {
  type: `${typeof SERVICE_NAME}:submitTaxAttestation`;
  handler: RewardsMoneyDataService['submitTaxAttestation'];
}

export interface RewardsMoneyDataServiceSubmitTaxUsActivityAction {
  type: `${typeof SERVICE_NAME}:submitTaxUsActivity`;
  handler: RewardsMoneyDataService['submitTaxUsActivity'];
}

export interface RewardsMoneyDataServiceMintTaxFormTokenAction {
  type: `${typeof SERVICE_NAME}:mintTaxFormToken`;
  handler: RewardsMoneyDataService['mintTaxFormToken'];
}

export interface RewardsMoneyDataServiceGetRewardsMoneyEnvUrlAction {
  type: `${typeof SERVICE_NAME}:getRewardsMoneyEnvUrl`;
  handler: RewardsMoneyDataService['getRewardsMoneyEnvUrl'];
}

export interface RewardsMoneyDataServiceCanChangeRewardsMoneyEnvUrlAction {
  type: `${typeof SERVICE_NAME}:canChangeRewardsMoneyEnvUrl`;
  handler: RewardsMoneyDataService['canChangeRewardsMoneyEnvUrl'];
}

export interface RewardsMoneyDataServiceSetRewardsMoneyEnvUrlAction {
  type: `${typeof SERVICE_NAME}:setRewardsMoneyEnvUrl`;
  handler: RewardsMoneyDataService['setRewardsMoneyEnvUrl'];
}

export interface RewardsMoneyDataServiceGetDefaultRewardsMoneyEnvUrlAction {
  type: `${typeof SERVICE_NAME}:getDefaultRewardsMoneyEnvUrl`;
  handler: RewardsMoneyDataService['getDefaultRewardsMoneyEnvUrl'];
}

export type RewardsMoneyDataServiceActions =
  | RewardsMoneyDataServiceGetReferralMeAction
  | RewardsMoneyDataServiceGetReferralFunnelAction
  | RewardsMoneyDataServiceGetReferralCodesAction
  | RewardsMoneyDataServiceValidateReferralCodeAction
  | RewardsMoneyDataServiceRegisterRefereeAction
  | RewardsMoneyDataServiceGetEarningsSummaryAction
  | RewardsMoneyDataServiceGetCardEarningsSummaryAction
  | RewardsMoneyDataServiceGetEarningsLedgerAction
  | RewardsMoneyDataServiceGetCardSummaryAction
  | RewardsMoneyDataServiceGetCardLedgerAction
  | RewardsMoneyDataServiceGetCardClaimHistoryAction
  | RewardsMoneyDataServiceGetCardClaimAction
  | RewardsMoneyDataServiceGetClaimHistoryAction
  | RewardsMoneyDataServiceGetCommissionsAction
  | RewardsMoneyDataServiceGetClaimByIdAction
  | RewardsMoneyDataServiceGetRebateQuoteAction
  | RewardsMoneyDataServiceInitiateClaimAction
  | RewardsMoneyDataServiceGetTaxMeAction
  | RewardsMoneyDataServiceSubmitTaxAttestationAction
  | RewardsMoneyDataServiceSubmitTaxUsActivityAction
  | RewardsMoneyDataServiceMintTaxFormTokenAction
  | RewardsMoneyDataServiceGetRewardsMoneyEnvUrlAction
  | RewardsMoneyDataServiceCanChangeRewardsMoneyEnvUrlAction
  | RewardsMoneyDataServiceSetRewardsMoneyEnvUrlAction
  | RewardsMoneyDataServiceGetDefaultRewardsMoneyEnvUrlAction;

type AllowedActions =
  AuthenticationController.AuthenticationControllerGetBearerTokenAction;

export type RewardsMoneyDataServiceMessenger = Messenger<
  typeof SERVICE_NAME,
  RewardsMoneyDataServiceActions | AllowedActions,
  never
>;

/**
 * `Retry-After` is delta-seconds on the claim routes. An HTTP-date is accepted
 * too, so a header in the other form still holds the button.
 */
function retryAfterSeconds(header: string | null): number | undefined {
  if (!header) {
    return undefined;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.max(1, Math.ceil(seconds));
  }
  const at = Date.parse(header);
  if (Number.isNaN(at)) {
    return undefined;
  }
  return Math.max(1, Math.ceil((at - Date.now()) / 1000));
}

function claimRefusalReason(bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as {
      reason?: unknown;
      message?: unknown;
    };
    if (typeof parsed.reason === 'string' && parsed.reason.length > 0) {
      return parsed.reason;
    }
    if (typeof parsed.message === 'string' && parsed.message.length > 0) {
      return parsed.message;
    }
  } catch {
    // A non-JSON body still refuses the claim; the toast stays generic.
  }
  return 'UNKNOWN';
}

/**
 * A claim body the caller has to parse. A malformed payload becomes a
 * refusal, so a bad 428 or a bad voucher never surfaces as a raw parse error.
 */
function parseClaimJson<T>(bodyText: string, status: number): T {
  try {
    return JSON.parse(bodyText) as T;
  } catch {
    throw new RewardsMoneyClaimRefusalError(status, 'UNKNOWN');
  }
}

function parseTaxJson<T>(bodyText: string, status: number): T {
  try {
    return JSON.parse(bodyText) as T;
  } catch {
    throw new RewardsMoneyTaxError(status, 'UNKNOWN');
  }
}

/**
 * Strips trailing slashes without a regex. `/\/+$/` backtracks super-linearly
 * on a long run of slashes; a scan from the end is linear.
 */
function trimTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') {
    end -= 1;
  }
  return url.slice(0, end);
}

/**
 * A `503` or `429` whose `Retry-After` is at most this is waited out once. A
 * busy pod sends 2. A statement timeout sends 30, and a JWKS outage can send
 * up to 30. Both are left to the caller.
 */
const BUSY_READ_RETRY_MAX_SECONDS = 5;

/** Jitter for a `429`, and the least for a `503` or a missing `Retry-After`. */
const BUSY_RETRY_JITTER_MS = 1000;

/** 0..maxMs inclusive. Jitter only, not a secret. */
function busyRetryJitterMs(maxMs: number): number {
  const values = new Uint32Array(1);
  globalThis.crypto.getRandomValues(values);
  return values[0] % (maxMs + 1);
}

/**
 * Wait for a busy refusal: the `Retry-After` plus jitter. A `503` shed hits
 * many users at once, so its jitter is up to the `Retry-After` again (at
 * least 1 second) to spread the wave. A `429` budget is per profile, so its
 * jitter stays at up to 1 second. `undefined` means the header was missing:
 * up to 1 second alone, so a registration the server shed with no
 * `Retry-After` still waits before its one retry.
 */
export function busyRetryDelayMs(
  waitSeconds: number | undefined,
  status: number,
): number {
  const baseMs = waitSeconds === undefined ? 0 : waitSeconds * 1000;
  const maxJitterMs =
    status === 503
      ? Math.max(baseMs, BUSY_RETRY_JITTER_MS)
      : BUSY_RETRY_JITTER_MS;
  return baseMs + busyRetryJitterMs(maxJitterMs);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * A `503` or `429` with `Retry-After` of {@link BUSY_READ_RETRY_MAX_SECONDS}
 * or less. Anything longer, or a missing header, is not retried here.
 */
function shortBusyRetrySeconds(response: Response): number | undefined {
  if (response.ok || (response.status !== 503 && response.status !== 429)) {
    return undefined;
  }
  const waitSeconds = retryAfterSeconds(
    response.headers?.get('retry-after') ?? null,
  );
  if (waitSeconds === undefined || waitSeconds > BUSY_READ_RETRY_MAX_SECONDS) {
    return undefined;
  }
  return waitSeconds;
}

function isServerBusyBody(bodyText: string | undefined): boolean {
  if (!bodyText) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(bodyText);
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      'reason' in parsed &&
      parsed.reason === 'SERVER_BUSY'
    );
  } catch {
    return false;
  }
}

async function readBodyText(response: Response): Promise<string | undefined> {
  try {
    return await response.text();
  } catch {
    return undefined;
  }
}

/**
 * The quote failures a confirmation screen branches on. Anything else,
 * including a 500, stays `FAILED` so a shed is not reported as a validation
 * error.
 */
function rebateQuoteFailure(status: number): RewardsMoneyRebateQuoteFailure {
  if (status === 400) {
    return 'INVALID_REQUEST';
  }
  if (status === 429) {
    return 'RATE_LIMITED';
  }
  if (status === 503) {
    return 'UNAVAILABLE';
  }
  return 'FAILED';
}

/**
 * Whether a `200` body has the fields a confirmation screen reads. A cheap
 * shape check, so an unexpected body is a `FAILED` quote rather than a row
 * showing `undefined`.
 */
function isRebateQuoteResponse(value: unknown): value is RebateQuoteResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const quote = value as Record<string, unknown>;
  return (
    typeof quote.product === 'string' &&
    typeof quote.eligible === 'boolean' &&
    typeof quote.rebateBips === 'number' &&
    Number.isFinite(quote.rebateBips) &&
    (quote.reason === null || typeof quote.reason === 'string')
  );
}

/**
 * Nest sends `message` as a string or a list. A rate limit sends `reason`
 * beside that message. A body that is not JSON still leaves the status.
 */
function rebateQuoteDetail(bodyText: string): string | undefined {
  if (bodyText.length === 0) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(bodyText) as {
      message?: unknown;
      reason?: unknown;
    };
    if (typeof parsed.message === 'string' && parsed.message.length > 0) {
      return parsed.message;
    }
    if (Array.isArray(parsed.message)) {
      const messages = parsed.message.filter(
        (item): item is string => typeof item === 'string' && item.length > 0,
      );
      if (messages.length > 0) {
        return messages.join('; ');
      }
    }
    if (typeof parsed.reason === 'string' && parsed.reason.length > 0) {
      return parsed.reason;
    }
  } catch {
    // A non-JSON body still classifies by status.
  }
  return undefined;
}

/**
 * Data service for the Rewards Money consumer API.
 *
 * Auth is a Hydra `Authorization: Bearer` token whose `sub` is the profile id.
 * This is deliberately NOT the rewards subscription-token vault.
 */
export class RewardsMoneyDataService {
  readonly name: typeof SERVICE_NAME = SERVICE_NAME;

  readonly state: null = null;

  readonly #messenger: RewardsMoneyDataServiceMessenger;

  readonly #fetch: typeof fetch;

  readonly #locale: string;

  readonly #appType: 'mobile' | 'extension';

  readonly #getBearerToken: () => Promise<string | undefined>;

  #rewardsMoneyApiUrl: string | null = null;

  /** Answers to a busy retry. Their errors carry `alreadyRetried`. */
  readonly #retriedResponses = new WeakSet<Response>();

  constructor({
    messenger,
    fetch: fetchFunction,
    getBearerToken,
    appType = 'mobile',
    locale = 'en-US',
  }: {
    messenger: RewardsMoneyDataServiceMessenger;
    fetch: typeof fetch;
    getBearerToken: () => Promise<string | undefined>;
    appType?: 'mobile' | 'extension';
    locale?: string;
  }) {
    this.#messenger = messenger;
    this.#fetch = fetchFunction;
    this.#getBearerToken = getBearerToken;
    this.#appType = appType;
    this.#locale = locale;

    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getReferralMe`,
      this.getReferralMe.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getReferralFunnel`,
      this.getReferralFunnel.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getReferralCodes`,
      this.getReferralCodes.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:validateReferralCode`,
      this.validateReferralCode.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:registerReferee`,
      this.registerReferee.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getEarningsSummary`,
      this.getEarningsSummary.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getCardEarningsSummary`,
      this.getCardEarningsSummary.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getEarningsLedger`,
      this.getEarningsLedger.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getCardSummary`,
      this.getCardSummary.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getCardLedger`,
      this.getCardLedger.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getCardClaimHistory`,
      this.getCardClaimHistory.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getCardClaim`,
      this.getCardClaim.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getClaimHistory`,
      this.getClaimHistory.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getCommissions`,
      this.getCommissions.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getClaimById`,
      this.getClaimById.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getRebateQuote`,
      this.getRebateQuote.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:initiateClaim`,
      this.initiateClaim.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getTaxMe`,
      this.getTaxMe.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:submitTaxAttestation`,
      this.submitTaxAttestation.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:submitTaxUsActivity`,
      this.submitTaxUsActivity.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:mintTaxFormToken`,
      this.mintTaxFormToken.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getRewardsMoneyEnvUrl`,
      this.getRewardsMoneyEnvUrl.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:canChangeRewardsMoneyEnvUrl`,
      this.canChangeRewardsMoneyEnvUrl.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:setRewardsMoneyEnvUrl`,
      this.setRewardsMoneyEnvUrl.bind(this),
    );
    this.#messenger.registerActionHandler(
      `${SERVICE_NAME}:getDefaultRewardsMoneyEnvUrl`,
      this.getDefaultRewardsMoneyEnvUrl.bind(this),
    );
  }

  getRewardsMoneyEnvUrl(): string {
    const [defaultUrl, canChange] =
      getDefaultRewardsMoneyApiBaseUrlForMetaMaskEnv(
        process.env.METAMASK_ENVIRONMENT,
      );
    if (!canChange) {
      return defaultUrl;
    }
    return this.#rewardsMoneyApiUrl ?? defaultUrl;
  }

  canChangeRewardsMoneyEnvUrl(): boolean {
    const [defaultUrl] = getDefaultRewardsMoneyApiBaseUrlForMetaMaskEnv(
      process.env.METAMASK_ENVIRONMENT,
    );
    return canChangeRewardsMoneyEnvUrl(defaultUrl);
  }

  setRewardsMoneyEnvUrl(url: string): void {
    if (this.canChangeRewardsMoneyEnvUrl()) {
      this.#rewardsMoneyApiUrl = url;
      Logger.log(`RewardsMoneyDataService: env switched to ${url}`);
    } else {
      this.#rewardsMoneyApiUrl = null;
    }
  }

  getDefaultRewardsMoneyEnvUrl(): string {
    const [defaultUrl] = getDefaultRewardsMoneyApiBaseUrlForMetaMaskEnv(
      process.env.METAMASK_ENVIRONMENT,
    );
    return defaultUrl;
  }

  /**
   * Loads the signed-in profile's referral persona.
   *
   * @returns The referral-me payload.
   */
  async getReferralMe(): Promise<ReferralMeDto> {
    const response = await this.#read('/referral/me');

    if (!response.ok) {
      return this.#throwHttp(response, 'Get referral me failed');
    }

    return (await response.json()) as ReferralMeDto;
  }

  async getReferralFunnel(): Promise<ReferralFunnelDto> {
    const response = await this.#read('/referral/me/funnel');

    if (!response.ok) {
      return this.#throwHttp(response, 'Get referral funnel failed');
    }

    return (await response.json()) as ReferralFunnelDto;
  }

  async getReferralCodes(): Promise<OwnReferralCodesDto> {
    const response = await this.#read('/referral/me/referral-code');

    if (!response.ok) {
      return this.#throwHttp(response, 'Get referral codes failed');
    }

    return (await response.json()) as OwnReferralCodesDto;
  }

  /**
   * Public code check — never attaches Authorization. A short `503` or `429`
   * is waited out once, like the other reads.
   */
  async validateReferralCode(code: string): Promise<{ success: boolean }> {
    const params = new URLSearchParams();
    params.append('code', code);

    const response = await this.#requestOnce(() =>
      this.#makeRequest(
        `/referral/validate?${params.toString()}`,
        { method: 'GET' },
        DEFAULT_REQUEST_TIMEOUT_MS,
        false,
      ),
    );

    if (!response.ok) {
      let bodyText: string | undefined;
      try {
        bodyText = await response.text();
      } catch {
        bodyText = undefined;
      }
      throw new RewardsMoneyHttpError(
        `Validate referral code failed: ${response.status}`,
        response.status,
        bodyText,
        retryAfterSeconds(response.headers?.get('retry-after') ?? null),
      );
    }

    return (await response.json()) as { success: boolean };
  }

  /**
   * Enrols the session profile under a referrer's code. The server identifies
   * the referee from the bearer token, so the body carries the code alone.
   */
  async registerReferee(params: RegisterRefereeDto): Promise<void> {
    const send = () =>
      this.#makeRequest('/wr/referral/referee', {
        method: 'POST',
        body: JSON.stringify({ code: params.code }),
      });
    let response = await send();

    // The server sheds this before any write. One retry cannot double-enrol.
    // 409 and 428 are left to the caller.
    if (response.status === 503) {
      const bodyText = await readBodyText(response);
      const waitSeconds = retryAfterSeconds(
        response.headers?.get('retry-after') ?? null,
      );
      const withinCap =
        waitSeconds === undefined || waitSeconds <= BUSY_READ_RETRY_MAX_SECONDS;
      if (isServerBusyBody(bodyText) && withinCap) {
        await delay(busyRetryDelayMs(waitSeconds, response.status));
        response = await send();
      } else {
        throw new RewardsMoneyHttpError(
          `Register referee failed: ${response.status}`,
          response.status,
          bodyText,
          waitSeconds,
        );
      }
    }

    if (!response.ok) {
      let bodyText: string | undefined;
      try {
        bodyText = await response.text();
      } catch {
        bodyText = undefined;
      }
      throw new RewardsMoneyHttpError(
        `Register referee failed: ${response.status}`,
        response.status,
        bodyText,
        retryAfterSeconds(response.headers?.get('retry-after') ?? null),
      );
    }
  }

  async getEarningsSummary(
    originTypes?: EarningOriginType[],
    request?: EarningsSummaryQuery,
  ): Promise<EarningsSummaryDto> {
    const query = buildEarningsSummaryQuery(originTypes, request);
    const response = await this.#read(`/earnings/summary${query}`);

    if (!response.ok) {
      return this.#throwHttp(response, 'Get earnings summary failed');
    }

    return (await response.json()) as EarningsSummaryDto;
  }

  async getCardEarningsSummary(): Promise<CardEarningsSummaryDto> {
    const response = await this.#read('/earnings/card/summary');

    if (!response.ok) {
      return this.#throwHttp(response, 'Get card earnings summary failed');
    }

    return (await response.json()) as CardEarningsSummaryDto;
  }

  async getEarningsLedger(
    originTypes?: EarningOriginType[],
    cursor?: string | null,
    limit: number = EARNINGS_LEDGER_PAGE_SIZE,
    includeClaims: boolean = true,
  ): Promise<EarningsLedgerPageDto> {
    const params = new URLSearchParams();
    params.append('limit', String(limit));
    // Not encoded in the cursor — must be sent on every page of a walk.
    params.append('include_claims', includeClaims ? 'true' : 'false');

    // The cursor stamps `earning_origin_type` and the server 400s when the
    // request's filter does not match, so the filter is resent on every page.
    for (const originType of originTypes ?? []) {
      params.append('earning_origin_type', originType);
    }

    if (cursor) {
      params.append('cursor', cursor);
    }

    const response = await this.#read(`/earnings/ledger?${params.toString()}`);

    if (!response.ok) {
      return this.#throwHttp(response, 'Get earnings ledger failed');
    }

    return (await response.json()) as EarningsLedgerPageDto;
  }

  async getCardSummary(): Promise<CardSummaryResponse> {
    const response = await this.#read('/earnings/card/summary');
    if (!response.ok) {
      return this.#throwHttp(response, 'Get card summary failed');
    }
    return (await response.json()) as CardSummaryResponse;
  }

  async getCardLedger(
    cursor?: string | null,
    limit: number = EARNINGS_LEDGER_PAGE_SIZE,
  ): Promise<CardLedgerPage> {
    const params = new URLSearchParams();
    params.append('limit', String(limit));
    if (cursor) {
      params.append('cursor', cursor);
    }
    const response = await this.#read(
      `/earnings/card/ledger?${params.toString()}`,
    );
    if (!response.ok) {
      return this.#throwHttp(response, 'Get card ledger failed');
    }
    return (await response.json()) as CardLedgerPage;
  }

  async getCardClaimHistory(
    cursor?: string | null,
    limit: number = CLAIM_HISTORY_PAGE_SIZE,
  ): Promise<ClaimHistoryPageDto> {
    const params = new URLSearchParams();
    params.append('limit', String(limit));
    if (cursor) {
      params.append('cursor', cursor);
    }
    const response = await this.#read(
      `/earnings/card/claim/me?${params.toString()}`,
    );
    if (!response.ok) {
      return this.#throwHttp(response, 'Get card claim history failed');
    }
    return (await response.json()) as ClaimHistoryPageDto;
  }

  async getCardClaim(id: string): Promise<ClaimDto> {
    const response = await this.#read(
      `/earnings/card/claim/${encodeURIComponent(id)}`,
    );
    if (!response.ok) {
      return this.#throwHttp(response, 'Get card claim failed');
    }
    return (await response.json()) as ClaimDto;
  }

  async getCommissions(
    originType?: ReferrerOriginType,
    cursor?: string | null,
    limit: number = COMMISSIONS_PAGE_SIZE,
    fromDay?: string,
  ): Promise<CommissionsPageDto> {
    const params = new URLSearchParams();
    params.append('limit', String(limit));

    // The cursor stamps the filter and the server 400s when the request omits
    // it, so the filter is resent on every page.
    if (originType) {
      params.append('earning_origin_type', originType);
    }

    if (cursor) {
      // The cursor's own `from_day` wins server-side; resending it is noise.
      params.append('cursor', cursor);
    } else if (fromDay) {
      params.append('from_day', fromDay);
    }

    const response = await this.#read(
      `/referral/me/commissions?${params.toString()}`,
    );

    if (!response.ok) {
      return this.#throwHttp(response, 'Get commissions failed');
    }

    return (await response.json()) as CommissionsPageDto;
  }

  async getClaimHistory(
    cursor?: string | null,
    limit: number = CLAIM_HISTORY_PAGE_SIZE,
  ): Promise<ClaimHistoryPageDto> {
    const params = new URLSearchParams();
    params.append('limit', String(limit));

    if (cursor) {
      params.append('cursor', cursor);
    }

    const response = await this.#read(
      `/earnings/claim/me?${params.toString()}`,
    );

    if (!response.ok) {
      return this.#throwHttp(response, 'Get claim history failed');
    }

    return (await response.json()) as ClaimHistoryPageDto;
  }

  /**
   * What rebate, if any, a confirmation screen shows. Writes nothing. The
   * profile is the bearer token's; the body never names one.
   *
   * A refusal, or a `200` whose body is not a quote, rejects with
   * {@link RewardsMoneyRebateQuoteError}; a `401` with
   * {@link RewardsMoneyAuthorizationError}. A timeout or a network failure
   * rejects with a plain `Error`.
   *
   * @param body - The product and, for swaps, the fee leg of the quote.
   * @returns The rebate quote.
   */
  async getRebateQuote(body: RebateQuoteBody): Promise<RebateQuoteResponse> {
    const response = await this.#requestOnce(() =>
      this.#makeRequest('/earnings/rebate/quote', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    );

    if (!response.ok) {
      let bodyText = '';
      try {
        bodyText = await response.text();
      } catch {
        bodyText = '';
      }
      throw new RewardsMoneyRebateQuoteError(
        response.status,
        rebateQuoteFailure(response.status),
        rebateQuoteDetail(bodyText),
        retryAfterSeconds(response.headers.get('retry-after')),
      );
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      parsed = undefined;
    }
    if (!isRebateQuoteResponse(parsed)) {
      throw new RewardsMoneyRebateQuoteError(
        response.status,
        'FAILED',
        'Malformed rebate quote response',
      );
    }
    return parsed;
  }

  async initiateClaim(
    route: ClaimRouteSlug,
    body: InitiateClaimBody,
  ): Promise<InitiateClaimResult> {
    const send = () =>
      this.#makeRequest(`/wr/earnings/claim/${route}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });

    let response = await send();

    // The server sheds a claim open before any write. One retry cannot
    // double-open. 409 and 428 stay with the caller, and a claim 429 is the
    // button's own cooldown.
    if (response.status === 503) {
      const busyBody = (await readBodyText(response)) ?? '';
      const waitSeconds = retryAfterSeconds(
        response.headers?.get('retry-after') ?? null,
      );
      const withinCap =
        waitSeconds === undefined || waitSeconds <= BUSY_READ_RETRY_MAX_SECONDS;
      if (isServerBusyBody(busyBody) && withinCap) {
        await delay(busyRetryDelayMs(waitSeconds, response.status));
        response = await send();
      } else {
        throw new RewardsMoneyClaimRefusalError(
          response.status,
          claimRefusalReason(busyBody),
          waitSeconds,
        );
      }
    }

    const bodyText = await response.text();

    if (response.status === 428) {
      return {
        kind: 'proof_required',
        body: parseClaimJson<ClaimProofRequiredDto>(bodyText, response.status),
      };
    }

    if (!response.ok) {
      throw new RewardsMoneyClaimRefusalError(
        response.status,
        claimRefusalReason(bodyText),
        retryAfterSeconds(response.headers.get('retry-after')),
      );
    }

    return {
      kind: 'authorized',
      body: parseClaimJson<ClaimInitiateDto>(bodyText, response.status),
    };
  }

  /** `GET /tax/me`. A short `503` or `429` is waited out once by `#read`. */
  async getTaxMe(): Promise<TaxMeDto> {
    const response = await this.#read('/tax/me');
    if (!response.ok) {
      return this.#throwTax(response);
    }
    return (await response.json()) as TaxMeDto;
  }

  /**
   * `POST /wr/tax/attestation`. Sent once, plus one retry when the answer
   * lock times out (`SERVER_BUSY`) inside the busy-read cap.
   */
  async submitTaxAttestation(
    usPersonOrActivity: boolean,
  ): Promise<TaxAnswerResultDto> {
    return this.#submitTaxAnswer('/wr/tax/attestation', {
      us_person_or_activity: usPersonOrActivity,
    });
  }

  /**
   * `POST /wr/tax/w8-us-activity`. Same single retry as the attestation.
   */
  async submitTaxUsActivity(usActivity: boolean): Promise<TaxAnswerResultDto> {
    return this.#submitTaxAnswer('/wr/tax/w8-us-activity', {
      us_activity: usActivity,
    });
  }

  /**
   * `POST /wr/tax/form-token`. Sent once. A mint counts toward the hourly
   * cap, so a busy pod is not retried. Provider 503s drop `Retry-After`.
   */
  async mintTaxFormToken(): Promise<TaxFormTokenDto> {
    const response = await this.#makeRequest('/wr/tax/form-token', {
      method: 'POST',
    });
    const bodyText = await response.text();
    if (!response.ok) {
      const code = taxErrorCode(bodyText);
      const dropRetryAfter =
        code === 'TAX_PROVIDER_UNCONFIGURED' ||
        code === 'TAX_PROVIDER_UNAVAILABLE';
      throw new RewardsMoneyTaxError(
        response.status,
        code,
        dropRetryAfter
          ? undefined
          : retryAfterSeconds(response.headers?.get('retry-after') ?? null),
      );
    }
    return parseTaxJson<TaxFormTokenDto>(bodyText, response.status);
  }

  async #submitTaxAnswer(
    endpoint: string,
    body: { us_person_or_activity: boolean } | { us_activity: boolean },
  ): Promise<TaxAnswerResultDto> {
    const send = () =>
      this.#makeRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });

    let response = await send();

    if (response.status === 503) {
      const busyBody = (await readBodyText(response)) ?? '';
      const waitSeconds = retryAfterSeconds(
        response.headers?.get('retry-after') ?? null,
      );
      const withinCap =
        waitSeconds === undefined || waitSeconds <= BUSY_READ_RETRY_MAX_SECONDS;
      if (taxErrorCode(busyBody) === 'SERVER_BUSY' && withinCap) {
        await delay(busyRetryDelayMs(waitSeconds, response.status));
        response = await send();
      } else {
        throw new RewardsMoneyTaxError(
          response.status,
          taxErrorCode(busyBody),
          waitSeconds,
        );
      }
    }

    const bodyText = await response.text();
    if (!response.ok) {
      throw new RewardsMoneyTaxError(
        response.status,
        taxErrorCode(bodyText),
        retryAfterSeconds(response.headers?.get('retry-after') ?? null),
      );
    }
    return parseTaxJson<TaxAnswerResultDto>(bodyText, response.status);
  }

  async #throwTax(response: Response): Promise<never> {
    const bodyText = (await readBodyText(response)) ?? '';
    throw new RewardsMoneyTaxError(
      response.status,
      taxErrorCode(bodyText),
      retryAfterSeconds(response.headers?.get('retry-after') ?? null),
    );
  }

  async getClaimById(claimId: string): Promise<ClaimDto> {
    const response = await this.#read(`/earnings/claim/${claimId}`);

    if (!response.ok) {
      return this.#throwHttp(response, 'Get claim by id failed');
    }

    return (await response.json()) as ClaimDto;
  }

  /**
   * One idempotent GET. A `503` or `429` whose `Retry-After` is
   * {@link BUSY_READ_RETRY_MAX_SECONDS} or less is waited out, with jitter,
   * and tried once more.
   */
  async #read(endpoint: string): Promise<Response> {
    return this.#requestOnce(() =>
      this.#makeRequest(endpoint, { method: 'GET' }),
    );
  }

  /**
   * Runs `request` once, and once more after a short busy wait when the first
   * answer is a `503` or `429` inside {@link BUSY_READ_RETRY_MAX_SECONDS}.
   */
  async #requestOnce(request: () => Promise<Response>): Promise<Response> {
    const response = await request();
    const waitSeconds = shortBusyRetrySeconds(response);
    if (waitSeconds === undefined) {
      return response;
    }
    await delay(busyRetryDelayMs(waitSeconds, response.status));
    const retried = await request();
    this.#retriedResponses.add(retried);
    return retried;
  }

  async #throwHttp(response: Response, label: string): Promise<never> {
    const bodyText = await readBodyText(response);
    throw new RewardsMoneyHttpError(
      `${label}: ${response.status}`,
      response.status,
      bodyText,
      retryAfterSeconds(response.headers?.get('retry-after') ?? null),
      this.#retriedResponses.has(response),
    );
  }

  async #makeRequest(
    endpoint: string,
    options: RequestInit = {},
    timeoutMs: number = DEFAULT_REQUEST_TIMEOUT_MS,
    authenticated: boolean = true,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    try {
      headers['rewards-client-id'] = `${this.#appType}-${getVersion()}`;
    } catch (error) {
      Logger.log(
        'RewardsMoneyDataService: failed to read app version',
        error instanceof Error ? error.message : String(error),
      );
    }

    if (authenticated) {
      const token = await this.#getBearerToken();
      if (!token) {
        throw new RewardsMoneyAuthorizationError(
          'No bearer token available for the Rewards Money API',
        );
      }
      headers.Authorization = `Bearer ${token}`;
    }

    if (this.#locale) {
      headers['Accept-Language'] = this.#locale;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const baseUrl = trimTrailingSlashes(this.getRewardsMoneyEnvUrl());

    try {
      const response = await this.#fetch(`${baseUrl}${endpoint}`, {
        credentials: 'omit',
        ...options,
        headers: { ...headers, ...options.headers },
        signal: controller.signal,
      });

      // 401 only. The API answers a refused registration with 403 carrying the
      // product reason (self-referral, KOL, active trader), and that has to
      // reach the endpoint rather than read as a dead bearer token.
      if (authenticated && response.status === 401) {
        throw new RewardsMoneyAuthorizationError(
          `Authorization failed: ${response.status}`,
        );
      }

      return response;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Request timeout after ${timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Builds the repeatable `?earning_origin_type=` query. Returns an empty string
 * for an empty or omitted set, which the server reads as "all types".
 */
export function buildOriginTypeQuery(
  originTypes?: EarningOriginType[],
): string {
  if (!originTypes || originTypes.length === 0) {
    return '';
  }
  const params = new URLSearchParams();
  for (const originType of originTypes) {
    params.append('earning_origin_type', originType);
  }
  return `?${params.toString()}`;
}

/**
 * Summary query. Omits `include_claimable` unless it is false, so the default
 * call stays the URL the heroes already send and the server keeps its default.
 */
export function buildEarningsSummaryQuery(
  originTypes?: EarningOriginType[],
  request?: EarningsSummaryQuery,
): string {
  const params = new URLSearchParams();
  for (const originType of originTypes ?? []) {
    params.append('earning_origin_type', originType);
  }
  if (request?.from) {
    params.append('from', request.from);
  }
  if (request?.to) {
    params.append('to', request.to);
  }
  if (request?.includeClaimable === false) {
    params.append('include_claimable', 'false');
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}
