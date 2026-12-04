import { SignTypedDataVersion } from '@metamask/keyring-controller';
import { query } from '@metamask/controller-utils';
import { hmacSha256 } from '@metamask/cryptography/hmac';
import EthQuery from '@metamask/eth-query';
import { Hex, numberToHex, stringToBytes } from '@metamask/utils';
import { ethers } from 'ethers';
import { Interface } from 'ethers/lib/utils';
import { captureMessage } from '@sentry/react-native';
import Engine from '../../../../../core/Engine';
import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';
import Logger from '../../../../../util/Logger';
import {
  OnchainTradeParams,
  PredictMarketStatus,
  PredictPositionStatus,
  PredictSportsLeague,
  Side,
  type PredictCategory,
  type PredictMarket,
  type PredictPosition,
  PredictActivity,
  PredictOutcome,
  PredictOutcomeToken,
  PredictMarketGame,
  type PredictFeePolicy,
  type CryptoPriceProvider,
} from '../../types';
import { getCryptoSymbol, isCryptoUpDown } from '../../utils/cryptoUpDown';
import { getRecurrence } from '../../utils/format';
import {
  buildGameData,
  getEventLeague,
  mapApiTeamToPredictTeam,
  type TeamLookup,
} from '../../utils/gameParser';
import {
  isDrawCapableLeague,
  isMoneylineLikeMarketType,
  isSpreadLikeMarketType,
  SUPPORTED_SPORTS_LEAGUES,
} from '../../constants/sports';
import { getTokenImage } from '../../utils/sports';
import {
  getSportsMarketTeamLogo,
  resolveNegRiskMoneylineShortTitles,
} from './sportsUtils';
import { isPolymarketEdgeBlockedError } from './edgeBlock';
import { fetchWithTimeout } from './fetchWithTimeout';
import type {
  GetMarketsParams,
  OrderPreview,
  PredictFees,
  PredictFilterOption,
  PredictFilterOptionsParams,
  PredictMarketListParams,
  PreviewMaxBuyOrderParams,
  PreviewOrderParams,
  SearchMarketsParams,
} from '../types';
import {
  ClobAuthDomain,
  DEFAULT_CLOB_BASE_URL,
  EIP712Domain,
  GROUP_ORDER,
  HASH_ZERO_BYTES32,
  MATIC_CONTRACTS_V2,
  MSG_TO_SIGN,
  POLYGON_MAINNET_CHAIN_ID,
  POLYMARKET_PROVIDER_ID,
  ROUNDING_CONFIG,
  SLIPPAGE_BUY,
  SLIPPAGE_SELL,
  SPORTS_MARKET_TYPE_TO_GROUP,
  V2_MARKET_VERSION,
} from './constants';
import {
  ApiKeyCreds,
  ClobFeeDetails,
  ClobHeaders,
  ClobMarketInfo,
  COLLATERAL_TOKEN_DECIMALS,
  ContractConfig,
  L2HeaderArgs,
  OrderSummary,
  PolymarketApiEvent,
  PolymarketApiActivity,
  PolymarketApiEventsKeysetResponse,
  PolymarketApiMarket,
  PolymarketApiTeam,
  PolymarketPosition,
  PolymarketPositionV2,
  PolymarketActivityV2,
  RoundConfig,
  TickSize,
  OrderBook,
} from './types';
import { PREDICT_CONSTANTS, PREDICT_ERROR_CODES } from '../../constants/errors';
import { PREDICT_WIMBLEDON_DEFAULT_QUERY_PARAMS } from '../../constants/flags';
import { PredictFeeCollection } from '../../types/flags';
import {
  getPredictBuyAllInCost,
  roundToFiveDecimals,
} from '../../utils/orders';
import { getMinAmountReceivedWithSlippage } from './protocol/slippage';
import {
  buildOutcomeGroups,
  filterGroupableOutcomes,
  normalizeEnabledSportsMarketTypes,
  sortGameMarkets,
} from './outcomeGrouping';
export { SPORTS_MARKET_TYPE_TO_GROUP, GROUP_ORDER } from './constants';
export { buildOutcomeGroups, sortGameMarkets } from './outcomeGrouping';

/**
 * Parse a fetch `Response` body as JSON, raising a contextual error when the
 * body is not valid JSON. Without this wrapper the bare
 * `await response.json()` call only surfaces "JSON Parse error: Unexpected
 * character: <" with no clue which endpoint returned HTML, which masks the
 * underlying problem (e.g. an upstream proxy/error page reaching the client).
 */
async function parseJsonOrThrow<T>(
  response: Response,
  url: string,
): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch (parseError) {
    const snippet = text.slice(0, 200).replace(/\s+/gu, ' ');
    DevLogger.log('Polymarket: non-JSON response from endpoint', {
      url,
      status: response.status,
      contentType: response.headers.get('content-type'),
      bodySnippet: snippet,
    });
    throw new Error(
      `Polymarket fetch returned non-JSON (status ${response.status}) from ${url}: ${snippet}`,
    );
  }
}

export const getPolymarketEndpoints = () => ({
  GAMMA_API_ENDPOINT: 'https://gamma-api.polymarket.com',
  CLOB_ENDPOINT: DEFAULT_CLOB_BASE_URL,
  DATA_API_ENDPOINT: 'https://data-api.polymarket.com',
  CRYPTO_PRICE_ENDPOINT: 'https://polymarket.com/api/crypto/crypto-price',
  CRYPTO_PRICE_HISTORY_ENDPOINT:
    'https://polymarket.com/api/crypto/price-history',
  GEOBLOCK_API_ENDPOINT: 'https://polymarket.com/api/geoblock',
  HOMEPAGE_CAROUSEL_ENDPOINT: 'https://polymarket.com/api/homepage/carousel',
  CLOB_RELAYER:
    process.env.METAMASK_ENVIRONMENT === 'dev'
      ? 'https://predict.dev-api.cx.metamask.io'
      : 'https://predict.api.cx.metamask.io',
});

const FOUR_HOUR_SERIES_SLUG_PATTERN = /(?:^|-)4h(?:-|$)/u;

const getSeriesRecurrence = (
  series: PolymarketApiEvent['series'][number],
): string =>
  series.recurrence === 'daily' &&
  FOUR_HOUR_SERIES_SLUG_PATTERN.test(series.slug)
    ? '4h'
    : series.recurrence;

export const getL1Headers = async ({ address }: { address: string }) => {
  const domain = {
    name: 'ClobAuthDomain',
    version: '1',
    chainId: POLYGON_MAINNET_CHAIN_ID,
  };

  const types = {
    EIP712Domain,
    ...ClobAuthDomain,
  };

  const message = {
    address,
    timestamp: `${Math.floor(Date.now() / 1000)}`,
    nonce: 0,
    message: MSG_TO_SIGN,
  };

  const signature = await Engine.context.KeyringController.signTypedMessage(
    {
      data: {
        domain,
        types,
        message,
        primaryType: 'ClobAuth',
      },
      from: address,
    },
    SignTypedDataVersion.V4,
  );

  const headers = {
    POLY_ADDRESS: address,
    POLY_SIGNATURE: signature,
    POLY_TIMESTAMP: `${message.timestamp}`,
    POLY_NONCE: `${message.nonce}`,
  };

  return headers;
};

/**
 * Builds the canonical Polymarket CLOB HMAC signature
 *
 * @param secret
 * @param timestamp
 * @param method
 * @param requestPath
 * @param body
 * @returns string
 */
export const buildPolyHmacSignature = async (
  secret: string,
  timestamp: number,
  method: string,
  requestPath: string,
  body?: string,
): Promise<string> => {
  let message = timestamp + method + requestPath;
  if (body !== undefined) {
    message += body;
  }
  const base64Secret = Buffer.from(secret, 'base64');
  // The secret is issued by Polymarket, so its length is not ours to enforce.
  const hmac = await hmacSha256(base64Secret, stringToBytes(message), {
    unsafeKeyLength: true,
  });
  const sig = Buffer.from(hmac).toString('base64');

  // NOTE: Must be url safe base64 encoding, but keep base64 "=" suffix
  // Convert '+' to '-'
  // Convert '/' to '_'
  const sigUrlSafe = replaceAll(replaceAll(sig, '+', '-'), '/', '_');
  return sigUrlSafe;
};

export const getL2Headers = async ({
  l2HeaderArgs,
  timestamp,
  address,
  apiKey,
}: {
  l2HeaderArgs: L2HeaderArgs;
  timestamp?: number;
  address: string;
  apiKey: ApiKeyCreds;
}) => {
  let ts = Math.floor(Date.now() / 1000);
  if (timestamp !== undefined) {
    ts = timestamp;
  }

  const sig = await buildPolyHmacSignature(
    apiKey?.secret || '',
    ts,
    l2HeaderArgs.method,
    l2HeaderArgs.requestPath,
    l2HeaderArgs.body,
  );

  const headers = {
    POLY_ADDRESS: address ?? '',
    POLY_SIGNATURE: sig,
    POLY_TIMESTAMP: `${ts}`,
    POLY_API_KEY: apiKey?.apiKey || '',
    POLY_PASSPHRASE: apiKey?.passphrase || '',
  };

  return headers;
};

function getClobEndpoint({
  clobVersion = 'v1',
  clobBaseUrl,
}: {
  clobVersion?: 'v1' | 'v2';
  clobBaseUrl?: string;
} = {}): string {
  const { CLOB_ENDPOINT } = getPolymarketEndpoints();

  if (clobVersion === 'v2') {
    return clobBaseUrl ?? CLOB_ENDPOINT;
  }

  return CLOB_ENDPOINT;
}

const clobMarketInfoCache = new Map<string, ClobMarketInfo>();
const reportedClobMarketInfoFailures = new Set<string>();

const isObjectRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isOptionalFiniteNumber = (value: unknown): boolean =>
  value === undefined || (typeof value === 'number' && Number.isFinite(value));

const isOptionalNullableFiniteNumber = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'number' && Number.isFinite(value));

const isOptionalNullableBoolean = (value: unknown): boolean =>
  value === undefined || value === null || typeof value === 'boolean';

const isClobFeeDetails = (value: unknown): value is ClobFeeDetails =>
  isObjectRecord(value) &&
  isOptionalNullableFiniteNumber(value.r) &&
  isOptionalNullableFiniteNumber(value.e) &&
  isOptionalNullableBoolean(value.to);

const isClobMarketInfo = (value: unknown): value is ClobMarketInfo =>
  isObjectRecord(value) &&
  (value.fd === undefined || isClobFeeDetails(value.fd)) &&
  isOptionalFiniteNumber(value.mts) &&
  isOptionalFiniteNumber(value.mos);

const ensureClobMarketInfoError = (error: unknown): Error => {
  if (error instanceof Error) {
    return error;
  }

  return new Error(String(error));
};

const getClobMarketInfoFailureContext = (conditionId: string) => ({
  tags: {
    feature: PREDICT_CONSTANTS.FEATURE_NAME,
    provider: POLYMARKET_PROVIDER_ID,
  },
  context: {
    name: 'PolymarketUtils',
    data: {
      method: 'getClobMarketInfo',
      conditionId,
    },
  },
});

export const clearClobMarketInfoSessionState = () => {
  clobMarketInfoCache.clear();
  reportedClobMarketInfoFailures.clear();
};

export const clearClobMarketInfoCache = () => {
  clobMarketInfoCache.clear();
};

export const deriveApiKey = async ({
  address,
  clobVersion = 'v1',
  clobBaseUrl,
}: {
  address: string;
  clobVersion?: 'v1' | 'v2';
  clobBaseUrl?: string;
}) => {
  const headers = await getL1Headers({ address });
  const url = `${getClobEndpoint({
    clobVersion,
    clobBaseUrl,
  })}/auth/derive-api-key`;
  const response = await fetchWithTimeout(url, {
    method: 'GET',
    headers,
  });
  if (!response.ok) {
    throw new Error(
      `Failed to derive API key, request failed: ${response.status}`,
    );
  }
  const apiKeyRaw = await parseJsonOrThrow<ApiKeyCreds>(response, url);
  return apiKeyRaw;
};

export const createApiKey = async ({
  address,
  clobVersion = 'v1',
  clobBaseUrl,
}: {
  address: string;
  clobVersion?: 'v1' | 'v2';
  clobBaseUrl?: string;
}) => {
  const headers = await getL1Headers({ address });
  const url = `${getClobEndpoint({ clobVersion, clobBaseUrl })}/auth/api-key`;
  const response = await fetchWithTimeout(url, {
    method: 'POST',
    headers,
    body: '',
  });
  if (response.status === 400) {
    return await deriveApiKey({ address, clobVersion, clobBaseUrl });
  }
  const apiKeyRaw = await parseJsonOrThrow<ApiKeyCreds>(response, url);
  return apiKeyRaw;
};

