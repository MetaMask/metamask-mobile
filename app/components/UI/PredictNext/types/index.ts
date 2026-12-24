import { PREDICT_MARKET_TYPES } from '../constants';

export type PredictVenueId = string & { readonly __brand: 'PredictVenueId' };
export type PredictEntityId = string & { readonly __brand: 'PredictEntityId' };
export type PredictFeedId = string & { readonly __brand: 'PredictFeedId' };
export type PredictTimestamp = string & {
  readonly __brand: 'PredictTimestamp';
};
/** Decimal string in [0, 1], used for prices and probabilities. */
export type PredictDecimal = string & { readonly __brand: 'PredictDecimal' };
/** Non-negative decimal string with no upper bound, used for money amounts. */
export type PredictAmount = string & { readonly __brand: 'PredictAmount' };
/** Signed decimal string with an optional leading '-', used for PnL. */
export type PredictSignedAmount = string & {
  readonly __brand: 'PredictSignedAmount';
};
/** Signed decimal string in percent units: "-12.5" means -12.5%. */
export type PredictSignedPercent = string & {
  readonly __brand: 'PredictSignedPercent';
};
export type PredictHttpsUrl = string & { readonly __brand: 'PredictHttpsUrl' };
export type PredictHexColor = string & { readonly __brand: 'PredictHexColor' };

export type PredictMarketStatus =
  | 'initialized'
  | 'active'
  | 'inactive'
  | 'closed'
  | 'determined'
  | 'disputed'
  | 'amended'
  | 'finalized';

export type PredictOutcomeSide = 'yes' | 'no';
export type PredictGameSelection = 'home' | 'away' | 'draw';
export type PredictMarketType =
  | (typeof PREDICT_MARKET_TYPES)[keyof typeof PREDICT_MARKET_TYPES]
  | (string & {});
export type PredictMarketGroupType = 'marketSelector' | (string & {});

export interface PredictMarketOption {
  type: 'number';
  value: number;
}

export interface PredictMarketGroup {
  key: string;
  groupType: PredictMarketGroupType;
  marketType?: PredictMarketType;
  option?: PredictMarketOption;
  displayOrder?: number;
  /** The card's title when the client can't name it, such as a Player. */
  label?: string;
}

/** One level of a Market's Event screen placement. Keys are opaque IDs. */
export interface PredictMarketLayoutLevel {
  key: string;
  order: number;
}

/** Where a Market goes on the Event screen: tab › section › subgroup. */
export interface PredictMarketLayout {
  tab: PredictMarketLayoutLevel;
  section: PredictMarketLayoutLevel;
  subgroup?: PredictMarketLayoutLevel;
}

export interface PredictSport {
  id: PredictEntityId;
  label: string;
}

export interface PredictCompetition {
  id: PredictEntityId;
  label: string;
}

export interface PredictTeam {
  name: string;
  abbreviation?: string;
  logoUrl?: PredictHttpsUrl;
  primaryColor?: PredictHexColor;
  /**
   * The direction the logo art points. Absent when the logo has no
   * direction; such a logo is never mirrored.
   */
  logoFacing?: PredictTeamLogoFacing;
}

export type PredictTeamLogoFacing = 'left' | 'right';

/** The order a Game's Teams are listed in. Absent means `away_first`. */
export type PredictGameTeamOrder = 'away_first' | 'home_first';

export type PredictGameStatus =
  | 'scheduled'
  | 'in_progress'
  | 'delayed'
  | 'suspended'
  | 'postponed'
  | 'completed'
  | 'canceled';

/** A tennis Player side, in `PredictGame`'s home/away terms. */
export type PredictTennisSide = 'home' | 'away';

/** Games won in one set, with each side's tiebreak points when one was played. */
export interface PredictTennisSet {
  home: number;
  away: number;
  homeTiebreak?: number;
  awayTiebreak?: number;
}

/**
 * The tennis half of a Game. `PredictGame.score` keeps the sets won per side;
 * this block carries what a tennis scoreboard needs on top of it.
 */
export interface PredictTennis {
  /** For example `ATP`, `WTA`, `ATP Challenger`, `ITF`. */
  tour?: string;
  tournamentName?: string;
  round?: string;
  bestOf?: number;
  /** One entry per set played so far, in order. The last may be in play. */
  sets: readonly PredictTennisSet[];
  /** Points in the current game as shown, for example `15`, `40`, `AD`. */
  currentGame?: { home: string; away: string };
  server?: PredictTennisSide;
  seed?: { home?: number; away?: number };
}

export interface PredictGame {
  status: PredictGameStatus;
  teamOrder?: PredictGameTeamOrder;
  homeTeam: PredictTeam;
  awayTeam: PredictTeam;
  score?: {
    home: string;
    away: string;
  };
  period?: string;
  clock?: string;
  /** Only on tennis Games. */
  tennis?: PredictTennis;
  observedAt: PredictTimestamp;
}

export interface PredictSportsContext {
  sport: PredictSport;
  competition?: PredictCompetition;
  game?: PredictGame;
}

