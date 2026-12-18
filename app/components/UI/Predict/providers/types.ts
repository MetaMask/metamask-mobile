import { KeyringController } from '@metamask/keyring-controller';
import {
  AccountState,
  ConnectionStatus,
  ConnectionStatusCallback,
  CryptoPriceHistoryPoint,
  CryptoPriceUpdateCallback,
  CryptoPriceSubscriptionOptions,
  GameUpdateCallback,
  GeoBlockResponse,
  GetActivityParams,
  GetBalanceParams,
  GetCryptoPriceHistoryParams,
  GetCryptoTargetPriceParams,
  GetMarketsParams,
  GetMarketsResult,
  GetPositionsParams,
  GetPriceHistoryParams,
  GetPriceParams,
  GetPriceResponse,
  GetSeriesParams,
  OrderbookCallback,
  OrderPreview,
  OrderResult,
  PlaceOrderParams,
  PredictActivityPage,
  PredictFees,
  PredictFilterOption,
  PredictFilterOptionsParams,
  PredictMarket,
  PredictMarketListParams,
  PredictMarketListResponse,
  PredictPosition,
  PredictPriceHistoryPoint,
  PreviewMaxBuyOrderParams,
  PreviewOrderParams,
  PriceUpdateCallback,
  SearchMarketsParams,
  UnrealizedPnL,
} from '../types';
import { Hex } from '@metamask/byte-utils';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { PredictFeatureFlags } from '../types/flags';

// Re-export shared types so existing provider-layer imports continue to work
export type {
  AccountState,
  ConnectionStatus,
  ConnectionStatusCallback,
  CryptoPriceUpdateCallback,
  GameUpdateCallback,
  GeoBlockResponse,
  GetActivityParams,
  GetBalanceParams,
  GetMarketsParams,
  GetMarketsResult,
  GetPositionsParams,
  OrderbookCallback,
  OrderPreview,
  OrderResult,
  PlaceOrderParams,
  PredictFees,
  PredictFilterOption,
  PredictFilterOptionsParams,
  PredictMarketListParams,
  PredictMarketListResponse,
  PreviewMaxBuyOrderParams,
  PreviewOrderParams,
  PriceUpdateCallback,
  SearchMarketsParams,
};
export type { PredictFeatureFlags };

export interface Signer {
  address: string;
  signTypedMessage: KeyringController['signTypedMessage'];
  signPersonalMessage: KeyringController['signPersonalMessage'];
}

export interface PrepareDepositParams {
  signer: Signer;
}

export interface GetAccountStateParams {
  ownerAddress: string;
  forceRefresh?: boolean;
}

export interface PrepareWithdrawParams {
  signer: Signer;
}

export interface PrepareDepositResponse {
  chainId: Hex;
  transactions: {
    params: {
      to: Hex;
      data: Hex;
    };
    type?: TransactionType;
  }[];
}

export interface PrepareWithdrawResponse {
  chainId: Hex;
  transaction: {
    params: {
      to: Hex;
      data: Hex;
      gas?: Hex;
    };
    type?: TransactionType;
  };
  predictAddress: Hex;
}

// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface GetPredictWalletParams {}

export interface ClaimOrderParams {
  positions: PredictPosition[];
  signer: Signer;
}

export interface BeforeSignClaimParams {
  transactionMeta: TransactionMeta;
  signer: Signer;
  positions: PredictPosition[];
}

export interface BeforeSignClaimResult {
  updateTransaction?: (transaction: TransactionMeta) => void;
}

export interface PublishClaimParams {
  transactionMeta: TransactionMeta;
  signer: Signer;
  positions: PredictPosition[];
}

export interface PublishClaimResult {
  transactionHash?: string;
  /**
   * How many relayer batches carried the claim. Above one, the transaction's
   * own hash covers only the final batch, so its receipt is a fraction of what
   * the claim paid out.
   */
  batchCount?: number;
}

export interface ClaimOrderResponse {
  chainId: number;
  transactions: {
    params: {
      to: Hex;
      data?: Hex;
      value?: Hex;
    };
    type?: TransactionType;
  }[];
  /**
   * The positions the transactions redeem. Fewer than requested when the
   * provider skipped some (Protocol V2 positions while the kill switch is on).
   */
  positions?: PredictPosition[];
  /**
   * The Gamma market version of each requested position, keyed by outcome id.
   * A missing entry means a CTF position.
   */
  marketVersions?: Record<string, string | undefined>;
}

export interface SignWithdrawParams {
  callData: Hex;
  signer: Signer;
}