export const priceValid = (price: number, tickSize: TickSize): boolean =>
  price >= parseFloat(tickSize) && price <= 1 - parseFloat(tickSize);

export const getClobMarketInfo = async ({
  conditionId,
  clobVersion = 'v1',
  clobBaseUrl,
}: {
  conditionId: string;
  clobVersion?: 'v1' | 'v2';
  clobBaseUrl?: string;
}): Promise<ClobMarketInfo> => {
  const clobEndpoint = getClobEndpoint({ clobVersion, clobBaseUrl });
  const cacheKey = `${clobEndpoint}:${conditionId}`;
  const cachedMarketInfo = clobMarketInfoCache.get(cacheKey);

  if (cachedMarketInfo) {
    return cachedMarketInfo;
  }

  const response = await fetchWithTimeout(
    `${clobEndpoint}/clob-markets/${conditionId}`,
    {
      method: 'GET',
    },
  );

  if (!response.ok) {
    throw new Error(
      `Failed to get CLOB market info, request failed: ${response.status}`,
    );
  }

  const marketInfo = await response.json();

  if (!isClobMarketInfo(marketInfo)) {
    throw new Error('Invalid CLOB market info response');
  }

  clobMarketInfoCache.set(cacheKey, marketInfo);
  reportedClobMarketInfoFailures.delete(cacheKey);
  return marketInfo;
};

export const getClobMarketInfoSafe = async ({
  conditionId,
  clobVersion = 'v1',
  clobBaseUrl,
}: {
  conditionId: string;
  clobVersion?: 'v1' | 'v2';
  clobBaseUrl?: string;
}): Promise<ClobMarketInfo | undefined> => {
  const failureKey = `${getClobEndpoint({ clobVersion, clobBaseUrl })}:${conditionId}`;

  try {
    return await getClobMarketInfo({ conditionId, clobVersion, clobBaseUrl });
  } catch (error) {
    if (
      !isPolymarketEdgeBlockedError(error) &&
      !reportedClobMarketInfoFailures.has(failureKey)
    ) {
      Logger.error(
        ensureClobMarketInfoError(error),
        getClobMarketInfoFailureContext(conditionId),
      );
      reportedClobMarketInfoFailures.add(failureKey);
    }

    return undefined;
  }
};

const isValidFeeMetadata = (
  marketInfo?: ClobMarketInfo,
): marketInfo is ClobMarketInfo & {
  fd: { r: number; e: number };
} => {
  const rate = marketInfo?.fd?.r;
  const exponent = marketInfo?.fd?.e;

  return (
    typeof rate === 'number' &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    typeof exponent === 'number' &&
    Number.isFinite(exponent) &&
    exponent >= 0
  );
};

const calculateMarketFeeAtPrice = ({
  amountUsd,
  rate,
  exponent,
  price,
}: {
  amountUsd: number;
  rate: number;
  exponent: number;
  price: number;
}): number => {
  if (
    amountUsd <= 0 ||
    rate <= 0 ||
    price <= 0 ||
    price >= 1 ||
    !Number.isFinite(price)
  ) {
    return 0;
  }

  const fee =
    amountUsd * rate * price ** (exponent - 1) * (1 - price) ** exponent;

  return Number.isFinite(fee) && fee > 0 ? fee : 0;
};

export const calculateConservativeBuyMarketFee = ({
  preview,
  marketInfo,
}: {
  preview: OrderPreview;
  marketInfo?: ClobMarketInfo;
}): number => {
  if (preview.side !== Side.BUY || !isValidFeeMetadata(marketInfo)) {
    return 0;
  }

  const amountUsd = preview.maxAmountSpent;
  const minAmountReceivedWithSlippage =
    getMinAmountReceivedWithSlippage(preview);

  if (
    amountUsd <= 0 ||
    preview.minAmountReceived <= 0 ||
    minAmountReceivedWithSlippage <= 0
  ) {
    return 0;
  }

  const snapshotAvgPrice = amountUsd / preview.minAmountReceived;
  const worstAllowedAvgPrice = amountUsd / minAmountReceivedWithSlippage;
  const leftEndpoint = Math.min(snapshotAvgPrice, worstAllowedAvgPrice);
  const rightEndpoint = Math.max(snapshotAvgPrice, worstAllowedAvgPrice);

  if (
    !Number.isFinite(leftEndpoint) ||
    !Number.isFinite(rightEndpoint) ||
    leftEndpoint <= 0 ||
    rightEndpoint >= 1
  ) {
    return 0;
  }

  const { r: rate, e: exponent } = marketInfo.fd;

  /*
   * Polymarket's CLOB fee model prices buy market fees as:
   *
   *   fee(p) = amountUsd * rate * p^(exponent - 1) * (1 - p)^exponent
   *
   * The exact fill price can move within the user's allowed slippage range, so
   * a "conservative" estimate means charging the highest fee possible over the
   * interval between the preview snapshot average price and the worst allowed
   * average price. A smooth single-variable curve reaches its maximum either at
   * one of the interval endpoints or, when it falls inside the interval, at the
   * critical point where the derivative is zero:
   *
   *   p* = (exponent - 1) / (2 * exponent - 1)
   */
  const candidates = [leftEndpoint, rightEndpoint];
  const criticalPoint = (exponent - 1) / (2 * exponent - 1);

  if (
    Number.isFinite(criticalPoint) &&
    criticalPoint > leftEndpoint &&
    criticalPoint < rightEndpoint
  ) {
    candidates.push(criticalPoint);
  }

  const conservativeMarketFee = Math.max(
    ...candidates.map((price) =>
      calculateMarketFeeAtPrice({
        amountUsd,
        rate,
        exponent,
        price,
      }),
    ),
  );

  return roundToFiveDecimals(conservativeMarketFee);
};

export const calculateConservativeSellMarketFee = ({
  preview,
  marketInfo,
}: {
  preview: OrderPreview;
  marketInfo?: ClobMarketInfo;
}): number => {
  if (preview.side !== Side.SELL || !isValidFeeMetadata(marketInfo)) {
    return 0;
  }

  const shareAmount = preview.maxAmountSpent;
  const minAmountReceivedWithSlippage =
    getMinAmountReceivedWithSlippage(preview);

  if (
    shareAmount <= 0 ||
    preview.minAmountReceived <= 0 ||
    minAmountReceivedWithSlippage <= 0
  ) {
    return 0;
  }

  const snapshotAvgPrice = preview.minAmountReceived / shareAmount;
  const worstAllowedAvgPrice = minAmountReceivedWithSlippage / shareAmount;
  const leftEndpoint = Math.min(snapshotAvgPrice, worstAllowedAvgPrice);
  const rightEndpoint = Math.max(snapshotAvgPrice, worstAllowedAvgPrice);

  if (
    !Number.isFinite(leftEndpoint) ||
    !Number.isFinite(rightEndpoint) ||
    leftEndpoint <= 0 ||
    rightEndpoint >= 1
  ) {
    return 0;
  }

  const { r: rate, e: exponent } = marketInfo.fd;
  const candidates = [leftEndpoint, rightEndpoint];

  // With a fixed share count, the fee curve is symmetric and peaks at 0.5.
  if (exponent > 0 && leftEndpoint < 0.5 && rightEndpoint > 0.5) {
    candidates.push(0.5);
  }

  const conservativeMarketFee = Math.max(
    ...candidates.map((price) =>
      calculateMarketFeeAtPrice({
        amountUsd: shareAmount * price,
        rate,
        exponent,
        price,
      }),
    ),
  );

  return roundToFiveDecimals(conservativeMarketFee);
};

export const getOrderBook = async ({
  tokenId,
  clobVersion = 'v1',
  clobBaseUrl,
}: {
  tokenId: string;
  clobVersion?: 'v1' | 'v2';
  clobBaseUrl?: string;
}) => {
  const response = await fetchWithTimeout(
    `${getClobEndpoint({ clobVersion, clobBaseUrl })}/book?token_id=${tokenId}`,
    {
      method: 'GET',
    },
  );
  if (!response.ok) {
    const responseData = (await response.json()) as { error: string };
    if (
      responseData.error === 'No orderbook exists for the requested token id'
    ) {
      throw new Error(PREDICT_ERROR_CODES.PREVIEW_NO_ORDER_BOOK);
    }
    throw new Error(responseData.error);
  }
  const responseData = (await response.json()) as OrderBook;
  return responseData;
};

export const generateSalt = (): Hex =>
  `0x${BigInt(Math.floor(Math.random() * 1000000)).toString(16)}`;

export const getContractConfig = (chainID: number): ContractConfig => {
  switch (chainID) {
    case POLYGON_MAINNET_CHAIN_ID:
      return MATIC_CONTRACTS_V2;
    default:
      throw new Error('MetaMask Predict is only supported on Polygon mainnet');
  }
};

export const encodeApprove = ({
  spender,
  amount,
}: {
  spender: string;
  amount: bigint | string;
}): Hex =>
  new Interface([
    'function approve(address spender, uint256 amount)',
  ]).encodeFunctionData('approve', [spender, amount]) as Hex;

export const encodeErc1155Approve = ({
  spender,
  approved,
}: {
  spender: string;
  approved: boolean;
}): Hex =>
  new Interface([
    'function setApprovalForAll(address operator, bool approved)',
  ]).encodeFunctionData('setApprovalForAll', [spender, approved]) as Hex;

export const encodeErc20Transfer = ({
  to,
  value,
}: {
  to: string;
  value: bigint | string | number;
}): Hex =>
  new Interface([
    'function transfer(address to, uint256 value)',
  ]).encodeFunctionData('transfer', [to, value]) as Hex;

function replaceAll(s: string, search: string, replace: string) {
  return s.split(search).join(replace);
}

export const isSpreadMarket = (market: PolymarketApiMarket): boolean =>
  isSpreadLikeMarketType(market.sportsMarketType);

// Ball-sport spread titles name a single team plus its line ("FC-Dallas -3.5"),
// so the sign is redundant once tokens carry it. Esports handicap titles
// describe both sides ("GenOne (-1.5) vs NEW VISION (+1.5)") and must keep it.
const isBallSportSpreadMarket = (market: PolymarketApiMarket): boolean =>
  market.sportsMarketType?.toLowerCase().includes('spread') ?? false;

const isMoneylineLikeMarket = (market: PolymarketApiMarket): boolean =>
  isMoneylineLikeMarketType(market.sportsMarketType);

const formatMarketGroupItemTitle = (market: PolymarketApiMarket): string => {
  const groupItemTitle = market.groupItemTitle ?? market.question ?? '';

  if (isBallSportSpreadMarket(market)) {
    // Remove the dash before the spread number (e.g., "FC-Dallas -3.5" → "FC-Dallas 3.5")
    // Uses negative lookahead to target dash followed by digit, not dashes in team names
    return groupItemTitle.replace(/-(?=\d)/, '');
  }

  if (isMoneylineLikeMarket(market)) {
    return groupItemTitle || market.question;
  }
  return groupItemTitle;
};

const YES_NO_TO_OVER_UNDER: Record<string, string> = {
  Yes: 'Over',
  No: 'Under',
};

const isOverUnderMarket = (market: PolymarketApiMarket): boolean =>
  market.groupItemTitle?.includes('O/U') ?? false;

const formatOutcomeTitles = (market: PolymarketApiMarket): string[] => {
  const outcomes = market.outcomes ? JSON.parse(market.outcomes) : [];
  if (isSpreadMarket(market)) {
    const line = market.line ? Math.abs(market.line) : 0;
    return outcomes.map((outcome: string, index: number) =>
      line ? `${outcome} ${index > 0 ? `+${line}` : `-${line}`}` : outcome,
    );
  }
  if (isOverUnderMarket(market)) {
    return outcomes.map(
      (outcome: string) => YES_NO_TO_OVER_UNDER[outcome] ?? outcome,
    );
  }
  return outcomes;
};

const OVER_UNDER_SHORT: Record<string, string> = {
  Over: 'O',
  Under: 'U',
  Yes: 'O',
  No: 'U',
};

const buildNameToAbbreviation = (
  game: PredictMarketGame,
): Record<string, string> => ({
  [game.homeTeam.name]: game.homeTeam.abbreviation,
  ...(game.homeTeam.alias && {
    [game.homeTeam.alias]: game.homeTeam.abbreviation,
  }),
  [game.awayTeam.name]: game.awayTeam.abbreviation,
  ...(game.awayTeam.alias && {
    [game.awayTeam.alias]: game.awayTeam.abbreviation,
  }),
});