export type PredictMarketHistoryRange =
  | 'LIVE'
  | '1D'
  | '1W'
  | '1M'
  | '1Y'
  | 'ALL';

export interface PredictMarketHistoryPoint {
  timestamp: PredictTimestamp;
  yesPrice: PredictDecimal;
  noPrice: PredictDecimal;
}

export interface PredictMarketHistory {
  venueId: PredictVenueId;
  marketId: PredictEntityId;
  range: PredictMarketHistoryRange;
  observedAt: PredictTimestamp;
  points: readonly PredictMarketHistoryPoint[];
}

export interface PredictOutcome {
  id: PredictEntityId;
  side: PredictOutcomeSide;
  label: string;
  askPrice?: PredictDecimal;
  bidPrice?: PredictDecimal;
  gameSelection?: PredictGameSelection;
}

export interface PredictMarket {
  id: PredictEntityId;
  question: string;
  rules?: string;
  outcomes: readonly [PredictOutcome, PredictOutcome];
  status: PredictMarketStatus;
  /** The side that won. Present once the Market is determined. */
  result?: PredictOutcomeSide;
  group?: PredictMarketGroup;
  layout?: PredictMarketLayout;
  /** The Market's own image, such as a candidate's photo. Absent when the
   * Venue has only placeholder art or the Event's image for it. */
  imageUrl?: PredictHttpsUrl;
  /**
   * Last traded price, yes-side, as of `updatedAt`. Absent when the Market has
   * never traded. Streamed only; the REST read model does not carry it.
   */
  lastPrice?: PredictDecimal;
  /** Contracts traded, not settlement currency. Same unit from REST and stream. */
  volume?: string;
  volume24h?: string;
  createdAt?: PredictTimestamp;
  /**
   * Two sources, two meanings. From REST it is the Venue's market-metadata
   * update time and says nothing about when prices moved. Once a streamed
   * quote has patched this Market it is that quote's observation time, i.e.
   * when `lastPrice` and the outcome prices were last observed.
   */
  updatedAt?: PredictTimestamp;
  opensAt?: PredictTimestamp;
  closesAt?: PredictTimestamp;
  resolvesAt?: PredictTimestamp;
}

export interface PredictSettlementSource {
  name: string;
  url: PredictHttpsUrl;
}

/**
 * A crypto Up/Down round: will the coin's index price end above the price to
 * beat at the window close? The window's own times stay on the Event
 * (`startsAt` is the open time, `closesAt` the close time).
 */
export interface PredictCryptoUpDownWindow {
  kind: 'crypto_up_down';
  /** The coin's ticker, for example `BTC`. */
  coin: string;
  /** Absent from Kalshi just after the open; `null` means "not set yet". */
  priceToBeat: string | null;
  /**
   * The settled index price. `null` (or absent) until Kalshi determines the
   * market, a few seconds after the close. The payout stays on the Market.
   */
  settledPrice?: string | null;
  /** Decimal places to show for index prices. */
  priceDecimals: number;
  indexName: string;
  /** Length of the average that settles the Market. */
  averagingSeconds: number;
  /** The round that opens when this one closes. */
  next?: { eventId: PredictEntityId; opensAt: PredictTimestamp };
}

/** The timed-window context of an Event. A missing value is a standard Event. */
export type PredictEventWindow = PredictCryptoUpDownWindow;

export interface PredictEvent {
  venueId: PredictVenueId;
  id: PredictEntityId;
  title: string;
  subtitle?: string;
  rules?: string;
  startsAt?: PredictTimestamp;
  closesAt?: PredictTimestamp;
  updatedAt?: PredictTimestamp;
  description?: string;
  category?: string;
  volume?: string;
  volume24h?: string;
  imageUrl?: string;
  sports?: PredictSportsContext;
  /** Present on a timed-window Event such as a crypto Up/Down round. */
  window?: PredictEventWindow;
  settlementSources?: readonly PredictSettlementSource[];
  markets: readonly PredictMarket[];
}

export interface FetchFeedParams {
  cursor?: string;
  limit?: number;
}

export interface PredictFeed {
  venueId: PredictVenueId;
  id: PredictFeedId;
  title: string;
  events: readonly PredictEvent[];
  nextCursor?: string;
}

// A type alias so the params satisfy Json as part of a query key.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type FetchSearchParams = {
  /** Free text; every whitespace-separated term must match. */
  q: string;
  limit?: number;
};

/** Ranked, unpaginated Events matching a text query. */
export interface PredictSearchResults {
  venueId: PredictVenueId;
  events: readonly PredictEvent[];
}

export interface PredictVenueStatus {
  venueId: PredictVenueId;
  status: 'available' | 'degraded' | 'unavailable';
  checkedAt: PredictTimestamp;
  /** Backend-owned link for the platform-terms affordance. Absent when the
   * Venue has no agreement to link, in which case no link is rendered. */
  termsUrl?: string;
}

/** A product action a Venue supports. Support is not rollout, Venue Status,
 * eligibility, or Account Readiness; the backend still authorizes every write. */
