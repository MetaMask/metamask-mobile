import { HttpError } from '@metamask/controller-utils';
import { createDeferredPromise } from '@metamask/utils';
import { SolScope } from '@metamask/keyring-api';
import type { ApiCard } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import type {
  CollectiblesApiCommands,
  PackPartnerReceipt,
} from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import {
  PackPartnerProvider,
  type PackPartnerProviderOptions,
} from '#app/features/Collectibles/providers/pack-partner/PackPartnerProvider';
import {
  getDefaultPackPartnerState,
  type PackPartnerState,
} from '#app/features/Collectibles/providers/pack-partner/state';

const account = { id: 'account-id', address: 'buyer' };
const pack = {
  external_id: 'pokemon_25',
  packType: 'pack_partner:pokemon_25',
  name: 'Pokémon',
  price: '25000000',
  priceAmount: '25000000',
  assetId: `${SolScope.Devnet}/token:Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr`,
};
const prepared = {
  chainId: SolScope.Devnet as const,
  operationId: 'op-1',
  packId: 'pack-1',
  memo: 'memo',
  transaction: 'unsigned',
  amount: pack.priceAmount,
};
const receipt: PackPartnerReceipt = {
  operationId: prepared.operationId,
  packId: prepared.packId,
  memo: prepared.memo,
  wallet: account.address,
  amount: prepared.amount,
  signature: 'signature',
  kind: 'purchase',
  status: 'confirmed',
  packType: 'pack_partner:pokemon_25',
  cardId: null,
  createdAt: '2026-01-01T10:00:00Z',
};
const card: ApiCard = {
  cardId: `pack_partner:${SolScope.Devnet}:mint`,
  external_id: 'mint',
  name: 'Pikachu',
  imageUrl: 'card.png',
  thumbnailUrl: null,
  insuredValue: '50000000',
  grade: null,
  acquiredAt: null,
  category: null,
  categoryId: null,
  rarity: 'epic',
  nftStandard: null,
  metadata: null,
};

function setup(
  signingEnabled = true,
  invalidateQueries?: PackPartnerProviderOptions['invalidateQueries'],
): {
  api: jest.Mocked<CollectiblesApiCommands>;
  provider: PackPartnerProvider;
  requestSnap: jest.Mock;
} {
  const api: jest.Mocked<CollectiblesApiCommands> = {
    signingEnabled,
    preparePurchase: jest
      .fn()
      .mockResolvedValue({ batchId: null, transactions: [prepared] }),
    prepareBuyback: jest.fn().mockResolvedValue(prepared),
    submit: jest.fn().mockResolvedValue(receipt),
    transactions: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
    open: jest.fn().mockResolvedValue({
      packId: prepared.packId,
      status: 'opened',
      cardId: card.cardId,
    }),
    opening: jest.fn(),
    getCard: jest.fn().mockResolvedValue(card),
  };
  const requestSnap = jest.fn().mockResolvedValue({
    signedTransaction: 'signed',
    signature: receipt.signature,
  });
  let state = getDefaultPackPartnerState();
  const provider = new PackPartnerProvider(api, {
    getState: (): PackPartnerState => state,
    updateState: (recipe): void => {
      state = recipe(state) ?? state;
    },
    requestSnap,
    invalidateQueries,
    sleep: jest.fn().mockResolvedValue(undefined),
  });
  return { api, provider, requestSnap };
}