const formatOutcomeShortTitles = (
  market: PolymarketApiMarket,
  game: PredictMarketGame,
): (string | undefined)[] => {
  const outcomes: string[] = market.outcomes ? JSON.parse(market.outcomes) : [];
  const nameToAbbr = buildNameToAbbreviation(game);

  if (isSpreadMarket(market)) {
    const line = market.line ? Math.abs(market.line) : 0;
    return outcomes.map((outcome: string, index: number) => {
      const abbr = nameToAbbr[outcome];
      if (!abbr) return undefined;
      return line ? `${abbr} ${index > 0 ? `+${line}` : `-${line}`}` : abbr;
    });
  }

  return outcomes.map((outcome: string) => {
    const shortOU = OVER_UNDER_SHORT[outcome];
    if (shortOU && market.line != null) {
      return `${shortOU} ${market.line}`;
    }

    const abbr = nameToAbbr[outcome];
    return abbr ?? undefined;
  });
};

const sortOutcomeTokens = (
  outcomeTokens: PredictOutcomeToken[],
  market: PolymarketApiMarket,
  event: PolymarketApiEvent,
): PredictOutcomeToken[] => {
  if (isSpreadMarket(market)) {
    const teamA = event.title.split(' vs. ')[0];
    return [...outcomeTokens].sort((a, b) => {
      // teamA should come first
      if (a.title.includes(teamA)) {
        return -1;
      }
      if (b.title.includes(teamA)) {
        return 1;
      }
      return 0;
    });
  }

  return outcomeTokens;
};

const getNegRiskYesTokenTitle = (
  market: PolymarketApiMarket,
): string | undefined => {
  if (
    !market.negRisk ||
    !isMoneylineLikeMarket(market) ||
    !market.groupItemTitle
  ) {
    return undefined;
  }

  return market.groupItemTitle.toLowerCase().startsWith('draw')
    ? 'Draw'
    : market.groupItemTitle;
};

const parsePolymarketMarketOutcomes = (
  market: PolymarketApiMarket,
  event: PolymarketApiEvent,
  game?: PredictMarketGame,
): PredictOutcomeToken[] => {
  const outcomeTokensIds = parseMarketOutcomeTokenIds(market);
  const outcomes = formatOutcomeTitles(market);
  const shortTitles = game ? formatOutcomeShortTitles(market, game) : [];
  const outcomePrices = market.outcomePrices
    ? JSON.parse(market.outcomePrices)
    : [];

  const negRiskYesTitle = getNegRiskYesTokenTitle(market);
  const isNegRiskMoneyline = negRiskYesTitle !== undefined;
  const negRiskShort = game
    ? resolveNegRiskMoneylineShortTitles(market, game)
    : {};

  const outcomeTokens = outcomeTokensIds.map(
    (tokenId: string, index: number) => {
      const isYes = outcomes[index] === 'Yes';
      const isNo = outcomes[index] === 'No';

      let shortTitle: string | undefined = shortTitles[index];
      let title = outcomes[index];
      if (isNegRiskMoneyline && isYes && negRiskYesTitle) {
        title = negRiskYesTitle;
      }
      if (isNegRiskMoneyline && isYes && negRiskShort.yesShort) {
        shortTitle = negRiskShort.yesShort;
      } else if (isNegRiskMoneyline && isNo && negRiskShort.noShort) {
        shortTitle = negRiskShort.noShort;
      }

      const tokenImage = getTokenImage({
        sportsMarketType: market.sportsMarketType,
        tokenTitle: title,
        game,
      });

      return {
        id: tokenId,
        title,
        ...(shortTitle && { shortTitle }),
        ...(tokenImage && { image: tokenImage }),
        price: parseFloat(outcomePrices[index]),
      };
    },
  );
  return sortOutcomeTokens(outcomeTokens, market, event);
};

export const sortMarketsByField = (
  markets: PolymarketApiMarket[],
  sortBy: 'price' | 'ascending' | 'descending',
): PolymarketApiMarket[] => {
  // If sortBy is not returned, do not sort
  if (!sortBy) {
    return markets;
  }

  return [...markets].sort((a, b) => {
    switch (sortBy) {
      case 'price': {
        // Sort by descending percentage chance from market.outcomePrices[0]
        const aPrice = a.outcomePrices ? JSON.parse(a.outcomePrices)[0] : '0';
        const bPrice = b.outcomePrices ? JSON.parse(b.outcomePrices)[0] : '0';
        return parseFloat(bPrice) - parseFloat(aPrice);
      }
      case 'ascending': {
        // Sort by market.groupItemThreshold ascending
        return (a.groupItemThreshold ?? 0) - (b.groupItemThreshold ?? 0);
      }
      case 'descending': {
        // Sort by market.groupItemThreshold descending
        return (b.groupItemThreshold ?? 0) - (a.groupItemThreshold ?? 0);
      }
      default:
        return 0;
    }
  });
};

export const sortMarkets = ({
  event,
  sortBy,
  isGameEvent,
}: {
  event: PolymarketApiEvent;
  sortBy?: 'price' | 'ascending' | 'descending';
  isGameEvent?: boolean;
}): PolymarketApiMarket[] => {
  const markets = Array.isArray(event.markets) ? event.markets : [];
  const eventSortBy = event.sortBy;

  if (isGameEvent) {
    return sortGameMarkets(markets);
  }

  if (sortBy) {
    return sortMarketsByField(markets, sortBy);
  }

  if (eventSortBy) {
    return sortMarketsByField(markets, eventSortBy);
  }

  return markets;
};

const getPredictMarketStatus = (
  market: PolymarketApiMarket,
): PredictMarketStatus => {
  if (market.closed || market.status === PredictMarketStatus.CLOSED) {
    return PredictMarketStatus.CLOSED;
  }

  if (market.status === PredictMarketStatus.RESOLVED) {
    return PredictMarketStatus.RESOLVED;
  }

  return PredictMarketStatus.OPEN;
};

const toPositivePrice = (raw: unknown): number | undefined => {
  const price = Number(raw);
  return Number.isFinite(price) && price > 0 ? price : undefined;
};

/**
 * Gamma exposes the target price under two names and which one is populated
 * depends on the endpoint. `GET /events/:id` (the details screen) returns only
 * `pendingPriceToBeat` for a window that is live, while the list endpoints
 * (`/events`, `/events/keyset`) also return `priceToBeat`. Both carry the same
 * value, so either is a valid source.
 */
const parseEventPriceToBeat = (event: PolymarketApiEvent): number | undefined =>
  toPositivePrice(event.eventMetadata?.priceToBeat) ??
  toPositivePrice(event.eventMetadata?.pendingPriceToBeat);

