import {
  getPackPartnerCardIdentity,
  getPackPartnerSettlement,
} from '#app/features/Collectibles/providers/pack-partner/utils/network';
import type { Draft } from '@reduxjs/toolkit';
import type { QueryKey } from '@metamask/base-data-service';
import Logger from '#app/util/Logger';
import {
  buybackOfferQuery,
  cardQuery,
  walletCardsBalanceQuery,
  walletCardsQuery,
} from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import type {
  CollectiblesApiCommands,
  PackPartnerReceipt,
} from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import { PACK_PARTNER_TIMINGS } from '#app/features/Collectibles/providers/pack-partner/constants/packPartner';
import {
  type PackPartnerError,
  createPackPartnerError,
  toPackPartnerError,
  toErrorState,
} from '#app/features/Collectibles/providers/pack-partner/services/errors';
import {
  signPackPartnerBuy,
  signPackPartnerBuyback,
  type SnapRequestFn,
} from '#app/features/Collectibles/providers/pack-partner/services/solanaSnap';
import type {
  PackPartnerBuybackOperation,
  PackPartnerCard,
  PackPartnerNftStandard,
  PackPartnerPackRef,
  PackPartnerSaleResult,
  PackPartnerPackOperation,
  PackPartnerPurchaseOptions,
  PackPartnerAccount,
} from '#app/features/Collectibles/providers/pack-partner/types/packPartner';
import {
  patchOperation,
  type OperationPatch,
} from '#app/features/Collectibles/providers/pack-partner/utils/operations';
import { createLimiter, dedupe } from '#app/features/Collectibles/utils/async';
import {
  getDefaultPackPartnerState,
  type PackPartnerState,
} from '#app/features/Collectibles/providers/pack-partner/state';

export interface PackPartnerProviderOptions {
  getState: () => PackPartnerState;
  updateState: (
    recipe: (state: Draft<PackPartnerState>) => void | PackPartnerState,
  ) => void;
  requestSnap: SnapRequestFn;
  invalidateQueries?: (queryKey: QueryKey) => Promise<void>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const openPending = (): PackPartnerError =>
  createPackPartnerError({ code: 'OPEN_PENDING', retryable: true });
const salePending = (): PackPartnerError =>
  createPackPartnerError({ code: 'SALE_PENDING', retryable: true });
const runKey = (address: string, id: string): string => address + ':' + id;
function walletReads(address: string) {
  return [
    walletCardsQuery({ address }).queryKey,
    walletCardsBalanceQuery(address).queryKey,
  ];
}
const RECOVERABLE_STATUSES = new Set<PackPartnerPackOperation['status']>([
  'submitted',
  'paid',
]);

/**
 * Orchestrates the current purchase/open/reveal session using trusted API responses.
 * Collectibles API owns receipts and recovery; the Snap owns signing guards.
 * Switching accounts or resetting the wallet while a command is pending is unsupported.
 */
export class PackPartnerProvider {
  readonly #api: CollectiblesApiCommands;
  readonly #opts: PackPartnerProviderOptions;
  readonly #now: () => number;
  readonly #sleep: (ms: number) => Promise<void>;
  readonly #packRuns = new Map<string, Promise<PackPartnerCard | undefined>>();
  readonly #paymentRuns = new Map<string, Promise<PackPartnerPackOperation>>();
  readonly #batchRuns = new Map<string, Promise<void>>();
  readonly #sales = new Map<string, Promise<PackPartnerSaleResult>>();
  readonly #recoveries = new Map<string, Promise<void>>();

  constructor(
    api: CollectiblesApiCommands,
    options: PackPartnerProviderOptions,
  ) {
    this.#api = api;
    this.#opts = options;
    this.#now = options.now ?? Date.now;
    this.#sleep =
      options.sleep ??
      (async (ms): Promise<void> =>
        new Promise((resolve) => setTimeout(resolve, ms)));
  }

  get state(): PackPartnerState {
    return this.#opts.getState();
  }

  #assertSigningEnabled(): void {
    if (!this.#api.signingEnabled)
      throw createPackPartnerError({ code: 'CONFIGURATION_ERROR' });
  }