export const PREDICT_VENUE_ACTIONS = [
  'buy',
  'sell',
  'claim',
  'deposit',
  'withdraw',
] as const;
export type PredictVenueAction = (typeof PREDICT_VENUE_ACTIONS)[number];

/** Which venue deployment the catalog describes. Drives deposit chain and
 * transfer mode in every build. */
export const PREDICT_VENUE_ENVIRONMENTS = ['sandbox', 'production'] as const;
export type PredictVenueEnvironment =
  (typeof PREDICT_VENUE_ENVIRONMENTS)[number];

/**
 * Stable, kebab-case product key for a discovery Feed, for example
 * `nfl-games`. The Predict API owns the vocabulary (PRED-1522), so any
 * kebab-case key a catalog serves is accepted (PRED-1526). A surface section
 * or tab names a key, never a concrete Feed ID; each Venue's catalog maps the
 * keys it supports to its own Feed IDs.
 */
export type PredictFeedKey = string;

export interface PredictExploreSport {
  id: string;
  title: string;
  feed: PredictFeedKey;
  /** Only present when the venue serves this screen. */
  screen?: string;
}

/** One tab of a Feed Screen: it shows the Feed its `feed` key names. */
export interface PredictVenueFeedScreenTab {
  /** Kebab-case, unique within its screen: deep links select a tab by it. */
  id: string;
  /** The server's label, shown when the app has no localized one. */
  title: string;
  /** A Feed key of the same catalog. */
  feed: PredictFeedKey;
}

/** A titled screen of tabs, each on one Feed (PRED-1525). */
export interface PredictVenueFeedScreen {
  /** Kebab-case and unique: deep links use it, and a Category opens the
   * screen whose `id` is its Feed key. */
  id: string;
  title: string;
  subtitle?: string;
  /** The server's design-system icon name, for example `TrendUp`, unchecked
   * against the app's icons. PRED-1611 maps it to an `IconName` for the
   * Category pill. */
  icon?: string;
  /** In display order; never empty. */
  tabs: readonly PredictVenueFeedScreenTab[];
}

/**
 * One PredictNext Home section (PRED-1527). `screen` names the Feed Screen
 * its header opens; the header opens nothing while the Venue's `screens` lack
 * it. Feed keys are keys of the same catalog's `feeds`. A `limit` is how
 * many Events the section shows, from 1 to 10; without it the app decides.
 */
export type PredictHomeSection =
  /** The Trending carousel, ranked from the Games of its source Feeds. */
  | {
      kind: 'trending';
      /** In read order; never empty. */
      sources: readonly PredictFeedKey[];
      /** The server's title; without it the app titles the carousel. */
      title?: string;
      limit?: number;
      screen?: string;
    }
  /** A row of the Games of one Feed. */
  | {
      kind: 'games-row';
      id: string;
      title: string;
      feed: PredictFeedKey;
      screen?: string;
    }
  /** The catalog's `categories`, as chips. */
  | { kind: 'categories' }
  /** A preview of one Feed's first Events. */
  | {
      kind: 'feed-preview';
      id: string;
      title: string;
      feed: PredictFeedKey;
      limit?: number;
      screen: string;
    };

/** PredictNext Home, as the Venue catalog lays it out. */
export interface PredictVenueHome {
  /** In display order; at most eight, reading at most eight Feeds. */
  sections: readonly PredictHomeSection[];
}

/**
 * One location rule of a Venue catalog's `restrictions`. A rule matches a
 * location when the countries are equal and, if the rule has a `region`, the
 * regions are equal. See `venueRestrictions/evaluateVenueRestrictions.ts` for
 * how rules combine.
 */
export type PredictVenueRestriction =
  | {
      /** Allow rules cover whole countries only. */
      effect: 'allow';
      /** ISO 3166-1 alpha-2, upper case: `US`. */
      country: string;
    }
  | {
      effect: 'deny';
      country: string;
      /** ISO 3166-2, upper case, prefixed by `country`: `US-UT`. Absent means
       * the whole country. */
      region?: string;
      /** Event Category IDs the rule blocks. Absent means every Market of
       * the Venue. Never empty. */
      categories?: readonly string[];
    };

/** The support part of a Venue descriptor: the wire shape of the Venue
 * catalog (`GET /v1/venues/{venueId}/catalog`). */
export interface PredictVenueCatalog {
  venueId: PredictVenueId;
  funding?: { deposit: PredictDepositAmountPolicy };
  /** Optional on legacy catalogs; required to enable deposits. */
  environment?: PredictVenueEnvironment;
  actions: readonly PredictVenueAction[];
  feeds: Readonly<Partial<Record<PredictFeedKey, PredictFeedId>>>;
  /** The Venue's Categories in display order, each named by its Feed key.
   * Every key is in `feeds`, and the Category opens on that Feed. */
  categories: readonly PredictFeedKey[];
  exploreSports?: readonly PredictExploreSport[];
  searchSupported: boolean;
  /** The Venue's Feed Screens. Empty when the catalog serves none. */
  screens: readonly PredictVenueFeedScreen[];
  /** PredictNext Home's sections. Undefined when the catalog serves no
   * usable `home`, and Home then shows no Feed sections. */
  home?: PredictVenueHome;
  /** Where the Venue can be traded, in catalog order. Empty when the
   * catalog serves none, and then no location is blocked. */
  restrictions: readonly PredictVenueRestriction[];
}