const RESOLUTION_SOURCE_HOST = /^https?:\/\/([^/?#:]+)/iu;

const isHostOf = (host: string, domain: string): boolean =>
  host === domain || host.endsWith(`.${domain}`);

const getResolutionSource = (
  event: Pick<PolymarketApiEvent, 'resolutionSource'>,
  markets: Pick<PolymarketApiMarket, 'resolutionSource'>[],
): string | null | undefined =>
  markets.find((market) => market.resolutionSource)?.resolutionSource ??
  event.resolutionSource;

/**
 * Reads the vendor a market settles against from its Gamma resolution source.
 * Settlement, not the series length, decides the vendor: 5m, 15m and 4h markets
 * resolve on data.chain.link streams, and the hourly and daily series moved from
 * binance.com USDT pairs to Chainlink on 2026-11-18, so one series can hold
 * markets on both.
 *
 * @param event - Gamma event.
 * @param markets - The event's markets. Their own source wins over the event's.
 * @returns The settlement vendor, or undefined when it is neither of the two.
 */
export const parseCryptoPriceProvider = (
  event: Pick<PolymarketApiEvent, 'resolutionSource'>,
  markets: Pick<PolymarketApiMarket, 'resolutionSource'>[],
): CryptoPriceProvider | undefined => {
  const source = getResolutionSource(event, markets);
  const host = source?.trim().match(RESOLUTION_SOURCE_HOST)?.[1]?.toLowerCase();
  if (!host) {
    return undefined;
  }

  if (isHostOf(host, 'binance.com')) {
    return 'binance';
  }

  return isHostOf(host, 'chain.link') ? 'chainlink' : undefined;
};

const MAX_WARNED_DEFAULT_PROVIDER_MARKETS = 500;
const warnedDefaultProviderMarkets = new Set<string>();

/**
 * Warns Sentry once per market when a crypto up/down market's resolution
 * source is missing or names neither vendor. Its price streams then default
 * to Chainlink, which may not be the vendor it settles on.
 *
 * @param market - The parsed market.
 * @param resolutionSource - The Gamma source the vendor was read from.
 */
const warnDefaultCryptoPriceProvider = (
  market: PredictMarket,
  resolutionSource: string | null | undefined,
): void => {
  if (!isCryptoUpDown(market) || warnedDefaultProviderMarkets.has(market.id)) {
    return;
  }

  if (
    warnedDefaultProviderMarkets.size >= MAX_WARNED_DEFAULT_PROVIDER_MARKETS
  ) {
    warnedDefaultProviderMarkets.clear();
  }
  warnedDefaultProviderMarkets.add(market.id);
  captureMessage('Polymarket: crypto market settles on an unknown vendor', {
    level: 'warning',
    tags: {
      feature: PREDICT_CONSTANTS.FEATURE_NAME,
      provider: POLYMARKET_PROVIDER_ID,
    },
    contexts: {
      parsePolymarketEvents: {
        marketId: market.id,
        slug: market.slug,
        symbol: getCryptoSymbol(market),
        resolutionSource: resolutionSource ?? null,
        defaultProvider: 'chainlink',
      },
    },
  });
};

const parseTwapWindowSeconds = (
  markets: PolymarketApiMarket[],
): 30 | 60 | undefined => {
  const config = markets.find(
    (market) => market.cryptoMarketConfig?.twapEnabled === true,
  )?.cryptoMarketConfig;
  const windowSeconds = config?.twapLookbackSeconds;

  return windowSeconds === 30 || windowSeconds === 60
    ? windowSeconds
    : undefined;
};

export const parsePolymarketMarket = (
  market: PolymarketApiMarket,
  event: PolymarketApiEvent,
  game?: PredictMarketGame,
): PredictOutcome => ({
  id: market.conditionId,
  providerId: POLYMARKET_PROVIDER_ID,
  marketId: event.id,
  title: market.question,
  description: market.description,
  image: getSportsMarketTeamLogo(market, game) ?? market.icon ?? market.image,
  groupItemTitle: formatMarketGroupItemTitle(market),
  groupItemThreshold:
    market.groupItemThreshold != null
      ? Number(market.groupItemThreshold)
      : undefined,
  status: getPredictMarketStatus(market),
  active: market.active,
  acceptingOrders: market.acceptingOrders,
  volume: market.volumeNum ?? 0,
  liquidity: market.liquidity ?? 0,
  tokens: parsePolymarketMarketOutcomes(market, event, game),
  sportsMarketType: market.sportsMarketType,
  line: market.line,
  negRisk: market.negRisk,
  tickSize: market.orderPriceMinTickSize?.toString() ?? '0.01',
  resolvedBy: market.resolvedBy,
  // Protocol V2 markets report resolution in `resolutionStatus`; CTF markets
  // keep their UMA status.
  resolutionStatus: isV2Market(market)
    ? (market.resolutionStatus ?? undefined)
    : market.umaResolutionStatus,
  version: market.version,
});

export type PolymarketTeamLookupFn = (
  league: PredictSportsLeague,
  abbreviation: string,
) => PolymarketApiTeam | undefined;

function isV2Market(market?: PolymarketApiMarket): boolean {
  return market?.version === V2_MARKET_VERSION;
}

/**
 * The Gamma market version decides which field holds the outcome token ids —
 * never the ids themselves (both id fields can be present on a market). A v2
 * market without `positionIds` yields no ids rather than falling back to
 * `clobTokenIds`, so CTF ids can never leak into the Protocol V2 path.
 */
export function parseMarketOutcomeTokenIds(
  market: PolymarketApiMarket,
): string[] {
  if (isV2Market(market)) {
    // The v2 wire returns `positionIds` as a native JSON array; the
    // JSON-encoded string form is accepted for compatibility.
    if (Array.isArray(market.positionIds)) {
      return market.positionIds;
    }
    return market.positionIds ? JSON.parse(market.positionIds) : [];
  }
  const rawTokenIds = market.clobTokenIds;
  return rawTokenIds ? JSON.parse(rawTokenIds) : [];
}

function isVisiblePolymarketMarket(
  market: PolymarketApiMarket,
  hideV2Markets: boolean,
): boolean {
  if (market?.active === false) {
    return false;
  }

  return !hideV2Markets || !isV2Market(market);
}

function isHiddenV2Event(
  event: PolymarketApiEvent,
  visibleMarkets: PolymarketApiMarket[],
): boolean {
  if (visibleMarkets.length > 0) {
    return false;
  }

  return event.markets?.some(isV2Market) === true;
}

export interface ParsePolymarketEventsOptions {
  category: PredictCategory;
  sortMarketsBy?: 'price' | 'ascending' | 'descending';
  teamLookup?: PolymarketTeamLookupFn;
  extendedSportsMarketsLeagues?: string[];
  enabledSportsMarketTypes?: string[];
  /**
   * Drops Protocol V2 markets, and events left empty because every market
   * was v2. Set from the `predictDisablePolymarketV2Markets` kill switch on
   * listing paths only. Defaults to false: v2 markets are shown.
   */
  hideV2Markets?: boolean;
}

export const parsePolymarketEvents = (
  events: PolymarketApiEvent[],
  categoryOrOptions: PredictCategory | ParsePolymarketEventsOptions,
  sortMarketsBy?: 'price' | 'ascending' | 'descending',
): PredictMarket[] => {
  const options: ParsePolymarketEventsOptions =
    typeof categoryOrOptions === 'string'
      ? { category: categoryOrOptions, sortMarketsBy }
      : categoryOrOptions;

  const {
    category,
    teamLookup,
    extendedSportsMarketsLeagues,
    enabledSportsMarketTypes,
    hideV2Markets = false,
  } = options;
  const sortBy = options.sortMarketsBy ?? sortMarketsBy;

  return events.flatMap((event: PolymarketApiEvent) => {
    try {
      const tags = Array.isArray(event.tags) ? event.tags : [];
      const eventLeague = getEventLeague(event, extendedSportsMarketsLeagues);

      const predictTeamLookup: TeamLookup | undefined = teamLookup
        ? (league, abbr) => {
            const apiTeam = teamLookup(league, abbr);
            return apiTeam ? mapApiTeamToPredictTeam(apiTeam) : undefined;
          }
        : undefined;

      const game =
        eventLeague && predictTeamLookup
          ? (buildGameData(event, eventLeague, predictTeamLookup) ?? undefined)
          : undefined;

      const markets = sortMarkets({
        event,
        sortBy,
        isGameEvent: !!game,
      }).filter((market) => isVisiblePolymarketMarket(market, hideV2Markets));

      if (hideV2Markets && isHiddenV2Event(event, markets)) {
        return [];
      }

      // As per Polymarket's team, we should use the first market's description
      // rather than the event's description. The event's description is not
      // guaranteed to be accurate. They also do this on their webbsite.
      //
      // However, we noticed that the above statement is not correct, at least for game events.
      const description = game
        ? event.description
        : (event.markets?.[0]?.description ?? event.description);

      const seriesData =
        event.series?.length > 0
          ? {
              id: event.series[0].id,
              slug: event.series[0].slug,
              title: event.series[0].title,
              recurrence: getSeriesRecurrence(event.series[0]),
            }
          : undefined;

      const outcomes = markets.map((market: PolymarketApiMarket) =>
        parsePolymarketMarket(market, event, game),
      );

      const outcomeGroupingEnabled =
        game &&
        eventLeague &&
        extendedSportsMarketsLeagues?.includes(eventLeague);
      const normalizedEnabledSportsMarketTypes =
        normalizeEnabledSportsMarketTypes(enabledSportsMarketTypes);

      const outcomesForGroups = outcomeGroupingEnabled
        ? filterGroupableOutcomes(outcomes, normalizedEnabledSportsMarketTypes)
        : [];

      const outcomeGroups =
        outcomesForGroups.length > 0
          ? buildOutcomeGroups(outcomesForGroups, eventLeague ?? undefined)
          : undefined;

      const priceToBeat = parseEventPriceToBeat(event);
      const twapWindowSeconds = parseTwapWindowSeconds(markets);
      const cryptoPriceProvider = parseCryptoPriceProvider(event, markets);
      const startTime = event.startTime ?? event.markets?.[0]?.eventStartTime;

      const parsedMarket = {
        id: event.id,
        slug: event.slug,
        providerId: POLYMARKET_PROVIDER_ID,
        title: event.title,
        description,
        image: event.icon,
        status: event.closed
          ? PredictMarketStatus.CLOSED
          : PredictMarketStatus.OPEN,
        active: event.active,
        recurrence: getRecurrence(event.series),
        ...(startTime && { startTime }),
        endDate: event.endDate,
        category,
        tags: tags.map((t) => t.slug),
        outcomes,
        ...(outcomeGroups && { outcomeGroups }),
        liquidity: event.liquidity,
        volume: event.volume,
        game,
        ...(priceToBeat !== undefined && { priceToBeat }),
        ...(twapWindowSeconds !== undefined && { twapWindowSeconds }),
        ...(cryptoPriceProvider && { cryptoPriceProvider }),
        ...(seriesData && { series: seriesData }),
        ...(event.parentEventId !== undefined && {
          parentMarketId: event.parentEventId,
        }),
      } as PredictMarket;
      if (!cryptoPriceProvider) {
        warnDefaultCryptoPriceProvider(
          parsedMarket,
          getResolutionSource(event, markets),
        );
      }

      return [parsedMarket];
    } catch (err) {
      Logger.error(err instanceof Error ? err : new Error(String(err)), {
        feature: 'predict',
        method: 'parsePolymarketEvents',
        eventId: event.id,
      });
      return [];
    }
  });
};

/**
 * Normalizes Polymarket /activity entries to PredictActivity[]
 * Keeps essential metadata used by UI (title/outcome/icon)
 * Note: Lost redeems (activities with no payout) are excluded by the API via excludeLostRedeems parameter
 */
const getPolymarketActivityId = (activity: PolymarketApiActivity): string =>
  [
    activity.transactionHash || 'no-transaction',
    activity.type || 'unknown-type',
    activity.side || 'unknown-side',
    activity.conditionId || 'unknown-condition',
    activity.outcomeIndex ?? 'unknown-outcome-index',
    activity.timestamp ?? 'unknown-timestamp',
    activity.usdcSize ?? 'unknown-size',
    activity.price ?? 'unknown-price',
    activity.title || 'unknown-title',
    activity.outcome || 'unknown-outcome',
  ]
    .map(String)
    .join(':');

export const parsePolymarketActivity = (
  activities: PolymarketApiActivity[],
): PredictActivity[] => {
  if (!Array.isArray(activities)) {
    return [];
  }

  const parsedActivities: PredictActivity[] = activities.map((activity) => {
    // Normalize entry type: TRADE with explicit side => buy/sell, otherwise claimWinnings
    const entryType: 'buy' | 'sell' | 'claimWinnings' =
      activity.type === 'TRADE'
        ? activity.side === 'BUY'
          ? 'buy'
          : activity.side === 'SELL'
            ? 'sell'
            : 'claimWinnings'
        : 'claimWinnings';

    const id = getPolymarketActivityId(activity);
    const timestamp = Number(activity.timestamp ?? Date.now());

    const price = Number(activity.price ?? 0);
    const amount = Number(activity.usdcSize ?? 0);
    const rawSize =
      activity.size === undefined || activity.size === null
        ? undefined
        : Number(activity.size);
    const size =
      rawSize !== undefined && Number.isFinite(rawSize) && rawSize > 0
        ? rawSize
        : undefined;

    const outcomeId = String(activity.conditionId ?? '');
    const marketId = String(activity.conditionId ?? '');
    const outcomeTokenId = Number(activity.outcomeIndex ?? 0);
    const title = String(activity.title ?? 'Market');
    const outcome = activity.outcome ? String(activity.outcome) : undefined;
    const icon = activity.icon as string | undefined;
    const slug = activity.slug ? String(activity.slug) : undefined;
    const eventSlug = activity.eventSlug
      ? String(activity.eventSlug)
      : undefined;
    const netPnlUsd =
      typeof activity.netPnlUsd === 'number' ? activity.netPnlUsd : undefined;
    const totalNetPnlUsd =
      typeof activity.totalNetPnlUsd === 'number'
        ? activity.totalNetPnlUsd
        : undefined;

    const parsedActivity: PredictActivity = {
      id,
      providerId: POLYMARKET_PROVIDER_ID,
      entry:
        entryType === 'claimWinnings'
          ? { type: 'claimWinnings', timestamp, amount }
          : {
              type: entryType,
              timestamp,
              marketId,
              outcomeId,
              outcomeTokenId,
              amount,
              price,
              ...(size !== undefined && { size }),
            },
      title,
      outcome,
      icon,
      slug,
      eventSlug,
      netPnlUsd,
      totalNetPnlUsd,
    } as PredictActivity & {
      title?: string;
      outcome?: string;
      icon?: string;
      slug?: string;
      eventSlug?: string;
      netPnlUsd?: number;
      totalNetPnlUsd?: number;
    };

    return parsedActivity;
  });

  return parsedActivities;
};

export interface FetchEventsResult {
  events: PolymarketApiEvent[];
  category: PredictCategory;
  nextCursor: string | null;
}

const EXACT_QUERY_PARAM_CATEGORIES: readonly PredictCategory[] = ['hot'];

const appendCustomQueryParams = (
  params: URLSearchParams,
  customQueryParams?: string,
): string => {
  const queryParams = params.toString();
  return customQueryParams
    ? `${queryParams}&${customQueryParams}`
    : queryParams;
};

const fetchKeysetEvents = async (
  endpoint: string,
  errorMessage: string,
  malformedMessage = 'Malformed keyset events response',
): Promise<PolymarketApiEventsKeysetResponse> => {
  const response = await fetchWithTimeout(endpoint);

  if (!response.ok) {
    throw new Error(errorMessage);
  }

  const responseData =
    (await response.json()) as PolymarketApiEventsKeysetResponse;

  if (!Array.isArray(responseData.events)) {
    throw new Error(malformedMessage);
  }

  return responseData;
};

export const fetchEventsFromPolymarketApi = async (
  params?: GetMarketsParams,
): Promise<FetchEventsResult> => {
  const { GAMMA_API_ENDPOINT } = getPolymarketEndpoints();

  const {
    category = 'trending',
    limit = 20,
    afterCursor,
    customQueryParams,
  } = params || {};
  DevLogger.log(
    'Getting markets via Polymarket API for category:',
    category,
    'limit:',
    limit,
    'hasAfterCursor:',
    Boolean(afterCursor),
  );

  const queryParams = new URLSearchParams({
    limit: String(limit),
  });

  if (afterCursor) {
    queryParams.set('after_cursor', afterCursor);
  }

  let queryParamsEvents: string;

  const isExactQueryTabWithCustomQuery =
    EXACT_QUERY_PARAM_CATEGORIES.includes(category) && customQueryParams;

  if (isExactQueryTabWithCustomQuery) {
    queryParamsEvents = appendCustomQueryParams(queryParams, customQueryParams);
  } else if (category === 'wimbledon') {
    queryParamsEvents = appendCustomQueryParams(
      queryParams,
      customQueryParams ?? PREDICT_WIMBLEDON_DEFAULT_QUERY_PARAMS,
    );
  } else {
    queryParams.set('active', 'true');
    queryParams.set('archived', 'false');
    queryParams.set('closed', 'false');
    const ascendingCategories: Set<PredictCategory> = new Set(['ending-soon']);
    queryParams.set('ascending', String(ascendingCategories.has(category)));
    queryParams.set('liquidity_min', String(10000.0));
    queryParams.set('volume_min', String(10000.0));

    const categoryParamMap: Record<
      Exclude<PredictCategory, 'wimbledon'>,
      Record<string, string>
    > = {
      trending: { order: 'volume24hr' },
      'ending-soon': { order: 'endDate' },
      new: { order: 'startDate', exclude_tag_id: '102169' },
      sports: { tag_slug: 'sports', order: 'volume24hr' },
      crypto: { tag_slug: 'crypto', order: 'volume24hr' },
      politics: { tag_slug: 'politics', order: 'volume24hr' },
      hot: { order: 'volume24hr' },
    };

    Object.entries(categoryParamMap[category]).forEach(([key, value]) => {
      queryParams.set(key, value);
    });

    queryParamsEvents = appendCustomQueryParams(queryParams, customQueryParams);
  }

  const endpoint = `${GAMMA_API_ENDPOINT}/events/keyset?${queryParamsEvents}`;
  const responseData = await fetchKeysetEvents(
    endpoint,
    'Failed to get markets',
  );

  const events: PolymarketApiEvent[] = responseData.events;

  return {
    events,
    category,
    nextCursor: responseData.next_cursor ?? null,
  };
};

/**
 * The single, centralized place where {@link PredictMarketListParams} are turned
 * into Polymarket `/events/keyset` query params for the generic `listMarkets`
 * path. Keeping this construction in one function (per the API ticket) makes the
 * param mapping easy to audit and test.
 *
 * Mapping rules:
 * - `order`: `volume24hr`/`volume`/`liquidity` -> descending; `ending_soon` -> `order=endDate&ascending=true`; `newest` -> `order=startDate&ascending=false`; `upcoming` -> `order=startDate&ascending=true`; `start_time` -> `order=startTime&ascending=true`. Defaults to `volume24hr` (descending).
 * - `status`: `open` -> `active=true&archived=false&closed=false`; `closed`/`resolved` -> `closed=true`. `resolved` intentionally maps to the same `closed=true` params (no separate server-side filter).
 * - `tags` -> repeated `tag_id`; `tagSlugs` -> repeated `tag_slug`; `excludedTags` -> repeated `exclude_tag_id`; `series` -> repeated `series_id`.
 * - `live` -> `live=true`. `limit` defaults to 20. `afterCursor` -> `after_cursor`.
 * - `queryParams` -> raw query string override; `live`, explicit `order`, `afterCursor`, and start-time overrides are still applied.
 * - `startTimeMinMinutesAgo` -> `start_time_min`.
 * - `search` -> `title_search` (case-insensitive title filter). Composes with cursor pagination, so it stays on this endpoint (kept in the provider layer). Blank/whitespace is ignored (browse mode).
 * - `customQueryParams` overrides matching generated params while preserving repeated values. Pagination and page size remain app-controlled.
 */
const MS_PER_MINUTE = 60 * 1000;

const normalizeRawQueryParams = (queryParams: string): string =>
  queryParams.trim().replace(/^\?/, '');

const applyRawLiveQueryParam = (
  queryParams: URLSearchParams,
  live?: boolean,
): void => {
  if (live === true) {
    queryParams.set('live', 'true');
    queryParams.set('order', 'volume24hr');
    queryParams.set('ascending', 'false');
  } else if (live === false) {
    queryParams.delete('live');
  }
};

type MarketListOrder = NonNullable<PredictMarketListParams['order']>;

const applyOrderQueryParams = (
  queryParams: URLSearchParams,
  order: MarketListOrder,
): void => {
  switch (order) {
    case 'liquidity':
      queryParams.set('order', 'liquidity');
      queryParams.set('ascending', 'false');
      break;
    case 'volume':
      queryParams.set('order', 'volume');
      queryParams.set('ascending', 'false');
      break;
    case 'ending_soon':
      queryParams.set('order', 'endDate');
      queryParams.set('ascending', 'true');
      break;
    case 'newest':
      queryParams.set('order', 'startDate');
      queryParams.set('ascending', 'false');
      break;
    case 'upcoming':
      queryParams.set('order', 'startDate');
      queryParams.set('ascending', 'true');
      break;
    case 'start_time':
      queryParams.set('order', 'startTime');
      queryParams.set('ascending', 'true');
      break;
    case 'volume24hr':
    default:
      queryParams.set('order', 'volume24hr');
      queryParams.set('ascending', 'false');
      break;
  }
};

const applyStartTimeMinQueryParam = ({
  queryParams,
  startTimeMinMinutesAgo,
}: {
  queryParams: URLSearchParams;
  startTimeMinMinutesAgo?: number;
}): void => {
  if (
    startTimeMinMinutesAgo !== undefined &&
    Number.isFinite(startTimeMinMinutesAgo)
  ) {
    queryParams.set(
      'start_time_min',
      new Date(
        Date.now() - startTimeMinMinutesAgo * MS_PER_MINUTE,
      ).toISOString(),
    );
  }
};

export const buildMarketListQueryParams = (
  params: PredictMarketListParams = {},
): URLSearchParams => {
  const {
    queryParams: rawQueryParams,
    tags,
    tagSlugs,
    excludedTags,
    series,
    order,
    status = 'open',
    live,
    limit = 20,
    afterCursor,
    search,
    customQueryParams,
    startTimeMinMinutesAgo,
  } = params;

  if (rawQueryParams?.trim()) {
    const queryParams = new URLSearchParams(
      normalizeRawQueryParams(rawQueryParams),
    );
    applyRawLiveQueryParam(queryParams, live);
    if (order) {
      applyOrderQueryParams(queryParams, order);
    }

    if (queryParams.toString()) {
      applyStartTimeMinQueryParam({
        queryParams,
        startTimeMinMinutesAgo,
      });
      queryParams.delete('after_cursor');
      if (afterCursor) {
        queryParams.set('after_cursor', afterCursor);
      }
      return queryParams;
    }
  }

  const queryParams = new URLSearchParams();

  switch (status) {
    case 'closed':
    case 'resolved':
      // 'resolved' intentionally maps to the same closed=true params (no separate server-side filter).
      queryParams.set('closed', 'true');
      break;
    case 'open':
    default:
      queryParams.set('active', 'true');
      queryParams.set('archived', 'false');
      queryParams.set('closed', 'false');
      break;
  }

  applyOrderQueryParams(queryParams, order ?? 'volume24hr');

  tags?.forEach((tagId) => queryParams.append('tag_id', tagId));
  tagSlugs?.forEach((tagSlug) => queryParams.append('tag_slug', tagSlug));
  excludedTags?.forEach((tagId) => queryParams.append('exclude_tag_id', tagId));
  series?.forEach((seriesId) => queryParams.append('series_id', seriesId));

  if (live) {
    queryParams.set('live', 'true');
  }

  applyStartTimeMinQueryParam({
    queryParams,
    startTimeMinMinutesAgo,
  });

  const trimmedSearch = search?.trim();
  if (trimmedSearch) {
    queryParams.set('title_search', trimmedSearch);
  }

  const customParams = new URLSearchParams(customQueryParams?.trim());
  // Clear generated values first, then append all custom values so repeated
  // parameters override rather than merge with generated defaults.
  const customKeys = new Set<string>();
  customParams.forEach((_value, key) => customKeys.add(key));
  customKeys.forEach((key) => queryParams.delete(key));
  customParams.forEach((value, key) => queryParams.append(key, value));

  queryParams.set('limit', String(limit));
  queryParams.delete('after_cursor');
  if (afterCursor) {
    queryParams.set('after_cursor', afterCursor);
  }

  return queryParams;
};

export interface FetchMarketsResult {
  events: PolymarketApiEvent[];
  nextCursor: string | null;
}

/**
 * Generic, category-free market fetch for the `listMarkets` path. Mirrors
 * {@link fetchEventsFromPolymarketApi} but builds its query exclusively via
 * {@link buildMarketListQueryParams} and returns only `{ events, nextCursor }`.
 */
export const fetchMarketsFromPolymarketApi = async (
  params?: PredictMarketListParams,
): Promise<FetchMarketsResult> => {
  const { GAMMA_API_ENDPOINT } = getPolymarketEndpoints();

  const queryParams = buildMarketListQueryParams(params);

  DevLogger.log('Listing markets via Polymarket API:', queryParams.toString());

  const endpoint = `${GAMMA_API_ENDPOINT}/events/keyset?${queryParams.toString()}`;
  const responseData = await fetchKeysetEvents(
    endpoint,
    'Failed to list markets',
  );

  return {
    events: responseData.events,
    nextCursor: responseData.next_cursor ?? null,
  };
};

/**
 * Minimal shape of a tag returned by Polymarket's Gamma related-tags endpoint.
 * Only the fields we normalize from are typed.
 */
export interface PolymarketRelatedTag {
  id: string | number;
  label?: string;
  slug: string;
  /**
   * Active event count for the tag. `omit_empty=true` only drops globally-empty
   * tags, so a tag can still surface here with zero markets under the applied
   * params; we skip those (see `normalizeRelatedTagsToFilterOptions`).
   */
  activeEventsCount?: number;
}

/**
 * Fetches related/popular tags for a given root slug from the Gamma related-tags
 * endpoint. Use `'all'` for the general Popular Today/Trending list, or a feed's
 * base tag slug (e.g. `'politics'`) for feed-specific related tags.
 *
 * Throws on non-ok / malformed responses so the caller can decide on a
 * best-effort fallback (the provider catches and returns an empty list).
 */
export const fetchRelatedTagsFromPolymarketApi = async (
  slug: string,
): Promise<PolymarketRelatedTag[]> => {
  const { GAMMA_API_ENDPOINT } = getPolymarketEndpoints();

  const endpoint = `${GAMMA_API_ENDPOINT}/tags/slug/${encodeURIComponent(
    slug,
  )}/related-tags/tags?omit_empty=true&status=active`;

  DevLogger.log('Fetching related tags via Polymarket API:', endpoint);

  const response = await fetchWithTimeout(endpoint);

  if (!response.ok) {
    throw new Error(
      `Failed to fetch related tags, request failed: ${response.status}`,
    );
  }

  const data = await response.json();

  if (!Array.isArray(data)) {
    throw new Error('Malformed related-tags response');
  }

  return data as PolymarketRelatedTag[];
};

export interface NormalizeRelatedTagsOptions {
  source: PredictFilterOptionsParams['source'];
  baseParams?: PredictMarketListParams;
  limit?: number;
  /** Stable ids (slugs) already used by static filters; matching options are dropped. */
  existingIds?: Iterable<string>;
}

/**
 * Normalizes raw related tags into {@link PredictFilterOption}s. Each option's
 * `params` are ready to feed straight into `listMarkets` (slug-based, since the
 * related-tags endpoint is slug-only). Dedupes by stable slug/id (not label),
 * drops any in `existingIds`, and applies `limit`.
 */
export const normalizeRelatedTagsToFilterOptions = (
  tags: PolymarketRelatedTag[],
  { source, baseParams, limit, existingIds }: NormalizeRelatedTagsOptions,
): PredictFilterOption[] => {
  const seen = new Set<string>(existingIds ?? []);
  const options: PredictFilterOption[] = [];

  // A filter option is a reusable filter definition, not a paginated request, so
  // never carry a page cursor over from a (possibly reused) feed `baseParams`.
  const filterBaseParams: PredictMarketListParams = { ...baseParams };
  delete filterBaseParams.afterCursor;

  for (const tag of tags) {
    // Check the cap before adding so `limit: 0` yields an empty list.
    if (limit !== undefined && options.length >= limit) {
      break;
    }

    // Skip tags with no active events so empty chips (e.g. "Other") never render.
    // Fail-open: a missing count is kept (best-effort, matches prior behavior).
    // Placed before the limit accounting so empty tags don't consume a slot.
    if (tag?.activeEventsCount === 0) {
      continue;
    }

    const slug = tag?.slug?.trim();
    if (!slug || seen.has(slug)) {
      continue;
    }
    seen.add(slug);

    options.push({
      id: slug,
      label: tag.label?.trim() || slug,
      source,
      // Defaults first so a feed's `baseParams` can override sort/status, but the
      // option's own tag always wins (it defines this filter).
      params: {
        order: 'volume24hr',
        status: 'open',
        ...filterBaseParams,
        tagSlugs: [slug],
      },
    });
  }

  return options;
};

export interface SearchEventsResult {
  events: PolymarketApiEvent[];
  totalResults: number;
}

export const searchEventsFromPolymarketApi = async ({
  q,
  limit = 20,
  page = 1,
}: SearchMarketsParams): Promise<SearchEventsResult> => {
  const { GAMMA_API_ENDPOINT } = getPolymarketEndpoints();

  DevLogger.log('Searching markets via Polymarket API:', {
    hasQuery: Boolean(q),
    limit,
    page,
  });

  const queryParams = new URLSearchParams({
    q,
    type: 'events',
    events_status: 'active',
    sort: 'volume_24hr',
    presets: 'EventsTitle',
    limit_per_type: String(limit),
    page: String(page),
  });

  const endpoint = `${GAMMA_API_ENDPOINT}/public-search?${queryParams.toString()}`;
  const response = await fetchWithTimeout(endpoint);

  if (!response.ok) {
    throw new Error(
      `Failed to search markets, request failed: ${response.status}`,
    );
  }

  const data = await response.json();
  return {
    events: Array.isArray(data?.events) ? data.events : [],
    totalResults: (data?.pagination?.totalResults as number) ?? 0,
  };
};

export interface PolymarketCarouselItem {
  event: PolymarketApiEvent;
  type: string;
  shortName: string;
  options: PolymarketApiMarket[];
}

export const fetchCarouselFromPolymarketApi = async (): Promise<
  PolymarketCarouselItem[]
> => {
  const { HOMEPAGE_CAROUSEL_ENDPOINT } = getPolymarketEndpoints();

  DevLogger.log('Fetching carousel data from:', HOMEPAGE_CAROUSEL_ENDPOINT);

  const response = await fetchWithTimeout(HOMEPAGE_CAROUSEL_ENDPOINT);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch carousel data, request failed: ${response.status}`,
    );
  }
  const data = await response.json();
  const rawItems: PolymarketCarouselItem[] = Array.isArray(data) ? data : [];

  const items = rawItems.map((item) => ({
    ...item,
    event: {
      ...item.event,
      markets: item.event.markets?.map((market) => ({
        ...market,
        outcomes: Array.isArray(market.outcomes)
          ? JSON.stringify(market.outcomes)
          : market.outcomes,
        outcomePrices: Array.isArray(market.outcomePrices)
          ? JSON.stringify(market.outcomePrices)
          : market.outcomePrices,
        clobTokenIds: Array.isArray(market.clobTokenIds)
          ? JSON.stringify(market.clobTokenIds)
          : market.clobTokenIds,
      })),
    },
  }));

  DevLogger.log('Carousel data received:', items.length, 'items');

  return items;
};

export const getMarketDetailsFromGammaApi = async ({
  marketId,
}: {
  marketId: string;
}): Promise<PolymarketApiEvent> => {
  const { GAMMA_API_ENDPOINT } = getPolymarketEndpoints();
  const response = await fetchWithTimeout(
    `${GAMMA_API_ENDPOINT}/events/${marketId}`,
  );

  if (!response.ok) {
    throw new Error(
      `Failed to get market details, request failed: ${response.status}`,
    );
  }

  const responseData = await response.json();
  return responseData as PolymarketApiEvent;
};

export const fetchChildEventsFromGammaApi = async ({
  parentEventId,
}: {
  parentEventId: string | number;
}): Promise<PolymarketApiEvent[]> => {
  const { GAMMA_API_ENDPOINT } = getPolymarketEndpoints();
  const queryParams = new URLSearchParams({
    parent_event_id: String(parentEventId),
    include_children: 'true',
    limit: '100',
  });

  const responseData = await fetchKeysetEvents(
    `${GAMMA_API_ENDPOINT}/events/keyset?${queryParams.toString()}`,
    'Failed to fetch child events',
    'Malformed keyset child events response',
  );

  return responseData.events;
};

export const mergeChildEventsIntoParent = (
  events: PolymarketApiEvent[],
): PolymarketApiEvent => {
  if (events.length === 0) {
    throw new Error('No events to merge');
  }

  const parent = events.find((e) => !e.parentEventId) ?? events[0];
  const children = events.filter((e) => e !== parent);

  if (children.length === 0) {
    return parent;
  }

  const childMarkets = children.flatMap((child) => child.markets ?? []);

  return {
    ...parent,
    markets: [...(parent.markets ?? []), ...childMarkets],
  };
};

/**
 * Per-share prices a binary or 50/50 settle pays: 1 for the winning outcome
 * and 0.5 for each side of a push. Last Fair Market Price (LFMP) settles pay
 * any price in between, so on their own these prices cannot tell a partial
 * payout from a stale last-traded price.
 */
const SETTLED_PAYOUT_PRICES: readonly number[] = [0.5, 1];

/**
 * Lowest price a partial payout is trusted at. Stale loser prices observed
 * mid-settlement (0.0005, 0.005) sit below one cent.
 */
const MIN_PARTIAL_PAYOUT_PRICE = 0.01;

interface PredictPositionStatusInput {
  claimable: boolean;
  cashPnl: number;
  currentValue: number;
  curPrice: number;
  settledLoss?: boolean;
}

/**
 * A redeemable position below break-even at a price other than 0.5 or 1:
 * either an LFMP partial payout or a loser whose price has not settled yet.
 * Only the Data API's `REDEEMABLE_LOST` cohort (`settledLoss`) tells them
 * apart.
 */
export const isPartialPayoutCandidate = ({
  claimable,
  cashPnl,
  currentValue,
  curPrice,
}: PredictPositionStatusInput): boolean =>
  claimable &&
  cashPnl <= 0 &&
  currentValue > 0 &&
  curPrice >= MIN_PARTIAL_PAYOUT_PRICE &&
  !SETTLED_PAYOUT_PRICES.includes(curPrice);

/**
 * Polymarket marks every position in a resolved market `redeemable`, losers
 * included (they redeem for nothing), and flips that flag before it re-pins
 * `curPrice` to the payout. For a few minutes a loser can still carry its last
 * traded price (0.0005 and 0.005 observed in the wild) and a small positive
 * `currentValue`. P&L decides WON. Below break-even, a settled 0.5 or 1 price
 * proves there is something to claim (a push bought above 50c, a winner
 * dragged below cost by fees). Any other price is claimable only when the
 * position is confirmed outside the `REDEEMABLE_LOST` cohort: that keeps LFMP
 * partial payouts claimable without handing a claim CTA to a loser whose price
 * has not settled yet.
 */
export const getPredictPositionStatus = (input: PredictPositionStatusInput) => {
  const { claimable, cashPnl, currentValue, curPrice, settledLoss } = input;
  if (!claimable) {
    return PredictPositionStatus.OPEN;
  }
  if (cashPnl > 0) {
    return PredictPositionStatus.WON;
  }
  if (currentValue > 0 && SETTLED_PAYOUT_PRICES.includes(curPrice)) {
    return PredictPositionStatus.REDEEMABLE;
  }
  if (settledLoss === false && isPartialPayoutCandidate(input)) {
    return PredictPositionStatus.REDEEMABLE;
  }
  return PredictPositionStatus.LOST;
};

const resolveNegRiskOutcomeLabel = (
  position: PolymarketPosition,
  teamLookup?: TeamLookup,
): string | undefined => {
  if (!position.negativeRisk || !position.eventSlug) {
    return undefined;
  }

  const league = SUPPORTED_SPORTS_LEAGUES.find(
    (l) => isDrawCapableLeague(l) && position.eventSlug?.startsWith(`${l}-`),
  );

  if (!league) {
    return undefined;
  }

  const prefix = position.eventSlug + '-';
  if (!position.slug.startsWith(prefix)) {
    return undefined;
  }

  const outcomeToken = position.slug.slice(prefix.length);
  if (!outcomeToken) {
    return undefined;
  }

  if (outcomeToken === 'draw') {
    return 'Draw';
  }

  if (!teamLookup) {
    return outcomeToken.toUpperCase();
  }

  return teamLookup(league, outcomeToken)?.name ?? outcomeToken.toUpperCase();
};

export const parsePolymarketPositions = async ({
  positions,
  teamLookup,
}: {
  positions: PolymarketPosition[];
  teamLookup?: TeamLookup;
}) => {
  const parsedPositions: PredictPosition[] = positions.map(
    (position: PolymarketPosition) => ({
      id: position.asset,
      providerId: POLYMARKET_PROVIDER_ID,
      marketId: position.eventId,
      outcomeId: position.conditionId,
      outcome:
        resolveNegRiskOutcomeLabel(position, teamLookup) ?? position.outcome,
      outcomeTokenId: position.asset,
      outcomeIndex: position.outcomeIndex,
      negRisk: position.negativeRisk,
      amount: position.size,
      price: position.curPrice,
      status: getPredictPositionStatus({
        claimable: position.redeemable,
        cashPnl: position.cashPnl,
        currentValue: position.currentValue,
        curPrice: position.curPrice,
        settledLoss: position.settledLoss,
      }),
      realizedPnl: position.realizedPnl,
      percentPnl: position.percentPnl,
      currentValue: position.currentValue,
      cashPnl: position.cashPnl,
      initialValue: position.initialValue,
      avgPrice: position.avgPrice,
      endDate: position.endDate,
      title: position.title,
      icon: position.icon,
      size: position.size,
      claimable: position.redeemable,
    }),
  );

  return parsedPositions;
};

/**
 * Maps Polymarket Data API v2 position rows (snake_case) to the v1-shaped
 * `PolymarketPosition` DTO consumed by `parsePolymarketPositions`.
 *
 * v2 rows carry no percent P&L, so it is derived from the row's own values
 * using the same formula as the portfolio header (`getPositionsPnl`).
 */
export const mapPolymarketPositionsV2 = (
  rows: PolymarketPositionV2[],
): PolymarketPosition[] =>
  rows.map((row) => {
    const initialValue = row.entry_cost_usdc ?? 0;
    const currentValue = row.current_value ?? 0;
    return {
      conditionId: row.condition_id,
      eventId: row.event_id,
      icon: row.icon,
      title: row.title,
      slug: row.slug,
      eventSlug: row.event_slug,
      size: row.current_size ?? 0,
      outcome: row.outcome,
      outcomeIndex: row.outcome_index,
      cashPnl: row.unrealized_pnl ?? 0,
      curPrice: row.current_price ?? 0,
      currentValue,
      percentPnl:
        initialValue > 0
          ? ((currentValue - initialValue) / initialValue) * 100
          : 0,
      initialValue,
      avgPrice: row.avg_price,
      redeemable: row.redeemable,
      negativeRisk: row.negative_risk,
      realizedPnl: row.realized_pnl,
      endDate: row.end_date,
      asset: row.token_id,
    };
  });

/**
 * Maps Polymarket Data API v2 activity rows (snake_case) to the v1-shaped
 * `PolymarketApiActivity` DTO consumed by `parsePolymarketActivity`.
 *
 * v2 has no server-side equivalent of v1's `excludeLostRedeems` filter, so
 * lost redeems (REDEEM rows with no payout) are dropped here.
 */
export const mapPolymarketActivityV2 = (
  rows: PolymarketActivityV2[],
): PolymarketApiActivity[] =>
  rows
    .filter((row) => !(row.type === 'REDEEM' && (row.usdc_size ?? 0) === 0))
    .map((row) => ({
      type: row.type as PolymarketApiActivity['type'],
      side: row.side,
      size: row.size,
      price: row.price,
      usdcSize: row.usdc_size,
      timestamp: row.timestamp,
      transactionHash: row.transaction_hash,
      conditionId: row.condition_id,
      outcomeIndex: row.outcome_index,
      title: row.title,
      outcome: row.outcome as PolymarketApiActivity['outcome'],
      icon: row.icon,
      slug: row.slug,
      eventSlug: row.event_slug,
    }));

export const encodeRedeemPositions = ({
  collateralToken,
  parentCollectionId,
  conditionId,
  indexSets,
}: {
  collateralToken: string;
  parentCollectionId: string;
  conditionId: string;
  indexSets: (bigint | string | number)[];
}): Hex =>
  new Interface([
    'function redeemPositions(address collateralToken, bytes32 parentCollectionId, bytes32 conditionId, uint256[] indexSets)',
  ]).encodeFunctionData('redeemPositions', [
    collateralToken,
    parentCollectionId,
    conditionId,
    indexSets,
  ]) as Hex;

export const encodeRedeemNegRiskPositions = ({
  conditionId,
  amounts,
}: {
  conditionId: string;
  // amounts should always have length 2, with the first element being the amount of yes tokens to redeem and the
  // second element being the amount of no tokens to redeem
  amounts: (bigint | string | number)[];
}): Hex =>
  new Interface([
    'function redeemPositions(bytes32 _conditionId, uint256[] calldata _amounts)',
  ]).encodeFunctionData('redeemPositions', [conditionId, amounts]) as Hex;

export function encodeClaim(
  conditionId: string,
  negRisk: boolean,
  amounts?: (bigint | string | number)[],
): Hex {
  const contractConfig = getContractConfig(POLYGON_MAINNET_CHAIN_ID);
  if (!negRisk) {
    return encodeRedeemPositions({
      collateralToken: contractConfig.collateral,
      parentCollectionId: HASH_ZERO_BYTES32,
      conditionId,
      indexSets: [1, 2],
    });
  }

  // When negRisk is true, amounts must be provided
  if (!amounts) {
    throw new Error('amounts parameter is required when negRisk is true');
  }

  return encodeRedeemNegRiskPositions({
    conditionId,
    amounts,
  });
}

const BYTES31_HEX_PATTERN = /^0x[a-fA-F0-9]{62}$/u;
const BYTES32_HEX_PATTERN = /^0x[a-fA-F0-9]{64}$/u;

/**
 * Narrows a condition id to the `bytes31` shape the Protocol V2 Router
 * expects. A padded `bytes32` value is accepted only when its final byte is
 * zero; anything else is rejected rather than silently truncated.
 */
export function toBytes31ConditionId(conditionId: string): Hex {
  if (BYTES31_HEX_PATTERN.test(conditionId)) {
    return conditionId as Hex;
  }

  if (
    BYTES32_HEX_PATTERN.test(conditionId) &&
    conditionId.slice(-2).toLowerCase() === '00'
  ) {
    return conditionId.slice(0, -2) as Hex;
  }

  throw new Error(
    `Cannot narrow condition id to bytes31 — expected a bytes31 value or a bytes32 value with a zero final byte, got: ${conditionId}`,
  );
}

/**
 * Encodes the Protocol V2 Router claim call:
 * `redeem(bytes31 conditionId, uint256 outcomeIndex, uint256 amount)`.
 * The Router pulls the position from the caller and returns pUSD in the same
 * transaction, so no pre-transfer is needed. The amount is in 6-decimal base
 * units and the outcome index is 0 for YES or 1 for NO.
 */
export function encodeRouterRedeem({
  conditionId,
  outcomeIndex,
  amount,
}: {
  conditionId: string;
  outcomeIndex: number;
  amount: bigint | string | number;
}): Hex {
  return new Interface([
    'function redeem(bytes31 conditionId, uint256 outcomeIndex, uint256 amount)',
  ]).encodeFunctionData('redeem', [
    toBytes31ConditionId(conditionId),
    outcomeIndex,
    amount,
  ]) as Hex;
}

// Buy previews poll every second; a market's tags do not change between ticks.
const marketTagSlugsCache = new Map<string, Promise<string[]>>();

export const clearMarketTagSlugsCache = () => {
  marketTagSlugsCache.clear();
};

const getMarketTagSlugs = (marketId: string): Promise<string[]> => {
  const cached = marketTagSlugsCache.get(marketId);
  if (cached) {
    return cached;
  }
  const slugs = getMarketDetailsFromGammaApi({ marketId }).then(
    (market) => market.tags?.map((t) => t.slug) ?? [],
  );
  marketTagSlugsCache.set(marketId, slugs);
  slugs.catch(() => marketTagSlugsCache.delete(marketId));
  return slugs;
};

async function waiveFees({
  marketId,
  waiveList,
}: {
  marketId: string;
  waiveList: string[];
}): Promise<boolean> {
  try {
    const slugs = await getMarketTagSlugs(marketId);
    return slugs.some((slug) => waiveList?.includes(slug));
  } catch (error) {
    // A fee-waiver lookup failure must never fail the preview — degrade
    // to standard (non-waived) fees instead.
    DevLogger.log(
      'Polymarket: fee-waiver lookup failed, applying standard fees',
      {
        marketId,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    return false;
  }
}

const isMarketFeeWaived = async ({
  marketId,
  feeCollection,
}: {
  marketId: string;
  feeCollection?: PredictFeeCollection;
}): Promise<boolean> => {
  if (!feeCollection?.enabled) {
    return false;
  }

  return waiveFees({
    marketId,
    waiveList: feeCollection.waiveList,
  });
};

const calculateFeesForCollection = ({
  feeCollection,
  marketFeeWaived,
  userBetAmount,
  waiveMetamaskServiceFee,
}: {
  feeCollection?: PredictFeeCollection;
  marketFeeWaived: boolean;
  userBetAmount: number;
  waiveMetamaskServiceFee: boolean;
}): {
  fees: PredictFees;
  originalFees?: PredictFees;
} => {
  if (!feeCollection?.enabled || marketFeeWaived) {
    return {
      fees: {
        metamaskFee: 0,
        providerFee: 0,
        totalFee: 0,
        totalFeePercentage: 0,
        collector: '0x0',
        executors: [],
        permit2Enabled: false,
      },
    };
  }

  const {
    metamaskFee: metamaskFeeRate,
    providerFee: providerFeeRate,
    collector,
    executors,
    permit2Enabled,
  } = feeCollection;

  const originalMetamaskFee = userBetAmount * metamaskFeeRate;
  const providerFee = userBetAmount * providerFeeRate;
  let metamaskFee = originalMetamaskFee;
  let totalFeePercentage = (metamaskFeeRate + providerFeeRate) * 100;

  if (waiveMetamaskServiceFee) {
    metamaskFee = 0;
    totalFeePercentage = providerFeeRate * 100;
  }

  const fees: PredictFees = {
    metamaskFee,
    providerFee,
    // Rounded to 6 decimals
    totalFee: Math.round((metamaskFee + providerFee) * 1000000) / 1000000,
    totalFeePercentage,
    collector,
    executors: executors ?? [],
    permit2Enabled: permit2Enabled ?? false,
  };

  if (!waiveMetamaskServiceFee) {
    return { fees };
  }

  return {
    fees,
    originalFees: {
      ...fees,
      metamaskFee: originalMetamaskFee,
      // Rounded to 6 decimals
      totalFee:
        Math.round((originalMetamaskFee + providerFee) * 1000000) / 1000000,
      totalFeePercentage: (metamaskFeeRate + providerFeeRate) * 100,
    },
  };
};

/**
 * Calculates the fees charged for an order. A subscription policy waives only
 * the MetaMask fee in `fees` and keeps the unwaived rates in `originalFees`.
 * The market-fee waiver is resolved once and applied to both results.
 *
 * @param feeCollection - Feature-flagged fee configuration.
 * @param feePolicy - Current per-order Predict fee policy.
 * @param marketId - Market used to resolve a waived market fee.
 * @param userBetAmount - Stake or proceeds the service fees apply to.
 * @returns Effective fees, plus the standard fees when a subscription policy applies.
 */
export async function calculateFees({
  feeCollection,
  feePolicy,
  marketId,
  userBetAmount,
}: {
  feeCollection?: PredictFeeCollection;
  feePolicy?: PredictFeePolicy;
  marketId: string;
  userBetAmount: number;
}): Promise<{
  fees: PredictFees;
  /** Standard fees before the membership MetaMask fee waiver. */
  originalFees?: PredictFees;
}> {
  const marketFeeWaived = await isMarketFeeWaived({
    marketId,
    feeCollection,
  });

  return calculateFeesForCollection({
    feeCollection,
    marketFeeWaived,
    userBetAmount,
    waiveMetamaskServiceFee: Boolean(feePolicy),
  });
}

export const getAllowanceCalls = (params: { address: string }) => {
  const { address } = params;
  const chainId = POLYGON_MAINNET_CHAIN_ID;
  const contractConfig = getContractConfig(chainId);
  const calls: OnchainTradeParams[] = [];

  const usdcExchange = encodeApprove({
    spender: contractConfig.exchange,
    amount: ethers.constants.MaxInt256.toString(),
  });
  calls.push({
    data: usdcExchange,
    to: contractConfig.collateral,
    chainId,
    from: address,
    value: '0x0',
  });

  const usdcNegRisk = encodeApprove({
    spender: contractConfig.negRiskExchange,
    amount: ethers.constants.MaxInt256.toString(),
  });

  calls.push({
    data: usdcNegRisk,
    to: contractConfig.collateral,
    chainId,
    from: address,
    value: '0x0',
  });

  const usdcAdapter = encodeApprove({
    spender: contractConfig.negRiskAdapter,
    amount: ethers.constants.MaxInt256.toString(),
  });
  calls.push({
    data: usdcAdapter,
    to: contractConfig.collateral,
    chainId,
    from: address,
    value: '0x0',
  });

  const conditionalExchange = encodeErc1155Approve({
    spender: contractConfig.exchange,
    approved: true,
  });

  calls.push({
    data: conditionalExchange,
    to: contractConfig.conditionalTokens,
    chainId,
    from: address,
    value: '0x0',
  });

  const conditionalNegRisk = encodeErc1155Approve({
    spender: contractConfig.negRiskExchange,
    approved: true,
  });
  calls.push({
    data: conditionalNegRisk,
    to: contractConfig.conditionalTokens,
    chainId,
    from: address,
    value: '0x0',
  });

  const conditionalAdapter = encodeErc1155Approve({
    spender: contractConfig.negRiskAdapter,
    approved: true,
  });
  calls.push({
    data: conditionalAdapter,
    to: contractConfig.conditionalTokens,
    chainId,
    from: address,
    value: '0x0',
  });

  return calls;
};

const parseNumericRpcResult = (res: string): bigint => {
  if (res === '0x') {
    return 0n;
  }

  return BigInt(res);
};

export const getAllowance = async ({
  tokenAddress,
  owner,
  spender,
}: {
  tokenAddress: string;
  owner: string;
  spender: string;
}): Promise<bigint> => {
  const { NetworkController } = Engine.context;
  const networkClientId = NetworkController.findNetworkClientIdByChainId(
    numberToHex(POLYGON_MAINNET_CHAIN_ID),
  );
  const ethQuery = new EthQuery(
    NetworkController.getNetworkClientById(networkClientId).provider,
  );

  // Encode the allowance function call
  const data = new Interface([
    'function allowance(address owner, address spender) external view returns (uint256)',
  ]).encodeFunctionData('allowance', [owner, spender]);

  // Make the contract call
  const res = await query(ethQuery, 'call', [
    {
      to: tokenAddress,
      data,
    },
  ]);

  // Treat empty hex responses as zero to avoid breaking on sparse/mock RPCs.
  const allowance = parseNumericRpcResult(res);
  return allowance;
};

export const getIsApprovedForAll = async ({
  tokenAddress,
  owner,
  operator,
}: {
  tokenAddress: string;
  owner: string;
  operator: string;
}): Promise<boolean> => {
  const { NetworkController } = Engine.context;
  const networkClientId = NetworkController.findNetworkClientIdByChainId(
    numberToHex(POLYGON_MAINNET_CHAIN_ID),
  );
  const ethQuery = new EthQuery(
    NetworkController.getNetworkClientById(networkClientId).provider,
  );

  // Encode the isApprovedForAll function call
  const data = new Interface([
    'function isApprovedForAll(address owner, address operator) external view returns (bool)',
  ]).encodeFunctionData('isApprovedForAll', [owner, operator]);

  // Make the contract call
  const res = await query(ethQuery, 'call', [
    {
      to: tokenAddress,
      data,
    },
  ]);

  // Decode the result - convert hex to boolean
  const isApproved = parseNumericRpcResult(res) !== 0n;
  return isApproved;
};

export const getRawBalance = async ({
  address,
  tokenAddress,
}: {
  address: string;
  tokenAddress: string;
}): Promise<bigint> => {
  const { NetworkController } = Engine.context;
  const networkClientId = NetworkController.findNetworkClientIdByChainId(
    numberToHex(POLYGON_MAINNET_CHAIN_ID),
  );
  const ethQuery = new EthQuery(
    NetworkController.getNetworkClientById(networkClientId).provider,
  );

  const data = new Interface([
    'function balanceOf(address account) external view returns (uint256)',
  ]).encodeFunctionData('balanceOf', [address]);

  const res = await query(ethQuery, 'call', [
    {
      to: tokenAddress,
      data,
    },
  ]);

  return parseNumericRpcResult(res);
};

export const getBalance = async ({
  address,
  tokenAddress,
}: {
  address: string;
  tokenAddress?: string;
}): Promise<number> => {
  const contractConfig = getContractConfig(POLYGON_MAINNET_CHAIN_ID);
  const balance = await getRawBalance({
    address,
    tokenAddress: tokenAddress ?? contractConfig.collateral,
  });

  return Number(balance) / 10 ** COLLATERAL_TOKEN_DECIMALS;
};

const matchBuyOrder = ({
  asks,
  dollarAmount,
}: {
  asks: OrderSummary[];
  dollarAmount: number;
}): { price: number; size: number } | null => {
  if (!asks.length) {
    return null;
  }

  const sharePrice = parseFloat(asks[asks.length - 1].price);

  let quantity = 0;
  let sum = 0;

  for (let i = asks.length - 1; i >= 0; i--) {
    const e = asks[i];
    const entrySize = parseFloat(e.size);
    const entryPrice = parseFloat(e.price);
    if (!Number.isFinite(entrySize) || !Number.isFinite(entryPrice)) {
      continue;
    }
    const entryValue = entrySize * entryPrice;

    if (sum + entryValue <= dollarAmount + Number.EPSILON) {
      quantity += entrySize;
      sum += entryValue;
    } else {
      const remainingAmount = dollarAmount - sum;
      const partialQuantity = remainingAmount / entryPrice;
      quantity += partialQuantity;
      return { price: sharePrice, size: quantity };
    }
  }

  if (Math.abs(sum - dollarAmount) < 1e-8) {
    return {
      price: sharePrice,
      size: quantity,
    };
  }

  return null;
};

const getBuyLiquidity = (asks: OrderSummary[]): number =>
  asks.reduce((total, ask) => {
    const size = parseFloat(ask.size);
    const price = parseFloat(ask.price);

    return Number.isFinite(size) && Number.isFinite(price)
      ? total + size * price
      : total;
  }, 0);

const matchSellOrder = ({
  bids,
  shareAmount,
}: {
  bids: OrderSummary[];
  shareAmount: number;
}): { price: number; size: number; worstPrice: number } => {
  if (!bids.length) {
    throw new Error('no order match');
  }

  const sharePrice = parseFloat(bids[bids.length - 1].price);

  let dollarAmount = 0;
  let sharesMatched = 0;
  // Lowest bid level that contributed shares to the fill.
  let worstPrice = sharePrice;

  for (let i = bids.length - 1; i >= 0; i--) {
    const e = bids[i];
    const entrySize = parseFloat(e.size);
    const entryPrice = parseFloat(e.price);

    if (sharesMatched + entrySize <= shareAmount) {
      sharesMatched += entrySize;
      dollarAmount += entrySize * entryPrice;
      if (entrySize > 0) {
        worstPrice = entryPrice;
      }
    } else {
      const remainingShares = shareAmount - sharesMatched;
      dollarAmount += remainingShares * entryPrice;
      if (remainingShares > 0) {
        worstPrice = entryPrice;
      }
      return { price: sharePrice, size: dollarAmount, worstPrice };
    }
  }

  if (sharesMatched === shareAmount) {
    return {
      price: sharePrice,
      size: dollarAmount,
      worstPrice,
    };
  }

  throw new Error('not enough bids to match user share amount');
};

export const decimalPlaces = (num: number): number => {
  if (Number.isInteger(num)) {
    return 0;
  }

  const arr = num.toString().split('.');
  if (arr.length <= 1) {
    return 0;
  }

  return arr[1].length;
};

export const roundNormal = (num: number, decimals: number): number => {
  if (decimalPlaces(num) <= decimals) {
    return num;
  }
  return Math.round((num + Number.EPSILON) * 10 ** decimals) / 10 ** decimals;
};

export const roundDown = (num: number, decimals: number): number => {
  if (decimalPlaces(num) <= decimals) {
    return num;
  }
  return Math.floor(num * 10 ** decimals) / 10 ** decimals;
};

export const roundUp = (num: number, decimals: number): number => {
  if (decimalPlaces(num) <= decimals) {
    return num;
  }
  return Math.ceil(num * 10 ** decimals) / 10 ** decimals;
};

export const roundOrderAmount = ({
  amount,
  decimals,
}: {
  amount: number;
  decimals: number;
}): number => {
  if (decimalPlaces(amount) > decimals) {
    amount = roundUp(amount, decimals + 4);
    if (decimalPlaces(amount) > decimals) {
      amount = roundDown(amount, decimals);
    }
  }
  return amount;
};

const toDecimalTickSizeString = (value: number): string => {
  const valueAsString = value.toString();

  if (!valueAsString.includes('e')) {
    return valueAsString;
  }

  return value
    .toFixed(COLLATERAL_TOKEN_DECIMALS)
    .replace(/(?:\.0+|(\.\d*?)0+)$/u, '$1');
};

const normalizeTickSizeCandidate = (
  tickSize?: string | number | null,
): string | undefined => {
  if (tickSize === undefined || tickSize === null) {
    return undefined;
  }

  const parsedTickSize = Number(tickSize);

  if (
    !Number.isFinite(parsedTickSize) ||
    parsedTickSize <= 0 ||
    parsedTickSize >= 1
  ) {
    return undefined;
  }

  return toDecimalTickSizeString(parsedTickSize);
};

const getTickSizeDecimalPlaces = (tickSize: string): number => {
  const [, decimalPart = ''] = tickSize.split('.');
  return decimalPart.length;
};

export const getTickSizeRoundConfig = ({
  tickSize,
}: {
  tickSize?: string | number | null;
}): { tickSize: string; roundConfig: RoundConfig } => {
  const normalizedTickSize = normalizeTickSizeCandidate(tickSize);

  if (!normalizedTickSize) {
    throw new Error(
      `Invalid Polymarket tick size: ${String(tickSize ?? 'missing')}`,
    );
  }

  const configuredRoundConfig = ROUNDING_CONFIG[normalizedTickSize];

  if (configuredRoundConfig) {
    return {
      tickSize: normalizedTickSize,
      roundConfig: configuredRoundConfig,
    };
  }

  const priceDecimals = getTickSizeDecimalPlaces(normalizedTickSize);

  return {
    tickSize: normalizedTickSize,
    roundConfig: {
      price: priceDecimals,
      size: 2,
      amount: Math.min(priceDecimals + 2, COLLATERAL_TOKEN_DECIMALS),
    },
  };
};

export const previewOrder = async (
  params: Omit<PreviewOrderParams, 'providerId'> & {
    feeCollection?: PredictFeeCollection;
    isV2?: boolean;
    clobBaseUrl?: string;
  },
): Promise<OrderPreview> => {
  const {
    marketId,
    outcomeId,
    outcomeTokenId,
    side,
    size,
    feeCollection,
    feePolicy,
    isV2,
    clobBaseUrl,
  } = params;

  if (side === Side.BUY) {
    const context = await getBuyPreviewContext({
      marketId,
      outcomeId,
      outcomeTokenId,
      feeCollection,
      feePolicy,
      isV2,
      clobBaseUrl,
    });
    if (!context) {
      throw new Error(PREDICT_ERROR_CODES.PREVIEW_NO_ORDER_MATCH_BUY);
    }

    const preview = buildBuyPreviewFromContext({
      marketId,
      outcomeId,
      outcomeTokenId,
      size,
      context,
    });
    if (!preview) {
      throw new Error(PREDICT_ERROR_CODES.PREVIEW_NO_ORDER_MATCH_BUY);
    }

    return preview;
  }

  const [book, feeRateBps, marketInfo] = await Promise.all([
    getOrderBook({
      tokenId: outcomeTokenId,
      clobVersion: isV2 ? 'v2' : 'v1',
      clobBaseUrl: isV2 ? clobBaseUrl : undefined,
    }),
    Promise.resolve('0'),
    getClobMarketInfoSafe({
      conditionId: outcomeId,
      clobVersion: isV2 ? 'v2' : 'v1',
      clobBaseUrl: isV2 ? clobBaseUrl : undefined,
    }),
  ]);
  if (!book) {
    throw new Error(PREDICT_ERROR_CODES.PREVIEW_NO_ORDER_BOOK);
  }
  const { tickSize, roundConfig } = getTickSizeRoundConfig({
    tickSize: book.tick_size,
  });

  const { bids } = book;
  if (!bids || bids.length === 0) {
    throw new Error(PREDICT_ERROR_CODES.PREVIEW_NO_ORDER_MATCH_SELL);
  }
  const {
    price: bestPrice,
    size: dollarAmount,
    worstPrice: worstFillPrice,
  } = matchSellOrder({
    bids,
    shareAmount: size,
  });
  const makerAmount = roundDown(size, roundConfig.size);
  const takerAmount = roundOrderAmount({
    amount: dollarAmount,
    decimals: roundConfig.amount,
  });

  const preview: OrderPreview = {
    marketId,
    outcomeId,
    outcomeTokenId,
    timestamp: new Date(book.timestamp).getTime(),
    side: Side.SELL,
    positionId: params.positionId,
    sharePrice: bestPrice,
    worstFillPrice,
    maxAmountSpent: makerAmount,
    minAmountReceived: takerAmount,
    slippage: SLIPPAGE_SELL,
    tickSize: parseFloat(tickSize),
    minOrderSize: parseFloat(book.min_order_size),
    negRisk: book.neg_risk,
    feeRateBps,
  };
  const marketFee = calculateConservativeSellMarketFee({
    preview,
    marketInfo,
  });

  const { fees: serviceFees, originalFees: originalServiceFees } =
    await calculateFees({
      feeCollection,
      feePolicy,
      marketId,
      userBetAmount: takerAmount,
    });

  const orderPreview: OrderPreview = {
    ...preview,
    fees: {
      ...serviceFees,
      marketFee,
    },
  };

  if (feePolicy && originalServiceFees) {
    orderPreview.originalFees = {
      ...originalServiceFees,
      marketFee,
    };
  }

  return orderPreview;
};

interface BuyPreviewContext {
  book: OrderBook;
  marketInfo?: ClobMarketInfo;
  effectiveFeesPerDollar: PredictFees;
  originalFeesPerDollar?: PredictFees;
}

async function getBuyPreviewContext({
  marketId,
  outcomeId,
  outcomeTokenId,
  feeCollection,
  feePolicy,
  isV2,
  clobBaseUrl,
}: Omit<PreviewMaxBuyOrderParams, 'availableBalance'> & {
  feeCollection?: PredictFeeCollection;
  isV2?: boolean;
  clobBaseUrl?: string;
}): Promise<BuyPreviewContext | null> {
  const [book, marketInfo] = await Promise.all([
    getOrderBook({
      tokenId: outcomeTokenId,
      clobVersion: isV2 ? 'v2' : 'v1',
      clobBaseUrl: isV2 ? clobBaseUrl : undefined,
    }),
    getClobMarketInfoSafe({
      conditionId: outcomeId,
      clobVersion: isV2 ? 'v2' : 'v1',
      clobBaseUrl: isV2 ? clobBaseUrl : undefined,
    }),
  ]);

  if (!book) {
    throw new Error(PREDICT_ERROR_CODES.PREVIEW_NO_ORDER_BOOK);
  }
  if (!book.asks?.length) {
    return null;
  }

  const calculatedFees = await calculateFees({
    feeCollection,
    feePolicy,
    marketId,
    userBetAmount: 1,
  });

  const { fees: effectiveFeesPerDollar, originalFees: originalFeesPerDollar } =
    calculatedFees;

  return {
    book,
    marketInfo,
    effectiveFeesPerDollar,
    originalFeesPerDollar,
  };
}

function buildBuyPreviewFromContext({
  marketId,
  outcomeId,
  outcomeTokenId,
  size,
  context,
}: Omit<PreviewOrderParams, 'side' | 'positionId'> & {
  context: BuyPreviewContext;
}): OrderPreview | null {
  const { book, marketInfo, effectiveFeesPerDollar, originalFeesPerDollar } =
    context;
  const { tickSize, roundConfig } = getTickSizeRoundConfig({
    tickSize: book.tick_size,
  });
  const match = matchBuyOrder({
    asks: book.asks,
    dollarAmount: size,
  });
  if (!match) {
    return null;
  }
  const { price: bestPrice, size: shareAmount } = match;
  const makerAmount = roundDown(size, roundConfig.size);
  const preview: OrderPreview = {
    marketId,
    outcomeId,
    outcomeTokenId,
    timestamp: new Date(book.timestamp).getTime(),
    side: Side.BUY,
    sharePrice: bestPrice,
    maxAmountSpent: makerAmount,
    minAmountReceived: roundOrderAmount({
      amount: shareAmount,
      decimals: roundConfig.amount,
    }),
    slippage: SLIPPAGE_BUY,
    tickSize: parseFloat(tickSize),
    minOrderSize: parseFloat(book.min_order_size),
    negRisk: book.neg_risk,
    feeRateBps: '0',
  };
  const marketFee = calculateConservativeBuyMarketFee({ preview, marketInfo });
  const metamaskFee = makerAmount * effectiveFeesPerDollar.metamaskFee;
  const providerFee = makerAmount * effectiveFeesPerDollar.providerFee;
  const fees = {
    ...effectiveFeesPerDollar,
    metamaskFee,
    providerFee,
    totalFee: Math.round((metamaskFee + providerFee) * 1000000) / 1000000,
    marketFee,
  };
  const originalFees = originalFeesPerDollar
    ? {
        ...fees,
        metamaskFee: makerAmount * originalFeesPerDollar.metamaskFee,
        totalFee:
          Math.round(
            (makerAmount * originalFeesPerDollar.metamaskFee + providerFee) *
              1000000,
          ) / 1000000,
        totalFeePercentage: originalFeesPerDollar.totalFeePercentage,
      }
    : undefined;

  return {
    ...preview,
    fees,
    ...(originalFees ? { originalFees } : {}),
  };
}

const getBuyAllInCostInCents = (preview: OrderPreview): number =>
  Math.round(getPredictBuyAllInCost(preview) * 100);

/**
 * Finds the largest cent-denominated BUY that is fully fillable from one order
 * book snapshot and whose stake plus fees fits within the available balance.
 */
export const previewMaxBuyOrder = async (
  params: PreviewMaxBuyOrderParams & {
    feeCollection?: PredictFeeCollection;
    isV2?: boolean;
    clobBaseUrl?: string;
  },
): Promise<OrderPreview | null> => {
  const { availableBalance, ...previewParams } = params;
  if (!Number.isFinite(availableBalance) || availableBalance <= 0) {
    return null;
  }

  const context = await getBuyPreviewContext(previewParams);
  if (!context) {
    return null;
  }
  const balanceInCents = Math.floor(availableBalance * 100 + 1e-8);
  const liquidityInCents = Math.floor(
    getBuyLiquidity(context.book.asks) * 100 + 1e-8,
  );
  let low = 0;
  let high = Math.min(balanceInCents, liquidityInCents);
  let maxPreview: OrderPreview | null = null;

  while (low <= high) {
    const candidateInCents = Math.floor((low + high) / 2);
    if (candidateInCents === 0) {
      low = 1;
      continue;
    }

    const preview = buildBuyPreviewFromContext({
      ...previewParams,
      size: candidateInCents / 100,
      context,
    });

    if (preview && getBuyAllInCostInCents(preview) <= balanceInCents) {
      maxPreview = preview;
      low = candidateInCents + 1;
    } else {
      high = candidateInCents - 1;
    }
  }

  return maxPreview;
};