describe('PackPartnerProvider API workflow', () => {
  it('resumes with opening reads after the card fetch fails', async () => {
    const { api, provider, requestSnap } = setup();
    const memo = await provider.generatePack({ account, pack });
    api.getCard.mockRejectedValueOnce(new HttpError(503));
    api.opening.mockResolvedValue({
      packId: prepared.packId,
      status: 'opened',
      cardId: card.cardId,
    });
    await expect(
      provider.completePack({ account, memo }),
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: true,
    });

    const result = await provider.completePack({ account, memo });

    expect(result).toMatchObject({ cardId: card.cardId });
    expect(api.open).toHaveBeenCalledTimes(1);
    expect(api.opening).toHaveBeenCalledWith(prepared.packId);
    expect(api.getCard).toHaveBeenCalledTimes(2);
    expect(api.submit).toHaveBeenCalledTimes(1);
    expect(requestSnap).toHaveBeenCalledTimes(1);
  });

  it('reads the opening outcome after losing the command response', async () => {
    const { api, provider } = setup();
    const memo = await provider.generatePack({ account, pack });
    api.open.mockRejectedValueOnce(new HttpError(503));
    api.opening.mockResolvedValue({
      packId: prepared.packId,
      status: 'turbo_paid',
      amount: '27000000',
    });
    await expect(
      provider.completePack({ account, memo }),
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: true,
    });

    await provider.completePack({ account, memo });

    expect(api.open).toHaveBeenCalledTimes(1);
    expect(api.opening).toHaveBeenCalledTimes(1);
    expect(provider.state.operations[account.address][memo].status).toBe(
      'opened',
    );
  });

  it('keeps an unresolved opening resumable after polling ends', async () => {
    const { api, provider } = setup();
    const memo = await provider.generatePack({ account, pack });
    api.open.mockResolvedValue({ packId: prepared.packId, status: 'pending' });
    api.opening.mockResolvedValue({
      packId: prepared.packId,
      status: 'pending',
    });
    await expect(
      provider.completePack({ account, memo }),
    ).rejects.toMatchObject({ code: 'OPEN_PENDING' });
    api.opening.mockResolvedValue({
      packId: prepared.packId,
      status: 'opened',
      cardId: card.cardId,
    });

    await provider.completePack({ account, memo });

    expect(api.open).toHaveBeenCalledTimes(1);
    expect(provider.state.operations[account.address][memo].status).toBe(
      'opened',
    );
  });

  it('excludes raw NFT metadata from session state', async () => {
    const { api, provider } = setup();
    const memo = await provider.generatePack({ account, pack });
    api.getCard.mockResolvedValue({
      ...card,
      metadata: { nested: { attributes: ['raw'] } },
    });

    const result = await provider.completePack({ account, memo });

    expect(result).not.toHaveProperty('metadata');
    expect(
      provider.state.operations[account.address][memo].result,
    ).not.toHaveProperty('metadata');
    expect(result).toMatchObject({ cardId: card.cardId, name: card.name });
  });

  it('requires a new review when the buyback offer changes', async () => {
    const { api, provider, requestSnap } = setup();
    api.prepareBuyback.mockResolvedValue({ ...prepared, amount: '24000000' });

    const result = provider.sellCard({
      account,
      cardId: card.cardId,
      expectedAmount: prepared.amount,
    });

    await expect(result).rejects.toMatchObject({
      code: 'OFFER_CHANGED',
      retryable: false,
    });
    expect(requestSnap).not.toHaveBeenCalled();
    expect(api.submit).not.toHaveBeenCalled();
    expect(provider.state.sales).toEqual({});
  });

  it('normalizes a buyback preparation rate limit', async () => {
    const { api, provider, requestSnap } = setup();
    api.prepareBuyback.mockRejectedValue(new HttpError(429));

    const result = provider.sellCard({
      account,
      cardId: card.cardId,
      expectedAmount: prepared.amount,
    });

    await expect(result).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryable: true,
    });
    expect(requestSnap).not.toHaveBeenCalled();
    expect(api.prepareBuyback).toHaveBeenCalledTimes(1);
  });

  it('keeps a sale pending after a transient submit failure', async () => {
    const { api, provider } = setup();
    api.submit.mockRejectedValue(new HttpError(503));

    const result = provider.sellCard({
      account,
      cardId: card.cardId,
      expectedAmount: prepared.amount,
    });

    await expect(result).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: true,
    });
    expect(provider.state.sales[account.address][card.cardId].status).toBe(
      'pending',
    );
    expect(api.submit).toHaveBeenCalledTimes(1);
  });

  it('signs the reviewed price and submits each concurrent call for the same payment only once', async () => {
    const { api, provider, requestSnap } = setup();
    const memo = await provider.generatePack({ account, pack });

    const [opened] = await Promise.all([
      provider.completePack({ account, memo }),
      provider.completePack({ account, memo }),
    ]);

    expect(requestSnap).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({
          method: 'signPackPartnerBuy',
          params: expect.objectContaining({
            scope: SolScope.Devnet,
            context: { amount: pack.priceAmount },
          }),
        }),
      }),
    );
    expect(api.submit).toHaveBeenCalledTimes(1);
    expect(api.submit).toHaveBeenCalledWith({
      operationId: prepared.operationId,
      signedTransaction: 'signed',
    });
    expect(opened).toMatchObject({
      name: 'Pikachu',
      cardId: card.cardId,
      insuredValue: '50000000',
    });
  });

  it('refuses to sign when only demo data is available', async () => {
    const { provider, requestSnap } = setup(false);

    const result = provider.generatePack({ account, pack });

    await expect(result).rejects.toMatchObject({ code: 'CONFIGURATION_ERROR' });
    expect(requestSnap).not.toHaveBeenCalled();
  });

  it('polls the opening with reads after sending the opening command once', async () => {
    const { api, provider } = setup();
    const memo = await provider.generatePack({ account, pack });
    api.submit.mockResolvedValue({ ...receipt, status: 'pending' });
    api.open.mockResolvedValue({ packId: prepared.packId, status: 'pending' });
    api.opening.mockResolvedValue({
      packId: prepared.packId,
      status: 'turbo_paid',
      amount: '27000000',
    });

    await provider.completePack({ account, memo });

    expect(api.open).toHaveBeenCalledTimes(1);
    expect(api.opening).toHaveBeenCalledWith(prepared.packId);
    expect(
      provider.state.operations[account.address][memo].turboPayoutAmount,
    ).toBe('27000000');
    expect(api.getCard).not.toHaveBeenCalled();
  });

  it('records a refund returned by the opening endpoint', async () => {
    const { api, provider } = setup();
    const memo = await provider.generatePack({ account, pack });
    api.open.mockResolvedValue({ packId: prepared.packId, status: 'refunded' });

    const result = provider.completePack({ account, memo });

    await expect(result).rejects.toMatchObject({ code: 'PACK_FAILED' });
    expect(provider.state.operations[account.address][memo].status).toBe(
      'failed',
    );
  });

  it('reads the original receipt on retry after a lost submit response', async () => {
    const { api, provider, requestSnap } = setup();
    const memo = await provider.generatePack({ account, pack });
    api.submit.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(provider.completePack({ account, memo })).rejects.toThrow();
    api.transactions.mockResolvedValue({ items: [receipt], nextCursor: null });

    await provider.completePack({ account, memo });

    expect(api.transactions).toHaveBeenCalledWith({
      wallet: account.address,
      operationId: prepared.operationId,
    });
    expect(requestSnap).toHaveBeenCalledTimes(1);
    expect(api.submit).toHaveBeenCalledTimes(1);
  });

  it('refreshes only the submitted purchase from the current session', async () => {
    const { api, provider } = setup();
    const memo = await provider.generatePack({ account, pack });
    api.submit.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(provider.completePack({ account, memo })).rejects.toThrow();
    api.transactions.mockResolvedValue({ items: [receipt], nextCursor: null });

    await provider.recoverOperations({ address: account.address });

    expect(api.transactions).toHaveBeenCalledWith({
      wallet: account.address,
      operationId: prepared.operationId,
    });
    expect(provider.state.operations[account.address][memo].status).toBe(
      'paid',
    );
    expect(api.open).not.toHaveBeenCalled();
  });

  it('leaves historical purchases in the API after a cold start', async () => {
    const { api, provider } = setup();

    await provider.recoverOperations({ address: account.address });

    expect(api.transactions).not.toHaveBeenCalled();
    expect(provider.state.operations).toEqual({});
  });

  it('keeps an indexed paid pack openable without issuing a second payment', async () => {
    const { api, provider, requestSnap } = setup();
    const memo = await provider.prepareIndexedOpening({
      address: account.address,
      memo: prepared.memo,
      packId: prepared.packId,
      packCode: pack.external_id,
      packName: pack.name,
      priceAmount: pack.priceAmount,
      paymentSignature: 'original-payment',
    });

    await provider.completePack({ account, memo });

    expect(api.open).toHaveBeenCalledWith(prepared.packId);
    expect(requestSnap).not.toHaveBeenCalled();
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('releases a pending sale only when the original transaction is known to have failed', async () => {
    const { api, provider, requestSnap } = setup();
    const sale = {
      account,
      cardId: card.cardId,
      expectedAmount: prepared.amount,
    };
    const pending: PackPartnerReceipt = {
      ...receipt,
      status: 'pending',
      kind: 'buyback',
      packId: null,
      packType: null,
      cardId: card.cardId,
    };
    api.submit.mockResolvedValue(pending);
    await expect(provider.sellCard(sale)).rejects.toMatchObject({
      code: 'SALE_PENDING',
    });
    api.transactions.mockResolvedValue({
      items: [{ ...pending, status: 'failed' }],
      nextCursor: null,
    });

    const retry = provider.sellCard(sale);

    await expect(retry).rejects.toMatchObject({ code: 'SUBMIT_FAILED' });
    expect(provider.state.sales[account.address][card.cardId]).toBeUndefined();
    expect(api.submit).toHaveBeenCalledTimes(1);
    expect(requestSnap).toHaveBeenCalledTimes(1);
  });

  it('signs a buyback for the selected NFT and its freshly confirmed amount', async () => {
    const { api, provider, requestSnap } = setup();
    api.submit.mockResolvedValue({
      ...receipt,
      kind: 'buyback',
      packId: null,
      packType: null,
      cardId: card.cardId,
    });

    const sale = await provider.sellCard({
      account,
      cardId: card.cardId,
      expectedAmount: prepared.amount,
      nftStandard: 'core',
    });

    expect(requestSnap).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({
          method: 'signPackPartnerBuyback',
          params: expect.objectContaining({
            scope: SolScope.Devnet,
            context: {
              amount: prepared.amount,
              assetAddress: 'mint',
              expectedStandard: 'core',
            },
          }),
        }),
      }),
    );
    expect(sale).toEqual({
      cardId: card.cardId,
      signature: receipt.signature,
      amount: prepared.amount,
    });
  });
});