export interface PredictDepositAmountPolicy {
  minimumAmount: string;
  amountCurrency: 'USD';
  amountDecimals: number;
}

export interface PredictBalance {
  venueId: PredictVenueId;
  currency: 'USD';
  available: PredictAmount;
}

/** A canonical Order intent, discriminated by the Order Action (ADR-0001):
 * a buy spends USD on an Outcome; a sell (Cash Out) offers contracts
 * of a held Position. Every Order has exactly one Action. */
export type PredictOrderPreviewParams =
  | {
      marketId: PredictEntityId;
      side: PredictOutcomeSide;
      action: 'buy';
      /** The entered maximum USD spend, fees included. */
      amount: PredictAmount;
      /** Phone-generated id. The preview stores it as `client_order_id`. */
      idempotencyKey: string;
    }
  | {
      marketId: PredictEntityId;
      side: PredictOutcomeSide;
      action: 'sell';
      /** Contracts to sell, as a positive decimal string in hundredths. */
      contracts: PredictAmount;
      /** Phone-generated id. The preview stores it as `client_order_id`. */
      idempotencyKey: string;
    };

/** Wire-shape twin of PredictOrderPreviewParams for the API transport.
 * Version tolerance (ADR-0001): a buy carries no `action` — a strict
 * deployed schema rejects unknown keys — while a sell carries the
 * `action: 'sell'` discriminator it needs. The adapter maps the canonical
 * union to this shape. */
export type FetchOrderPreviewParams =
  | {
      marketId: string;
      side: PredictOutcomeSide;
      amount: string;
      /** Kalshi buys set this to true to request quotes in hundredths. */
      allowFractionalContracts?: boolean;
      idempotencyKey: string;
    }
  | {
      marketId: string;
      side: PredictOutcomeSide;
      action: 'sell';
      /** Positive decimal string in hundredths. */
      contracts: string;
      idempotencyKey: string;
    };

/** Structured fee component source, keyed by the client into localized
 * labels; the server never sends display strings. */
export type PredictOrderPreviewFeeSource = 'venue' | 'metamask';

export interface PredictOrderPreviewFeeComponent {
  source: PredictOrderPreviewFeeSource;
  amount: PredictAmount;
}

/** Shared header of a server-authoritative Order Preview. All monetary
 * values are quoted by the backend; the client never calculates them. */
interface PredictOrderPreviewBase {
  /** Opaque expiring token binding the quote to the authenticated intent. */
  previewId: string;
  venueId: PredictVenueId;
  marketId: PredictEntityId;
  side: PredictOutcomeSide;
  /** Positive, with at most two decimals. */
  estimatedContracts: number;
  averagePrice: PredictDecimal;
  /** The worst per-contract price the quote walked — the worst ask on a
   * buy, the worst bid on a sell. The commit signs its yes-leg form. */
  limitPrice: PredictDecimal;
  fee: PredictAmount;
  /** Backend-owned breakdown of the fee; present when the backend reports it. */
  feeBreakdown: readonly PredictOrderPreviewFeeComponent[];
  expiresAt: PredictTimestamp;
}

/** A buy Order Preview: estimated cost, fees, and potential return. */
export interface PredictBuyOrderPreview extends PredictOrderPreviewBase {
  action: 'buy';
  /** The entered maximum USD spend, fees included. */
  requestedAmount: PredictAmount;
  /** Estimated cost of the quoted contracts, before the fee. */
  orderAmount: PredictAmount;
  /** The Order amount plus the fee: the total expected debit. Never above
   * requestedAmount. */
  totalDebit: PredictAmount;
  potentialPayout: PredictAmount;
  potentialProfit: PredictSignedAmount;
}

/** A sell (Cash Out) Order Preview: contracts offered, estimated Proceeds,
 * and estimated Net Proceeds. Buy-only fields are absent, not null. */
export interface PredictSellOrderPreview extends PredictOrderPreviewBase {
  action: 'sell';
  /** The requested contract count, in hundredths. */
  requestedContracts: number;
  /** Gross Proceeds the quoted contracts sell for, before fees. */
  estimatedProceeds: PredictAmount;
  /** Proceeds minus the fee: the amount credited to the Venue Account. */
  estimatedNetProceeds: PredictAmount;
}

/** A server-authoritative Order Preview, discriminated by the Order Action.
 * Cross-action fields fail validation at the parse boundary. */
export type PredictOrderPreview =
  | PredictBuyOrderPreview
  | PredictSellOrderPreview;

/** Emitted only by the user's explicit approval of the displayed Preview. */
export interface PredictOrderApproval {
  readonly kind: 'user-approved';
}

/** Venue-neutral bounds checked by the phone for the exact quoted Order. */
export interface PredictOrderReview {
  readonly previewId: string;
  readonly maxCost: string;
  readonly contracts: string;
  readonly payout: string;
  /** Sell proceeds for the full count; partial or no fill can produce less. */
  readonly proceedsIfFullyFilled: string;
}