  /** Prepare the purchase session; the API supplies each transaction and its identifiers. */
  async generatePack({
    account,
    pack,
    options,
  }: {
    account: PackPartnerAccount;
    pack: PackPartnerPackRef;
    options?: PackPartnerPurchaseOptions;
  }): Promise<string> {
    this.#assertSigningEnabled();

    const quantity = options?.quantity ?? 1;
    if (!Number.isSafeInteger(quantity) || quantity < 1)
      throw createPackPartnerError({ code: 'CONFIGURATION_ERROR' });

    const settlement = getPackPartnerSettlement(pack.assetId);
    const batch = await this.#api.preparePurchase({
      wallet: account.address,
      packType: pack.packType,
      quantity,
      ...(options ? { turbo: options.turbo } : {}),
    });

    // Mobile owns the approved count; the Snap validates each transaction individually.
    // Discard extras before creating session state so completion/recovery cannot use them.
    const transactions = batch.transactions.slice(0, quantity);
    if (transactions.length < quantity)
      throw createPackPartnerError({ code: 'INVALID_RESPONSE' });

    const memos = transactions.map((item) => item.memo);
    const now = this.#now();
    this.#opts.updateState((state) => {
      state.operations[account.address] ??= {};
      for (const item of transactions) {
        state.operations[account.address][item.memo] = {
          memo: item.memo,
          operationId: item.operationId,
          packId: item.packId ?? undefined,
          chainId: settlement?.chainId,
          assetId: pack.assetId,
          transaction: item.transaction,
          packCode: pack.external_id,
          packName: pack.name,
          price: pack.price,
          priceAmount: pack.priceAmount,
          status: 'generated',
          createdAt: now,
          updatedAt: now,
          ...(options
            ? {
                batchId: batch.batchId ?? memos[0],
                batchMemos: memos,
                turbo: options.turbo,
              }
            : {}),
        };
      }
    });
    return memos[0];
  }

  /** Display an indexed purchase selected by the user. The API determines opening eligibility. */
  async prepareIndexedOpening({
    address,
    memo,
    packId,
    packCode,
    packName,
    priceAmount,
    paymentSignature,
    assetId,
    turbo,
  }: {
    address: string;
    memo: string;
    packId: string;
    packCode: string;
    packName: string;
    priceAmount: string;
    paymentSignature: string;
    assetId?: string;
    turbo?: boolean;
  }): Promise<string> {
    const existing = this.state.operations[address]?.[memo];
    if (!existing || existing.status === 'submitted') {
      const now = this.#now();
      this.#opts.updateState((state) => {
        state.operations[address] ??= {};
        state.operations[address][memo] = {
          memo,
          packId,
          signature: paymentSignature,
          ...(assetId ? { assetId } : {}),
          packCode,
          packName,
          priceAmount,
          price: priceAmount,
          status: 'paid',
          createdAt: now,
          updatedAt: now,
          ...(turbo !== undefined ? { turbo } : {}),
        };
      });
    }
    return memo;
  }

  /** Runs payments and openings independently; animations never gate business processing. */
  async completePacks({
    account,
    memo,
  }: {
    account: PackPartnerAccount;
    memo: string;
  }): Promise<void> {
    const operation = this.state.operations[account.address]?.[memo];
    if (!operation) throw createPackPartnerError({ code: 'NOT_FOUND' });
    return dedupe(
      this.#batchRuns,
      runKey(account.address, operation.batchId ?? memo),
      async () => this.#runBatch(account, operation.batchMemos ?? [memo]),
    );
  }

  async #runBatch(account: PackPartnerAccount, memos: string[]): Promise<void> {
    const errors: unknown[] = [];
    // Separate opening lanes: even a slow webhook cannot hold up another payment.
    const openings: Promise<void>[] = new Array<Promise<void>>(4).fill(
      Promise.resolve(),
    );
    let nextOpening = 0;
    let stopSigning = false;
    const limitPayments = createLimiter(openings.length);
    const payAndQueueOpening = async (memo: string): Promise<void> => {
      try {
        const current = this.state.operations[account.address]?.[memo];
        if (stopSigning && current?.status === 'generated') return;
        await this.#payPack(account.address, memo, account.id);

        const lane = nextOpening++ % openings.length;
        openings[lane] = openings[lane]
          .then(async () => {
            await this.completePack({ account, memo });
          })
          .catch((error: unknown) => {
            errors.push(toPackPartnerError(error));
          });
      } catch (error) {
        // Stop starting new signatures after a validation/rejection failure. Already
        // signed payments still settle and open, even when another pack failed.
        if (
          this.state.operations[account.address]?.[memo]?.status === 'generated'
        ) {
          stopSigning = true;
        }
        errors.push(toPackPartnerError(error));
      }
    };
    await Promise.all(
      memos.map(async (memo) =>
        limitPayments(async () => payAndQueueOpening(memo)),
      ),
    );
    await Promise.all(openings);
    if (errors.length) throw errors[0];
  }

  /** Records display progress without changing the purchase or opening lifecycle. */
  markPackRevealed({
    account,
    memo,
    completed = false,
  }: {
    account: PackPartnerAccount;
    memo: string;
    completed?: boolean;
  }): void {
    this.#opts.updateState((state) => {
      const operation = state.operations[account.address]?.[memo];
      if (operation?.status === 'opened') {
        operation.revealed = true;
        if (completed) operation.revealCompleted = true;
      }
    });
  }

  /** Sells only the reviewed card/amount pairs. A failure stops the remaining sales. */
  async sellCards({
    account,
    cards,
  }: {
    account: PackPartnerAccount;
    cards: {
      cardId: string;
      expectedAmount: string;
      nftStandard?: PackPartnerNftStandard;
    }[];
  }): Promise<void> {
    // Stop remaining signatures after a rejection.
    for (const card of cards) {
      if (
        this.state.sales[account.address]?.[card.cardId]?.status === 'completed'
      )
        continue;
      await this.sellCard({ account, ...card });
    }
  }

  /**
   * Moves a purchase forward from wherever it stopped: sign, submit, open.
   * Every transition updates the shared state. Concurrent calls for a memo are shared.
   *
   * @param params - Parameters.
   * @param params.account - Account that owns the operation.
   * @param params.memo - Pack memo.
   * @returns The awarded card.
   */
  // oxlint-disable-next-line typescript/promise-function-async -- Concurrent callers receive the same in-flight promise.
  completePack({
    account,
    memo,
  }: {
    account: PackPartnerAccount;
    memo: string;
  }): Promise<PackPartnerCard | undefined> {
    return dedupe(this.#packRuns, runKey(account.address, memo), async () =>
      this.#runPack(account.address, memo, account.id),
    );
  }

  /**
   * Removes a finished session operation after dismissal. A submitted or paid
   * purchase stays available while its outcome is being resolved.
   *
   * @param params - Parameters.
   * @param params.account - Account that owns the operation.
   * @param params.memo - Pack memo.
   */
  dismissOperation({
    account,
    memo,
  }: {
    account: PackPartnerAccount;
    memo: string;
  }): void {
    this.#opts.updateState((state) => {
      const operations = state.operations[account.address];
      const operation = operations?.[memo];
      if (!operation || RECOVERABLE_STATUSES.has(operation.status)) {
        return;
      }
      const abandoned =
        operation.status === 'generated'
          ? (operation.batchMemos ?? [memo])
          : [memo];
      abandoned.forEach((item) => {
        if (item === memo || operations[item]?.status === 'generated')
          delete operations[item];
      });
      if (Object.keys(operations).length === 0) {
        delete state.operations[account.address];
      }
    });
  }

  /** Refresh only in-flight sessions. Historical purchases are read by the UI from the API. */
  async recoverOperations({ address }: { address: string }): Promise<void> {
    return dedupe(this.#recoveries, address, async () => {
      await Promise.all([
        ...Object.values(this.state.operations[address] ?? {})
          .filter((operation) => operation.status === 'submitted')
          .map(async ({ memo, operationId }) => {
            if (!operationId) return;
            const receipt = await this.#receipt(address, operationId);
            if (receipt) this.#updatePurchase(address, memo, receipt);
          }),
        this.checkSales({ address }),
      ]);
    });
  }

  /** Refresh pending sales in the current session without creating or submitting a transaction. */
  async checkSales({ address }: { address: string }): Promise<void> {
    await Promise.all(
      Object.values(this.state.sales[address] ?? {})
        .filter((sale) => sale.status === 'pending')
        .map(async ({ cardId, operationId }) => {
          if (!operationId) return;
          const receipt = await this.#receipt(address, operationId);
          if (receipt) this.#updateSale(address, cardId, receipt);
        }),
    );
  }

  async #receipt(
    wallet: string,
    operationId: string,
  ): Promise<PackPartnerReceipt | undefined> {
    const { items } = await this.#api.transactions({ wallet, operationId });
    return items[0];
  }

  /** Apply payment progress to the active purchase; never reconstruct server history. */
  #updatePurchase(
    address: string,
    memo: string,
    receipt: PackPartnerReceipt,
  ): void {
    this.#transition(address, memo, {
      status:
        receipt.status === 'confirmed'
          ? 'paid'
          : receipt.status === 'failed'
            ? 'failed'
            : 'submitted',
      signature: receipt.signature,
    });
  }

  #updateSale(
    address: string,
    cardId: string,
    receipt: PackPartnerReceipt,
  ): void {
    this.#opts.updateState((state) => {
      if (receipt.status === 'failed') {
        delete state.sales[address][cardId];
      } else {
        Object.assign(state.sales[address][cardId], {
          status: receipt.status === 'confirmed' ? 'completed' : 'pending',
          amount: receipt.amount,
          signature: receipt.signature,
          updatedAt: this.#now(),
        });
      }
    });
    if (receipt.status === 'confirmed')
      this.#refreshReads([
        ...walletReads(address),
        buybackOfferQuery(cardId).queryKey,
        cardQuery({ cardId }).queryKey,
      ]);
  }
  // oxlint-disable-next-line typescript/promise-function-async -- Concurrent callers receive the same in-flight promise.
  sellCard({
    account,
    cardId,
    expectedAmount,
    nftStandard = 'unknown',
  }: {
    account: PackPartnerAccount;
    cardId: string;
    expectedAmount: string;
    nftStandard?: PackPartnerNftStandard;
  }): Promise<PackPartnerSaleResult> {
    return dedupe(this.#sales, runKey(account.address, cardId), async () => {
      try {
        return await this.#runSale(
          account,
          cardId,
          expectedAmount,
          nftStandard,
        );
      } catch (error) {
        throw toPackPartnerError(error);
      }
    });
  }

  clearState(): void {
    this.#packRuns.clear();
    this.#paymentRuns.clear();
    this.#batchRuns.clear();
    this.#sales.clear();
    this.#recoveries.clear();
    this.#opts.updateState(() => getDefaultPackPartnerState());
  }

  /**
   * Refreshes the reads a terminal outcome changed, without waiting.
   *
   * @param families - Query families to refresh.
   */
  #refreshReads(families: QueryKey[]): void {
    const invalidate = this.#opts.invalidateQueries;
    if (!invalidate) return;
    families.forEach((family) => {
      // Deferred so that even a synchronous failure never fails the outcome.
      Promise.resolve()
        .then(async () => invalidate(family))
        .catch((error: unknown) => {
          Logger.error(
            toPackPartnerError(error),
            'Collectibles: failed to refresh PackPartner reads after an operation',
          );
        });
    });
  }

  async #runPack(
    address: string,
    memo: string,
    accountId: string,
  ): Promise<PackPartnerCard | undefined> {
    try {
      const op = await this.#payPack(address, memo, accountId);

      if (op.status === 'opened') return op.result;
      if (op.status === 'failed')
        throw createPackPartnerError({ code: 'PACK_FAILED' });
      if (op.status === 'expired')
        throw createPackPartnerError({ code: 'PACK_EXPIRED' });
      if (!op.packId) throw createPackPartnerError({ code: 'NOT_FOUND' });
      if (op.status !== 'paid' && op.status !== 'submitted')
        throw openPending();
      this.#assertSigningEnabled();
      // Mark before sending: even a lost response must resume with reads only.
      let result;
      if (op.openingAttempted) {
        result = await this.#api.opening(op.packId);
      } else {
        this.#opts.updateState((state) => {
          state.operations[address][memo].openingAttempted = true;
        });
        result = await this.#api.open(op.packId);
      }
      for (
        let attempt = 1;
        result.status === 'pending' &&
        attempt < PACK_PARTNER_TIMINGS.OPEN_POLL_ATTEMPTS;
        attempt++
      ) {
        await this.#sleep(PACK_PARTNER_TIMINGS.OPEN_POLL_INTERVAL);

        result = await this.#api.opening(op.packId);
      }

      if (result.status === 'pending') throw openPending();
      if (result.status === 'refunded') {
        this.#transition(address, memo, { status: 'failed' });
        throw createPackPartnerError({ code: 'PACK_FAILED' });
      }
      if (result.status === 'turbo_paid') {
        this.#transition(address, memo, {
          status: 'opened',
          turboPayoutAmount: result.amount,
        });
        this.#refreshReads(walletReads(address));
        return undefined;
      }
      const { metadata: _metadata, ...details } = await this.#api.getCard(
        result.cardId,
      );
      const card: PackPartnerCard = {
        ...details,
        ...(result.rarity ? { rarity: result.rarity } : {}),
      };
      this.#transition(address, memo, {
        status: 'opened',
        result: card,
        cardId: card.cardId,
      });
      this.#refreshReads(walletReads(address));
      return card;
    } catch (error) {
      const failure = toPackPartnerError(error);
      if (this.state.operations[address]?.[memo])
        this.#opts.updateState((state) => {
          state.operations[address][memo].error = toErrorState(failure);
        });
      throw failure;
    }
  }

  async #payPack(
    address: string,
    memo: string,
    accountId: string,
  ): Promise<PackPartnerPackOperation> {
    return dedupe(this.#paymentRuns, runKey(address, memo), async () => {
      const op = this.state.operations[address]?.[memo];
      if (!op) throw createPackPartnerError({ code: 'NOT_FOUND' });
      if (op.status === 'generated') {
        this.#assertSigningEnabled();
        if (!op.transaction || !op.operationId || !op.packId || !op.chainId)
          throw createPackPartnerError({ code: 'NOT_FOUND' });
        const signed = await signPackPartnerBuy(this.#opts.requestSnap, {
          accountId,
          scope: op.chainId,
          transaction: op.transaction,
          amount: op.priceAmount,
        });

        this.#transition(address, memo, {
          status: 'submitted',
          signature: signed.signature,
          transaction: undefined,
        });
        const receipt = await this.#api.submit({
          operationId: op.operationId,
          signedTransaction: signed.signedTransaction,
        });

        this.#updatePurchase(address, memo, receipt);
      } else if (op.status === 'submitted' && op.operationId) {
        const receipt = await this.#receipt(address, op.operationId);

        if (receipt) {
          this.#updatePurchase(address, memo, receipt);
        } else {
          throw openPending();
        }
      }
      return this.state.operations[address][memo];
    });
  }

  #transition(address: string, memo: string, patch: OperationPatch): void {
    this.#opts.updateState((state) => {
      state.operations[address][memo] = patchOperation(
        state.operations[address][memo],
        patch,
        this.#now(),
      );
    });
  }

  async #runSale(
    account: PackPartnerAccount,
    cardId: string,
    expectedAmount: string,
    nftStandard: PackPartnerNftStandard,
  ): Promise<PackPartnerSaleResult> {
    this.#assertSigningEnabled();
    const identity = getPackPartnerCardIdentity(cardId);
    if (!identity) throw createPackPartnerError({ code: 'NOT_FOUND' });

    const wallet = account.address;
    const previous = this.state.sales[wallet]?.[cardId];
    if (previous) {
      if (previous.status === 'completed')
        throw createPackPartnerError({ code: 'NOT_FOUND' });
      if (!previous.operationId) throw salePending();
      const receipt = await this.#receipt(wallet, previous.operationId);

      if (!receipt) throw salePending();
      this.#updateSale(wallet, cardId, receipt);
      if (receipt.status === 'failed')
        throw createPackPartnerError({ code: 'SUBMIT_FAILED' });
      if (receipt.status === 'confirmed')
        return { cardId, amount: receipt.amount, signature: receipt.signature };
      throw salePending();
    }
    const prepared = await this.#api.prepareBuyback({ wallet, cardId });
    // UX check: ask for a new review instead of surfacing a Snap rejection.
    // The Snap still enforces the amount the user actually approved.
    if (prepared.amount !== expectedAmount) {
      throw createPackPartnerError({ code: 'OFFER_CHANGED' });
    }

    const signed = await signPackPartnerBuyback(this.#opts.requestSnap, {
      accountId: account.id,
      scope: identity.chainId,
      transaction: prepared.transaction,
      amount: expectedAmount,
      assetAddress: identity.partnerCardId,
      expectedStandard: nftStandard,
    });

    const now = this.#now();
    const pending: PackPartnerBuybackOperation = {
      operationId: prepared.operationId,
      cardId,
      memo: prepared.memo,
      amount: prepared.amount,
      status: 'pending',
      submissionAttempted: true,
      signature: signed.signature,
      createdAt: now,
      updatedAt: now,
    };
    this.#opts.updateState((state) => {
      state.sales[wallet] ??= {};
      state.sales[wallet][cardId] = pending;
    });
    const receipt = await this.#api.submit({
      operationId: prepared.operationId,
      signedTransaction: signed.signedTransaction,
    });

    this.#updateSale(wallet, cardId, receipt);
    if (receipt.status === 'failed')
      throw createPackPartnerError({ code: 'SUBMIT_FAILED' });
    if (receipt.status !== 'confirmed') throw salePending();
    return { cardId, amount: receipt.amount, signature: receipt.signature };
  }
}