/** Each batch item has its own server payment and opening identity. */
async function setupBatch(
  quantity = 6,
  returnedQuantity = quantity,
): Promise<
  ReturnType<typeof setup> & {
    memo: string;
    transactions: (typeof prepared)[];
  }
> {
  const context = setup();
  const transactions = Array.from({ length: returnedQuantity }, (_, index) => ({
    ...prepared,
    memo: `memo-${index}`,
    operationId: `op-${index}`,
    packId: `pack-${index}`,
    transaction: `unsigned-${index}`,
  }));
  context.api.preparePurchase.mockResolvedValue({
    batchId: 'batch',
    transactions,
  });
  context.api.submit.mockImplementation(async ({ operationId }) => ({
    ...receipt,
    ...transactions.find((item) => item.operationId === operationId),
  }));
  context.api.open.mockImplementation(async (packId) => ({
    packId,
    status: 'opened',
    cardId: card.cardId,
  }));
  const memo = await context.provider.generatePack({
    account,
    pack,
    options: { quantity, turbo: false },
  });
  return { ...context, memo, transactions };
}

describe('PackPartnerProvider batch workflow', () => {
  it.each([4, 10])(
    'processes the four approved packs when the API returns %s transactions',
    async (returnedQuantity) => {
      const { api, provider, requestSnap, memo, transactions } =
        await setupBatch(4, returnedQuantity);
      const approved = transactions.slice(0, 4);
      const memos = approved.map((item) => item.memo);

      await provider.completePacks({ account, memo });

      expect(memo).toBe(memos[0]);
      expect(Object.keys(provider.state.operations[account.address])).toEqual(
        memos,
      );
      for (const item of approved) {
        expect(
          provider.state.operations[account.address][item.memo],
        ).toMatchObject({
          batchMemos: memos,
          status: 'opened',
        });
      }
      expect(api.preparePurchase).toHaveBeenCalledWith({
        wallet: account.address,
        packType: pack.packType,
        quantity: 4,
        turbo: false,
      });
      expect(requestSnap).toHaveBeenCalledTimes(4);
      approved.forEach((item, index) => {
        expect(requestSnap).toHaveBeenNthCalledWith(
          index + 1,
          expect.objectContaining({
            request: expect.objectContaining({
              params: expect.objectContaining({
                transaction: item.transaction,
              }),
            }),
          }),
        );
      });
      expect(api.submit.mock.calls).toEqual(
        approved.map((item) => [
          {
            operationId: item.operationId,
            signedTransaction: 'signed',
          },
        ]),
      );
      expect(api.open.mock.calls).toEqual(
        approved.map((item) => [item.packId]),
      );
    },
  );

  it('ignores surplus transactions after completing the batch again', async () => {
    const { api, provider, requestSnap, memo } = await setupBatch(4, 10);
    await provider.completePacks({ account, memo });

    await provider.completePacks({ account, memo });

    expect(requestSnap).toHaveBeenCalledTimes(4);
    expect(api.submit).toHaveBeenCalledTimes(4);
    expect(api.open).toHaveBeenCalledTimes(4);
    expect(
      Object.keys(provider.state.operations[account.address]),
    ).toHaveLength(4);
  });

  it('recovers only approved payments after a lost submission response', async () => {
    const { api, provider, requestSnap, memo, transactions } = await setupBatch(
      4,
      10,
    );
    api.submit.mockRejectedValueOnce(new HttpError(503));
    await expect(
      provider.completePacks({ account, memo }),
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
    api.transactions.mockResolvedValue({
      items: [{ ...receipt, ...transactions[0] }],
      nextCursor: null,
    });

    await provider.recoverOperations({ address: account.address });
    await provider.completePacks({ account, memo });

    expect(api.transactions.mock.calls).toEqual([
      [{ wallet: account.address, operationId: transactions[0].operationId }],
    ]);
    expect(requestSnap).toHaveBeenCalledTimes(4);
    expect(api.submit).toHaveBeenCalledTimes(4);
    expect(api.open.mock.calls).toEqual(
      expect.arrayContaining(
        transactions.slice(0, 4).map((item) => [item.packId]),
      ),
    );
    expect(api.open).toHaveBeenCalledTimes(4);
    expect(Object.keys(provider.state.operations[account.address])).toEqual(
      transactions.slice(0, 4).map((item) => item.memo),
    );
  });

  it.each([0, -1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects quantity %s before requesting transactions',
    async (quantity) => {
      const { api, provider, requestSnap } = setup();

      const result = provider.generatePack({
        account,
        pack,
        options: { quantity, turbo: false },
      });

      await expect(result).rejects.toMatchObject({
        name: 'PackPartnerError',
        code: 'CONFIGURATION_ERROR',
        retryable: false,
      });
      expect(provider.state).toEqual(getDefaultPackPartnerState());
      expect(api.preparePurchase).not.toHaveBeenCalled();
      expect(requestSnap).not.toHaveBeenCalled();
      expect(api.submit).not.toHaveBeenCalled();
      expect(api.open).not.toHaveBeenCalled();
    },
  );

  it.each([0, 3])(
    'rejects %s returned transactions for four approved packs before creating operations',
    async (returnedQuantity) => {
      const { api, provider, requestSnap } = setup();
      api.preparePurchase.mockResolvedValue({
        batchId: 'batch',
        transactions: Array.from({ length: returnedQuantity }, (_, index) => ({
          ...prepared,
          memo: `memo-${index}`,
        })),
      });

      const result = provider.generatePack({
        account,
        pack,
        options: { quantity: 4, turbo: false },
      });

      await expect(result).rejects.toMatchObject({
        name: 'PackPartnerError',
        code: 'INVALID_RESPONSE',
        retryable: false,
      });
      expect(provider.state).toEqual(getDefaultPackPartnerState());
      expect(requestSnap).not.toHaveBeenCalled();
      expect(api.submit).not.toHaveBeenCalled();
      expect(api.open).not.toHaveBeenCalled();
    },
  );

  it('deduplicates concurrent completions of the same batch', async () => {
    const { api, provider, requestSnap, memo, transactions } =
      await setupBatch();

    await Promise.all([
      provider.completePacks({ account, memo }),
      provider.completePacks({ account, memo: transactions[1].memo }),
    ]);

    expect(requestSnap).toHaveBeenCalledTimes(transactions.length);
    expect(api.submit).toHaveBeenCalledTimes(transactions.length);
    expect(api.open).toHaveBeenCalledTimes(transactions.length);
    expect(
      Object.values(provider.state.operations[account.address]).map(
        (op) => op.status,
      ),
    ).toEqual(transactions.map(() => 'opened'));
  });

  it('limits concurrent payment signatures to four', async () => {
    const { provider, requestSnap, memo } = await setupBatch();
    const fourStarted = createDeferredPromise();
    const release = createDeferredPromise();
    requestSnap.mockImplementation(async () => {
      if (requestSnap.mock.calls.length === 4) fourStarted.resolve();
      await release.promise;
      return { signedTransaction: 'signed', signature: 'signature' };
    });

    const result = provider.completePacks({ account, memo });
    try {
      await fourStarted.promise;
      expect(requestSnap).toHaveBeenCalledTimes(4);
    } finally {
      release.resolve();
      await result;
    }

    expect(requestSnap).toHaveBeenCalledTimes(6);
  });

  it('continues payments while four opening lanes are occupied', async () => {
    const { api, provider, memo } = await setupBatch();
    const fourStarted = createDeferredPromise();
    const allPaid = createDeferredPromise();
    const release = createDeferredPromise();
    api.submit.mockImplementation(async ({ operationId }) => {
      if (api.submit.mock.calls.length === 6) allPaid.resolve();
      return { ...receipt, operationId };
    });
    api.open.mockImplementation(async (packId) => {
      if (api.open.mock.calls.length === 4) fourStarted.resolve();
      await release.promise;
      return { packId, status: 'opened', cardId: card.cardId };
    });

    const result = provider.completePacks({ account, memo });
    try {
      await Promise.all([fourStarted.promise, allPaid.promise]);
      expect(api.open).toHaveBeenCalledTimes(4);
      expect(api.submit).toHaveBeenCalledTimes(6);
    } finally {
      release.resolve();
      await result;
    }

    expect(api.open).toHaveBeenCalledTimes(6);
  });

  it('stops queued signatures after a rejection while completing accepted payments', async () => {
    const { api, provider, requestSnap, memo, transactions } =
      await setupBatch();
    requestSnap.mockRejectedValueOnce(new Error('User rejected'));

    const result = provider.completePacks({ account, memo });

    await expect(result).rejects.toMatchObject({ code: 'SIGNING_REJECTED' });
    expect(requestSnap).toHaveBeenCalledTimes(4);
    expect(api.submit).toHaveBeenCalledTimes(3);
    expect(api.open).toHaveBeenCalledTimes(3);
    expect(
      transactions.map(
        (item) => provider.state.operations[account.address][item.memo].status,
      ),
    ).toEqual([
      'generated',
      'opened',
      'opened',
      'opened',
      'generated',
      'generated',
    ]);
  });

  it('finishes the other packs before surfacing a submit failure', async () => {
    const { api, provider, requestSnap, memo } = await setupBatch();
    api.submit.mockRejectedValueOnce(new HttpError(503));

    const result = provider.completePacks({ account, memo });

    await expect(result).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: true,
    });
    expect(requestSnap).toHaveBeenCalledTimes(6);
    expect(api.open).toHaveBeenCalledTimes(5);
    expect(provider.state.operations[account.address]['memo-0'].status).toBe(
      'submitted',
    );
  });

  it('continues an opening lane after one pack fails to open', async () => {
    const { api, provider, memo } = await setupBatch();
    api.open.mockRejectedValueOnce(new HttpError(429));

    const result = provider.completePacks({ account, memo });

    await expect(result).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryable: true,
    });
    expect(api.open).toHaveBeenCalledTimes(6);
    expect(provider.state.operations[account.address]['memo-0'].status).toBe(
      'paid',
    );
    expect(provider.state.operations[account.address]['memo-4'].status).toBe(
      'opened',
    );
  });

  it.each([1, 10])(
    'defaults to one pack when the API returns %s transactions',
    async (returnedQuantity) => {
      const { api, provider, requestSnap } = setup();
      api.preparePurchase.mockResolvedValue({
        batchId: null,
        transactions: [
          prepared,
          ...Array.from({ length: returnedQuantity - 1 }, (_, index) => ({
            ...prepared,
            memo: `extra-${index}`,
            transaction: `extra-${index}`,
          })),
        ],
      });
      const memo = await provider.generatePack({ account, pack });

      await provider.completePacks({ account, memo });

      expect(api.preparePurchase).toHaveBeenCalledWith({
        wallet: account.address,
        packType: pack.packType,
        quantity: 1,
      });
      expect(memo).toBe(prepared.memo);
      expect(Object.keys(provider.state.operations[account.address])).toEqual([
        prepared.memo,
      ]);
      expect(requestSnap).toHaveBeenCalledTimes(1);
      expect(api.submit).toHaveBeenCalledTimes(1);
      expect(api.open).toHaveBeenCalledTimes(1);
      expect(provider.state.operations[account.address][memo].status).toBe(
        'opened',
      );
    },
  );

  it('rejects a missing batch operation', async () => {
    const { provider, requestSnap } = setup();

    const result = provider.completePacks({ account, memo: 'missing' });

    await expect(result).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(requestSnap).not.toHaveBeenCalled();
  });
});