/** Wire-shape body for committing an approved Order Preview. Strictly the
 * Preview reference only: the backend derives every executable detail from
 * the stored, expiring Order Preview, so the client can never alter Market,
 * Outcome, spend, quantity, price, or fee at commit time. */
export interface FetchOrderCommitParams {
  previewId: string;
}

/** Status of a committed Order operation, as projected by the backend onto
 * the canonical Order Receipt. `pending` and `submitted` are in-progress
 * projections: the backend has accepted the Commit and is still working, so
 * keep observing with the receipt GET, never another POST. `filled` is a
 * complete fill of the quoted
 * contracts. `partially_filled` is a non-zero partial fill: a success
 * rendered with honest partial-fill copy. `not_filled` is the canonical
 * outcome for zero fills; nothing was spent and no Position changed.
 * `rejected` means the Venue refused the Order; nothing was filled.
 * `reconciliation_required` means the backend is still resolving the true
 * outcome; render it like an in-progress status and re-observe with GET.
 * `needs_manual_review` means the order scan is too old to sign. The outcome
 * is unknown; retain its recovery reference without automatic scanning. */
export type PredictOrderReceiptStatus =
  | 'pending'
  | 'submitted'
  | 'filled'
  | 'partially_filled'
  | 'not_filled'
  | 'rejected'
  | 'reconciliation_required'
  | 'needs_manual_review';

/** Why the venue refused the Order. Usually sent with `rejected`, but the
 * backend may attach it to other statuses (e.g. `needs_manual_review`). */
export type PredictOrderRejectionCode =
  | 'insufficient_balance'
  | 'insufficient_position'
  | 'market_closed'
  | 'venue_rejected';

/** Shared header of a committed Order's canonical result. One Order
 * produces exactly one Order Receipt, and repeated Commits of the same
 * `previewId` converge on it. Nullable fill fields are null until the
 * Venue reports them. */
interface PredictOrderReceiptBase {
  /** Durable backend operation identity; stable across repeated Commits. */
  operationId: string;
  /** The committed Order Preview; the idempotency key for re-observation. */
  previewId: string;
  venueId: PredictVenueId;
  marketId: PredictEntityId;
  side: PredictOutcomeSide;
  status: PredictOrderReceiptStatus;
  /** The venue's reason. Usually set on `rejected`; other statuses may carry
   * it too, so analytics reads it only on `rejected` receipts. */
  rejectionCode?: PredictOrderRejectionCode;
  /** Contracts the committed Order Preview quoted; never zero, with at most
   * two decimals. */
  quotedContracts: number;
  /** Venue order identifier once the Venue has produced one. */
  venueOrderId: string | null;
  /** Average fill price in [0, 1]; null until the Venue reports fills. */
  averageFillPrice: PredictDecimal | null;
  /** Legacy fee for the fills; null until the Venue reports fills. */
  fee: PredictAmount | null;
}

/** A buy Order Receipt: what was spent and what exposure it opened. */
export interface PredictBuyOrderReceipt extends PredictOrderReceiptBase {
  action: 'buy';
  /** Quoted maximum USD spend before fees, from the committed Order Preview. */
  requestedMaxSpend: PredictAmount;
  /** Contracts actually filled; null until the Venue reports fills. */
  filledContracts: PredictAmount | null;
  /** Fill cost before fees; null until the Venue reports fills. */
  actualSpend: PredictAmount | null;
  /** Full debit including the charged fee; absent without the unrounded fill cost or fee. */
  actualDebit?: PredictAmount;
  /** Fee charged by the venue, when known. */
  chargedFee?: PredictAmount;
  /** Settlement value of the filled contracts; null for zero fills. */
  payoutExposure: PredictAmount | null;
}

/** A sell (Cash Out) Order Receipt: what was sold and what it credited.
 * Buy-only fields are absent, not null. Fill fields are projected as
 * fixed-point decimal strings, identical across actions. */
export interface PredictSellOrderReceipt extends PredictOrderReceiptBase {
  action: 'sell';
  /** Contracts actually filled; null until the Venue reports fills. */
  filledContracts: PredictAmount | null;
  /** Gross Proceeds of the fills; null for zero fills. */
  actualProceeds: PredictAmount | null;
  /** Proceeds of the fills minus the fee; null for zero fills. */
  netProceeds: PredictAmount | null;
}

/** The canonical result of a committed Order, discriminated by the Order
 * Action. Cross-action fields fail validation at the parse boundary. */
export type PredictOrderReceipt =
  | PredictBuyOrderReceipt
  | PredictSellOrderReceipt;

/** Owner-scoped discovery of financially unresolved operations. */
export interface PredictUnresolvedOrder {
  previewId: string;
  receipt: PredictOrderReceipt;
  createdAt: PredictTimestamp;
  submittedAt: PredictTimestamp | null;
}

export interface PredictUnresolvedOrdersPage {
  operations: readonly PredictUnresolvedOrder[];
  nextCursor?: string;
}