export interface SignWithdrawResponse {
  callData: Hex;
  amount: number;
  walletType: AccountState['walletType'];
}

export interface GetWithdrawSimulationParams {
  amountRaw: bigint;
  signer: Signer;
}

/**
 * The withdraw call the owner sends, for gas fee token quotes before signing.
 * `undefined` means the withdraw needs no gas from the owner (for example, a
 * relayer pays).
 */
export type GetWithdrawSimulationResponse =
  | {
      chainId: Hex;
      from: Hex;
      to: Hex;
      data: Hex;
    }
  | undefined;

export interface PredictProvider {
  readonly providerId: string;
  readonly name: string;
  readonly chainId: number;

  getMarkets(params: GetMarketsParams): Promise<GetMarketsResult>;
  listMarkets(
    params: PredictMarketListParams,
  ): Promise<PredictMarketListResponse>;
  listFilterOptions(
    params: PredictFilterOptionsParams,
  ): Promise<PredictFilterOption[]>;
  searchMarkets(
    params: SearchMarketsParams,
  ): Promise<{ markets: PredictMarket[]; totalResults: number }>;
  getCarouselMarkets?(): Promise<PredictMarket[]>;
  getMarketsByIds?(marketIds: string[]): Promise<PredictMarket[]>;
  getMarketDetails(params: { marketId: string }): Promise<PredictMarket>;
  getPriceHistory(
    params: GetPriceHistoryParams,
  ): Promise<PredictPriceHistoryPoint[]>;
  getCryptoPriceHistory?(
    params: GetCryptoPriceHistoryParams,
  ): Promise<CryptoPriceHistoryPoint[]>;
  getCryptoTargetPrice?(
    params: GetCryptoTargetPriceParams,
  ): Promise<number | null>;
  getPrices(params: GetPriceParams): Promise<GetPriceResponse>;

  getPositions(
    params: GetPositionsParams & { address: string },
  ): Promise<PredictPosition[]>;
  getActivity(
    params: GetActivityParams & { address: string },
  ): Promise<PredictActivityPage>;
  getUnrealizedPnL(params: { address: string }): Promise<UnrealizedPnL>;

  previewOrder(
    params: PreviewOrderParams & {
      signer: Signer;
    },
  ): Promise<OrderPreview>;
  previewMaxBuyOrder(
    params: PreviewMaxBuyOrderParams & {
      signer: Signer;
    },
  ): Promise<OrderPreview | null>;
  placeOrder(
    params: PlaceOrderParams & { signer: Signer },
  ): Promise<OrderResult>;

  prepareClaim(params: ClaimOrderParams): Promise<ClaimOrderResponse>;
  beforeSignClaim?(
    params: BeforeSignClaimParams,
  ): Promise<BeforeSignClaimResult | undefined>;
  publishClaim?(params: PublishClaimParams): Promise<PublishClaimResult>;
  /** Redeem settled losers after a confirmed payout, returning confirmed IDs. */
  sweepClaimLosers?(params: {
    positions: PredictPosition[];
    signer: Signer;
  }): Promise<string[]>;
  confirmClaim?(params: { positions: PredictPosition[]; signer: Signer }): void;

  isEligible(): Promise<GeoBlockResponse>;

  prepareDeposit(params: PrepareDepositParams): Promise<PrepareDepositResponse>;
  getAccountState(params: GetAccountStateParams): Promise<AccountState>;
  prepareWithdraw(
    params: PrepareWithdrawParams,
  ): Promise<PrepareWithdrawResponse>;
  signWithdraw?(params: SignWithdrawParams): Promise<SignWithdrawResponse>;
  getWithdrawSimulation?(
    params: GetWithdrawSimulationParams,
  ): Promise<GetWithdrawSimulationResponse>;

  getBalance(params: GetBalanceParams): Promise<number>;

  subscribeToGameUpdates?(
    gameId: string,
    callback: GameUpdateCallback,
  ): () => void;

  subscribeToMarketPrices?(
    tokenIds: string[],
    callback: PriceUpdateCallback,
  ): () => void;

  subscribeToOrderbook?(
    tokenId: string,
    callback: OrderbookCallback,
  ): () => void;

  subscribeToCryptoPrices?(
    symbols: string[],
    callback: CryptoPriceUpdateCallback,
    options?: CryptoPriceSubscriptionOptions,
  ): () => void;

  getMarketSeries?(params: GetSeriesParams): Promise<PredictMarket[]>;

  getConnectionStatus?(): ConnectionStatus;

  subscribeToConnectionStatus?(callback: ConnectionStatusCallback): () => void;
}