describe('PackPartnerProvider session lifecycle', () => {
  it.each([false, true])(
    'records reveal progress (completed: %s)',
    async (completed) => {
      const { provider, api } = setup();
      const memo = await provider.generatePack({ account, pack });
      await provider.completePack({ account, memo });

      provider.markPackRevealed({ account, memo, completed });
      const result = await provider.completePack({ account, memo });

      expect(provider.state.operations[account.address][memo]).toMatchObject({
        status: 'opened',
        revealed: true,
      });
      expect(
        provider.state.operations[account.address][memo].revealCompleted,
      ).toBe(completed ? true : undefined);
      expect(result).toMatchObject({ cardId: card.cardId });
      expect(api.open).toHaveBeenCalledTimes(1);
    },
  );

  it('ignores reveal progress before the pack has opened', async () => {
    const { provider } = setup();
    const memo = await provider.generatePack({ account, pack });

    provider.markPackRevealed({ account, memo });

    expect(
      provider.state.operations[account.address][memo].revealed,
    ).toBeUndefined();
  });

  it('abandons only unsubmitted siblings when dismissing a batch', async () => {
    const { provider, memo, transactions } = await setupBatch(3);
    await provider.completePack({ account, memo });

    provider.dismissOperation({ account, memo: transactions[1].memo });

    expect(Object.keys(provider.state.operations[account.address])).toEqual([
      memo,
    ]);
    expect(provider.state.operations[account.address][memo].status).toBe(
      'opened',
    );
  });

  it('removes the wallet session after dismissing its final reveal', async () => {
    const { provider } = setup();
    const memo = await provider.generatePack({ account, pack });
    await provider.completePack({ account, memo });

    provider.dismissOperation({ account, memo });

    expect(provider.state.operations).toEqual({});
  });

  it.each(['submitted', 'paid'] as const)(
    'preserves a %s purchase on dismissal',
    async (status) => {
      const { provider, api } = setup();
      const memo = await provider.generatePack({ account, pack });
      const failingCall = status === 'submitted' ? api.submit : api.open;
      failingCall.mockRejectedValue(new HttpError(503));
      await expect(
        provider.completePack({ account, memo }),
      ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

      provider.dismissOperation({ account, memo });

      expect(provider.state.operations[account.address][memo].status).toBe(
        status,
      );
    },
  );

  it('clears finished purchase and sale sessions on wallet reset', async () => {
    const { provider } = setup();
    const memo = await provider.generatePack({ account, pack });
    await provider.completePack({ account, memo });
    await provider.sellCard({
      account,
      cardId: card.cardId,
      expectedAmount: prepared.amount,
    });

    provider.clearState();

    expect(provider.state).toEqual(getDefaultPackPartnerState());
  });

  it('invalidates the wallet reads after an opening', async () => {
    const invalidated = createDeferredPromise();
    const invalidateQueries = jest.fn(async () => {
      if (invalidateQueries.mock.calls.length === 2) invalidated.resolve();
    });
    const { provider } = setup(true, invalidateQueries);
    const memo = await provider.generatePack({ account, pack });

    await provider.completePack({ account, memo });
    await invalidated.promise;

    expect(invalidateQueries).toHaveBeenCalledWith([
      'CollectiblesApiDataService:getWalletCards',
      expect.any(String),
      { address: account.address },
    ]);
    expect(invalidateQueries).toHaveBeenCalledWith([
      'CollectiblesApiDataService:getWalletCardsBalance',
      expect.any(String),
      { address: account.address },
    ]);
  });

  it.each(['pending', 'confirmed', 'failed'] as const)(
    'reconciles a %s sale from its original receipt',
    async (status) => {
      const { provider, api, requestSnap } = setup();
      const saleReceipt: PackPartnerReceipt = {
        ...receipt,
        kind: 'buyback',
        cardId: card.cardId,
        packId: null,
        packType: null,
      };
      api.submit.mockResolvedValue({ ...saleReceipt, status: 'pending' });
      await expect(
        provider.sellCard({
          account,
          cardId: card.cardId,
          expectedAmount: prepared.amount,
        }),
      ).rejects.toMatchObject({ code: 'SALE_PENDING' });
      api.transactions.mockResolvedValue({
        items: [{ ...saleReceipt, status }],
        nextCursor: null,
      });

      await provider.checkSales({ address: account.address });

      expect(api.transactions).toHaveBeenCalledWith({
        wallet: account.address,
        operationId: prepared.operationId,
      });
      expect(provider.state.sales[account.address][card.cardId]?.status).toBe(
        status === 'failed'
          ? undefined
          : status === 'confirmed'
            ? 'completed'
            : 'pending',
      );
      expect(api.submit).toHaveBeenCalledTimes(1);
      expect(requestSnap).toHaveBeenCalledTimes(1);
    },
  );

  it('skips a completed card when selling the remaining selection', async () => {
    const { provider, api } = setup();
    const first = { cardId: card.cardId, expectedAmount: prepared.amount };
    const second = {
      ...first,
      cardId: `pack_partner:${SolScope.Devnet}:second-mint`,
    };
    await provider.sellCard({ account, ...first });

    await provider.sellCards({ account, cards: [first, second] });

    expect(api.prepareBuyback.mock.calls).toEqual([
      [{ wallet: account.address, cardId: first.cardId }],
      [{ wallet: account.address, cardId: second.cardId }],
    ]);
  });

  it('stops selling the remaining selection after a signing rejection', async () => {
    const { provider, api, requestSnap } = setup();
    requestSnap.mockRejectedValueOnce(new Error('User rejected'));
    const selected = [
      card.cardId,
      `pack_partner:${SolScope.Devnet}:second-mint`,
    ].map((cardId) => ({
      cardId,
      expectedAmount: prepared.amount,
    }));

    const result = provider.sellCards({ account, cards: selected });

    await expect(result).rejects.toMatchObject({ code: 'SIGNING_REJECTED' });
    expect(api.prepareBuyback).toHaveBeenCalledTimes(1);
    expect(api.submit).not.toHaveBeenCalled();
  });
});