/** How a Withdraw names its amount: one fixed USD figure, or the whole
 * withdrawable balance. */
export type PredictWithdrawMode = 'fixed' | 'sweep_all';

/** Networks a withdrawal can pay out on. */
export type PredictWithdrawNetwork = 'base';

/** Where the payout destination came from: the sandbox wallet this client
 * registered during demo setup, the wallet the user registered with the
 * venue during production setup, or a binding the Venue itself reported. A
 * destination is always read-only; the phone never supplies one. */
export type PredictWithdrawDestinationSource =
  | 'configured_demo'
  | 'venue'
  | 'registered';

export interface PredictWithdrawDestination {
  address: string;
  network: PredictWithdrawNetwork;
  source: PredictWithdrawDestinationSource;
}

/** A Withdraw intent. Exactly one of a fixed USD amount or the whole balance;
 * the client sends no identity, destination, or idempotency key. */
export type PredictWithdrawPreviewParams =
  | { amount: PredictAmount }
  | { sweepAll: true };

/** A server-authoritative Withdraw Quote. The backend resolves the payout
 * destination and the expiry; the response carries no fee. A sweep omits
 * `requestedAmount` rather than nulling it. */
export interface PredictWithdrawPreview {
  /** Opaque expiring token binding the quote to the authenticated intent. */
  previewId: string;
  venueId: PredictVenueId;
  currency: 'USD';
  mode: PredictWithdrawMode;
  /** Present exactly on a `fixed` quote. */
  requestedAmount?: PredictAmount;
  destination: PredictWithdrawDestination;
  expiresAt: PredictTimestamp;
}

/** Status of a committed withdrawal, as projected by the backend. `pending`
 * and `processing` are in-progress: keep observing with the receipt GET,
 * never another POST. `settled` means the funds left; `failed` and `returned`
 * are terminal failures, and `returned` means the funds are back in the
 * account. `rejected` means the Venue refused the withdrawal and nothing was
 * sent. */
export type PredictWithdrawReceiptStatus =
  | 'pending'
  | 'processing'
  | 'settled'
  | 'failed'
  | 'returned'
  | 'rejected';

/** Why the Venue refused a `rejected` withdrawal. */
export type PredictWithdrawRejectionCode =
  | 'insufficient_balance'
  | 'amount_below_minimum'
  | 'step_up_verification_required'
  | 'venue_rejected';

/** The canonical result of a committed withdrawal. One Withdraw produces
 * exactly one receipt, and repeated Commits of the same `previewId` converge
 * on it. `needsManualReview` ends automatic observation: the outcome is
 * unknown and support resolves it. */
export interface PredictWithdrawReceipt {
  /** Durable backend operation identity; stable across repeated Commits. */
  operationId: string;
  /** The committed Withdraw Preview; the idempotency key for re-observation. */
  previewId: string;
  venueId: PredictVenueId;
  currency: 'USD';
  mode: PredictWithdrawMode;
  status: PredictWithdrawReceiptStatus;
  /** Present exactly on a `rejected` receipt, and always present there. */
  rejectionCode?: PredictWithdrawRejectionCode;
  needsManualReview: boolean;
  /** Present exactly on a `fixed` receipt. */
  requestedAmount?: PredictAmount;
  /** The amount the Venue reports as withdrawn; null until it reports one. */
  withdrawnAmount: PredictAmount | null;
  /** Venue transfer identifier once the Venue has produced one. */
  venueTransferId: string | null;
  destination: PredictWithdrawDestination;
  createdAt: PredictTimestamp;
  resolvedAt: PredictTimestamp | null;
}

export interface FetchPortfolioPageParams {
  cursor?: string;
  limit?: number;
}

/** `opened` pages by status group, then newest holding first. `value` is
 * the unpaginated top `limit` Positions by current value. */
export type PredictPositionsSort = 'opened' | 'value';

export interface FetchPositionsParams extends FetchPortfolioPageParams {
  /** Subset of statuses to read; all statuses when absent. */
  status?: PredictPositionStatus[];
  sort?: PredictPositionsSort;
}

/**
 * Catalog-derived presentation data for an account-scoped entry. Present only
 * when the entry's Market exists in the canonical catalog; a missing match
 * omits the context and the entry is never enriched from tickers or labels.
 */
export interface PredictEntryContext {
  eventId: PredictEntityId;
  eventTitle: string;
  marketQuestion: string;
  /** Label of the held, traded, or settled Outcome. */
  outcomeLabel: string;
  /** The most specific approved image: the Market's, else the Event's. */
  imageUrl?: PredictHttpsUrl;
  /**
   * Ordered, display-ready parts naming the Market beyond its Outcome, such
   * as `["Josh Jacobs", "60+"]` for a threshold line whose Outcome label is
   * only "Yes" or "No". Absent when the Outcome label names it alone.
   */
  marketLabels?: string[];
}

/** `open` until the Market's result is determined. `claimable` needs a
 * Claim to pay out; `settled` needs no user action. Only advances. */
export type PredictPositionStatus = 'open' | 'claimable' | 'settled';

/**
 * One held Outcome, valued by the backend. Valuation fields are absent, never
 * zero, when the backend has no authoritative source for them.
 */
export interface PredictPosition {
  venueId: PredictVenueId;
  marketId: PredictEntityId;
  side: PredictOutcomeSide;
  status: PredictPositionStatus;
  /** Exact decimal shares, always greater than zero. */
  shares: PredictAmount;
  /** Fee-exclusive average execution price of the held shares. Absent when
   * the backend's Order ledger cannot account for the holding. */
  averagePrice?: PredictDecimal;
  /** Fee-exclusive cost of the held shares, `averagePrice` × `shares`: fees
   * never enter PnL. Absent when the backend's Order ledger cannot account
   * for the holding. */
  costBasis?: PredictAmount;
  /** USD at a fresh best Bid (`open`) or the determined payout (resolved).
   * Absent without an authoritative price. */
  currentValue?: PredictAmount;
  /** `currentValue` − `costBasis`; present only with both. Fees are
   * excluded, so an unmoved price shows no loss. */
  unrealizedPnl?: PredictSignedAmount;
  /** `unrealizedPnl` / `costBasis` × 100; absent with no PnL or a zero cost
   * basis. */
  unrealizedPnlPercent?: PredictSignedPercent;
  context?: PredictEntryContext;
}

/**
 * Totals over every holding, computed by the backend, never from a loaded
 * Positions page. When `complete` is false the sums cover only the valued
 * holdings and are lower bounds.
 */
export interface PredictPortfolioSummary {
  venueId: PredictVenueId;
  currency: 'USD';
  /** The same value the Balance read returns. */
  availableBalance: PredictAmount;
  /** Σ `currentValue` of `open` and `settled` Positions that have one. */
  positionsValue: PredictAmount;
  /** Σ `currentValue` of `claimable` Positions; "0" without Claims. */
  claimableValue: PredictAmount;
  /** `availableBalance` + `positionsValue` + `claimableValue`, exactly. */
  totalValue: PredictAmount;
  /** Over `open` Positions with a current value; "0" when there are none. */
  unrealizedPnl: PredictSignedAmount;
  /** Absent when the cost basis of those Positions sums to zero. */
  unrealizedPnlPercent?: PredictSignedPercent;
  asOf: PredictTimestamp;
  /** True only when every holding was traversed and valued. */
  complete: boolean;
}

interface PredictActivityEntryBase {
  venueId: PredictVenueId;
  /** Opaque and stable; `(venueId, id)` is the entry's identity. */
  id: PredictEntityId;
  /** The traded or settled Outcome. */
  marketId: PredictEntityId;
  side: PredictOutcomeSide;
  /** Trade: filled shares. Settlement: shares net held at Settlement. */
  shares: PredictAmount;
  /** Trade: the Order's last Fill. Settlement: the Venue settlement time. */
  timestamp: PredictTimestamp;
  context?: PredictEntryContext;
}

/** The executed part of one Order: its Fills aggregated. The action comes
 * from the backend's own Order records, never from a Venue Fill. */
export interface PredictTradeEntry extends PredictActivityEntryBase {
  type: 'trade';
  action: 'buy' | 'sell';
  /** Fee-exclusive VWAP of the Order's Fills. */
  price: PredictDecimal;
  /** A buy's fill cost plus the legacy fee, or a sell's proceeds net of it. */
  amount: PredictAmount;
  fee: PredictAmount;
  /** Buy only: full debit against the venue balance, when known. */
  actualDebit?: PredictAmount;
  /** Buy only: fee charged by the venue, when known. */
  chargedFee?: PredictAmount;
  /** Sells only: `amount`, net of the sell fee, minus the fee-exclusive cost
   * basis of the sold shares. Absent on buys, and when that cost basis
   * cannot be established. */
  realizedPnl?: PredictSignedAmount;
}

export type PredictSettlementResult = 'yes' | 'no' | 'scalar';

/** One Market's Settlement, for the side the Predict User net held. */
export interface PredictSettlementEntry extends PredictActivityEntryBase {
  type: 'settlement';
  /** The Market's result, which is often not the held side. */
  result: PredictSettlementResult;
  /** USD credited by the Settlement; "0" for a losing Position. */
  proceeds: PredictAmount;
  /** `proceeds` minus the fee-exclusive cost basis of the settled shares.
   * Absent only when that cost basis cannot be established. */
  realizedPnl?: PredictSignedAmount;
}

/** Ordered by `timestamp` descending, then `trade` before `settlement`, then
 * `id` ascending. */
export type PredictActivityEntry = PredictTradeEntry | PredictSettlementEntry;

export interface PredictPositionsPage {
  venueId: PredictVenueId;
  positions: PredictPosition[];
  nextCursor?: string;
}

export interface PredictActivityPage {
  venueId: PredictVenueId;
  activity: PredictActivityEntry[];
  /** Opaque continuation; it can be present even when activity is empty. */
  nextCursor?: string;
  /** Present when the page reaches history the Venue has archived:
   * Settlements before this instant may be missing. Trades stay complete. */
  settlementsCompleteFrom?: PredictTimestamp;
  /** Explicit demo-only Trades fallback. Production permission failures are
   * errors, not a successful page with silently missing Settlements. */
  settlementsDegradedReason?: 'venue_permission_denied';
}

/**
 * The statuses a deposit shows the app. Each covers one or more statuses the
 * backend stores (va-mmcx-predict-api `docs/FUNDING.md`). Only `failed` is
 * final. A `cancelled` deposit moves on when a transfer turns up after it, a
 * `completed` one goes to `under_review` when the credited transfer fails or
 * is returned, and support moves an `under_review` one to `completed` or
 * `failed`.
 */
export type PredictDepositStatus =
  | 'awaiting_transfer'
  | 'processing'
  | 'completed'
  | 'cancelled'
  | 'failed'
  | 'under_review';

/** A `0x`-prefixed EVM address or transaction hash. */
export type PredictHex = `0x${string}`;

/** An unknown wire value is kept distinct from a missing signature type. */
export type PredictDepositSignatureType = 'JWT' | 'unsupported';

/**
 * The Funding Plan: send exactly `amount` of the token at `tokenContract` on
 * `chainId` to `depositAddress` before `planExpiresAt`. Typed fields only,
 * never transaction data. The venue cannot settle a different amount without
 * manual work.
 */
export interface PredictFundingPlan {
  chainId: number;
  tokenContract: PredictHex;
  /** USD, two decimals. The token is a USD stablecoin. */
  amount: PredictAmount;
  depositAddress: PredictHex;
  planExpiresAt: PredictTimestamp;
  /** The venue's deposit ID, not Predict's operation ID. */
  venueDepositId?: string | null;
  /** The compact JWS for this destination, unchanged from the venue. */
  signature?: string | null;
  signatureType?: PredictDepositSignatureType | null;
}

/**
 * The values the device signs for a new deposit. Never request bytes: the
 * phone renders the request from its signing profile.
 */
export interface PredictDepositSignRequest {
  kind: 'sign_request';
  amountCents: number;
  clientOperationId: string;
}

/**
 * What the app does next for a deposit. The set is closed: the app has one
 * fixed handler per kind and stops on a kind it does not know. There is no
 * generic "sign these bytes" or "send this transaction" step.
 */
export type PredictDepositNextStep =
  /** Only the unsigned create call answers it, before a deposit exists. */
  | PredictDepositSignRequest
  | ({ kind: 'wallet_transfer' } & PredictFundingPlan)
  /** The backend is working on it. Read the deposit again later. */
  | { kind: 'wait'; reason?: string }
  | { kind: 'done' }
  /** Support has to look at it. Show the reference and never retry. */
  | { kind: 'review'; supportReference: string };

/** A deposit's own next step: a deposit never asks to be signed. */
export type PredictDepositOperationStep = Exclude<
  PredictDepositNextStep,
  PredictDepositSignRequest
>;

/** One deposit operation, as the funding routes return it. */
export interface PredictDepositOperation {
  /** The backend's operation ID, not the venue's deposit ID. */
  operationId: PredictEntityId;
  status: PredictDepositStatus;
  /** The USD amount the user asked to deposit, two decimals. */
  amount: PredictAmount;
  chainId: number;
  tokenContract: PredictHex;
  /** Null until the venue returns an address. Several deposits can share
   * one address. */
  depositAddress: PredictHex | null;
  /** Null until the venue returns an address. The backend's deadline. */
  planExpiresAt: PredictTimestamp | null;
  /** Set once the transfer hash is reported. */
  txHash: PredictHex | null;
  createdAt: PredictTimestamp;
  actions?: { cancellable: boolean; resumable: boolean };
  serverTime?: PredictTimestamp;
  /** Local clock when this response was parsed, not when it was consumed. */
  receivedAt?: number;
  /** Null once the deposit needs nothing more from the app: it failed or was
   * cancelled. */
  next: PredictDepositOperationStep | null;
}

/**
 * What starting a deposit answers: the values to sign, or the deposit the
 * same `clientOperationId` already created.
 */
export type PredictDepositStart =
  | { kind: 'sign_request'; signRequest: PredictDepositSignRequest }
  | { kind: 'deposit'; deposit: PredictDepositOperation };

/** Starts a deposit. `clientOperationId` is a UUID v4 the app makes once per
 * deposit; it is the idempotency key the device signs. */
export interface PredictDepositParams {
  /** USD, at least 1, at most two decimals. */
  amount: PredictAmount;
  clientOperationId: string;
}

/** The deposit's transfer, reported from the user's wallet. */
export interface PredictDepositTransferParams {
  txHash: PredictHex;
  chainId: number;
}

/** The explicit user approval that lets a deposit request be signed. */
export interface PredictDepositApproval {
  kind: 'user-approved';
}

export interface PredictReadOptions {
  signal?: AbortSignal;
}

export interface PredictQueryDescriptor<TKey extends readonly unknown[]> {
  queryKey: TKey;
  family: readonly unknown[];
  staleTime: number;
  scope: 'venue';
}
