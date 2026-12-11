import { createCard } from '../testUtils/packPartnerFixtures';
import { SolScope } from '@metamask/keyring-api';
import { getPersistentState } from '../../../../store/getPersistentState/getPersistentState';
import { buildPackPartnerIntegrationHarness } from '../testUtils/packPartnerWorkflow';
import Logger from '../../../../util/Logger';
import type { PackPartnerReceipt } from '../services/clients/CollectiblesApi.types';

const account = { id: 'account-id', address: 'wallet' };
const pack = {
  external_id: 'pokemon_50',
  packType: 'pack_partner:pokemon_50',
  name: 'Pokémon 50',
  price: '50000000',
  priceAmount: '50000000',
  assetId: `${SolScope.Devnet}/token:Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr`,
};
const receipt: PackPartnerReceipt = {
  status: 'pending',
  kind: 'purchase',
  operationId: 'op-1',
  wallet: account.address,
  memo: 'pack-123',
  packId: 'pack-id',
  packType: 'pack_partner:pokemon_50',
  cardId: null,
  amount: pack.priceAmount,
  signature: 'payment-signature',
  createdAt: '2026-10-30T00:00:00Z',
};
const route = '/v1/providers/pack_partner';

describe('Pack Partner through the Engine messenger and authenticated API', () => {
  it('reports an unlock recovery failure without logging the raw API error', async () => {
    const harness = buildPackPartnerIntegrationHarness(
      (url, init) => {
        if (url.pathname.endsWith('/purchases'))
          return {
            batchId: null,
            transactions: [
              {
                chainId: SolScope.Devnet,
                operationId: receipt.operationId,
                memo: receipt.memo,
                packId: receipt.packId,
                transaction: 'unsigned-payment',
                amount: receipt.amount,
              },
            ],
          };
        if (init?.method === 'POST')
          throw new TypeError('Network request failed');
        throw new Error('Private API response containing wallet details');
      },
      undefined,
      () => account.address,
    );
    try {
      const memo = await harness.controller.generatePack({ account, pack });
      await expect(
        harness.controller.completePack({ account, memo }),
      ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
      const reported = new Promise<void>((resolve) => {
        jest.mocked(Logger.error).mockImplementationOnce(() => resolve());
      });

      harness.messenger.publish('KeyringController:unlock');
      await reported;

      expect(Logger.error).toHaveBeenLastCalledWith(
        expect.objectContaining({
          name: 'PackPartnerError',
          message: 'UNKNOWN',
          code: 'UNKNOWN',
        }),
        'CollectiblesController: unlock recovery failed',
      );
      expect(
        harness.controller.state.packPartner?.operations[account.address][memo]
          .status,
      ).toBe('submitted');
      expect(harness.snapMock).toHaveBeenCalledTimes(1);
    } finally {
      harness.cleanup();
      jest.mocked(Logger.error).mockReset();
    }
  });

  it('routes reveal completion and dismissal through the controller messenger', async () => {
    const card = createCard();
    const harness = buildPackPartnerIntegrationHarness((url) =>
      url.pathname.endsWith('/open')
        ? { packId: 'public-pack', status: 'opened', cardId: card.cardId }
        : card,
    );
    try {
      const memo = await harness.messenger.call(
        'CollectiblesController:prepareIndexedOpening',
        {
          address: account.address,
          memo: receipt.memo,
          packId: 'public-pack',
          packCode: pack.external_id,
          packName: pack.name,
          priceAmount: pack.priceAmount,
          paymentSignature: receipt.signature,
        },
      );
      await harness.messenger.call('CollectiblesController:completePack', {
        account,
        memo,
      });

      harness.messenger.call('CollectiblesController:markPackRevealed', {
        account,
        memo,
        completed: true,
      });

      expect(
        harness.controller.state.packPartner?.operations[account.address][memo],
      ).toMatchObject({
        status: 'opened',
        revealed: true,
        revealCompleted: true,
      });
      harness.messenger.call('CollectiblesController:dismissOperation', {
        account,
        memo,
      });
      expect(harness.controller.state.packPartner?.operations).toEqual({});
      expect(harness.snapMock).not.toHaveBeenCalled();
    } finally {
      harness.cleanup();
    }
  });

  it('reconciles an accepted selection buyback through the controller messenger', async () => {
    const cardId = `pack_partner:${SolScope.Devnet}:mint`;
    const saleReceipt = {
      ...receipt,
      kind: 'buyback',
      cardId,
      packId: null,
      packType: null,
    };
    const harness = buildPackPartnerIntegrationHarness((url, init) => {
      if (url.pathname.endsWith('/buybacks'))
        return {
          chainId: SolScope.Devnet,
          operationId: receipt.operationId,
          memo: receipt.memo,
          amount: receipt.amount,
          transaction: 'unsigned-sale',
        };
      if (init?.method === 'POST') return saleReceipt;
      return {
        items: [{ ...saleReceipt, status: 'confirmed' }],
        nextCursor: null,
      };
    });
    try {
      await expect(
        harness.messenger.call('CollectiblesController:sellCards', {
          account,
          cards: [{ cardId, expectedAmount: receipt.amount }],
        }),
      ).rejects.toMatchObject({ code: 'SALE_PENDING' });

      await harness.messenger.call('CollectiblesController:checkSales', {
        address: account.address,
      });

      expect(
        harness.controller.state.packPartner?.sales[account.address][cardId],
      ).toMatchObject({
        status: 'completed',
        amount: receipt.amount,
        signature: receipt.signature,
      });
      expect(harness.snapMock).toHaveBeenCalledTimes(1);
      expect(harness.fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      harness.cleanup();
    }
  });

  it('deduplicates concurrent buybacks across controller callers', async () => {
    const cardId = `pack_partner:${SolScope.Devnet}:mint`;
    const harness = buildPackPartnerIntegrationHarness((url) =>
      url.pathname.endsWith('/buybacks')
        ? {
            chainId: SolScope.Devnet,
            operationId: receipt.operationId,
            memo: receipt.memo,
            amount: receipt.amount,
            transaction: 'unsigned-sale',
          }
        : { ...receipt, kind: 'buyback', cardId, status: 'confirmed' },
    );
    const request = { account, cardId, expectedAmount: receipt.amount };
    try {
      const results = await Promise.all([
        harness.messenger.call('CollectiblesController:sellCard', request),
        harness.controller.sellCard(request),
      ]);

      expect(results).toEqual([
        { cardId, amount: receipt.amount, signature: receipt.signature },
        { cardId, amount: receipt.amount, signature: receipt.signature },
      ]);
      expect(harness.snapMock).toHaveBeenCalledTimes(1);
      expect(harness.fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      harness.cleanup();
    }
  });

  it('deduplicates concurrent callers for the same multipack', async () => {
    const transactions = ['first', 'second'].map((id) => ({
      chainId: SolScope.Devnet,
      operationId: id,
      packId: id,
      memo: id,
      transaction: `unsigned-${id}`,
      amount: pack.priceAmount,
    }));
    const harness = buildPackPartnerIntegrationHarness((url, init) => {
      if (url.pathname === route + '/purchases')
        return { batchId: 'batch', transactions };
      if (url.pathname === route + '/transactions') {
        if (typeof init?.body !== 'string')
          throw new Error('Expected a JSON request body');
        const { operationId } = JSON.parse(init.body) as {
          operationId: string;
        };
        return {
          ...receipt,
          operationId,
          memo: operationId,
          packId: operationId,
          status: 'confirmed',
        };
      }
      return {
        packId: url.pathname.split('/')[3],
        status: 'turbo_paid',
        amount: '49000000',
      };
    });
    try {
      const memo = await harness.messenger.call(
        'CollectiblesController:generatePack',
        {
          account,
          pack,
          options: { quantity: 2, turbo: true },
        },
      );

      await Promise.all([
        harness.messenger.call('CollectiblesController:completePacks', {
          account,
          memo,
        }),
        harness.controller.completePacks({
          account,
          memo: transactions[1].memo,
        }),
      ]);

      expect(harness.snapMock).toHaveBeenCalledTimes(2);
      expect(harness.fetchMock).toHaveBeenCalledTimes(5);
      for (const transaction of transactions) {
        expect(
          harness.controller.state.packPartner?.operations[account.address][
            transaction.memo
          ],
        ).toMatchObject({ status: 'opened', turboPayoutAmount: '49000000' });
      }
    } finally {
      harness.cleanup();
    }
  });

  it('does not submit a payment rejected by the Snap', async () => {
    const harness = buildPackPartnerIntegrationHarness(() => ({
      batchId: null,
      transactions: [
        {
          chainId: SolScope.Devnet,
          operationId: receipt.operationId,
          packId: receipt.packId,
          memo: receipt.memo,
          transaction: 'unsigned-payment',
          amount: pack.priceAmount,
        },
      ],
    }));
    harness.snapMock.mockRejectedValue(new Error('Guard rejected transaction'));
    try {
      const memo = await harness.messenger.call(
        'CollectiblesController:generatePack',
        { account, pack },
      );

      const completion = harness.messenger.call(
        'CollectiblesController:completePack',
        { account, memo },
      );

      await expect(completion).rejects.toMatchObject({
        code: 'SIGNING_REJECTED',
      });
      expect(harness.fetchMock).toHaveBeenCalledTimes(1);
      expect(
        harness.controller.state.packPartner?.operations[account.address][memo]
          .status,
      ).toBe('generated');
    } finally {
      harness.cleanup();
    }
  });

  it('recovers the wallet receipt after the admission token changes', async () => {
    const first = buildPackPartnerIntegrationHarness((url, init) => {
      if (url.pathname === route + '/purchases')
        return {
          batchId: null,
          transactions: [
            {
              chainId: SolScope.Devnet,
              operationId: receipt.operationId,
              memo: receipt.memo,
              packId: receipt.packId,
              transaction: 'unsigned-payment',
              amount: receipt.amount,
            },
          ],
        };
      if (url.pathname === route + '/transactions' && init?.method === 'POST') {
        expect(init.headers).toMatchObject({
          Authorization: 'Bearer test-token',
        });
        expect(init.body).toBe(
          JSON.stringify({
            operationId: receipt.operationId,
            signedTransaction: 'signed-on-device',
          }),
        );
        throw new TypeError('Network request failed');
      }
      if (url.pathname === route + '/transactions' && init?.method === 'GET') {
        expect(init.headers).toMatchObject({
          Authorization: 'Bearer next-caller-token',
        });
        expect(url.searchParams.get('wallet')).toBe(account.address);
        expect(url.searchParams.get('operationId')).toBe(receipt.operationId);
        return {
          items: [{ ...receipt, status: 'confirmed' }],
          nextCursor: null,
        };
      }
      throw new Error('Unexpected HTTP operation');
    });
    let persisted;
    try {
      const memo = await first.messenger.call(
        'CollectiblesController:generatePack',
        { account, pack },
      );
      first.messenger.call('CollectiblesController:completeOnboarding');

      await expect(
        first.messenger.call('CollectiblesController:completePack', {
          account,
          memo,
        }),
      ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

      expect(first.snapMock).toHaveBeenCalledTimes(1);
      expect(
        first.controller.state.packPartner?.operations[account.address][memo]
          .status,
      ).toBe('submitted');
      first.getAccessToken.mockResolvedValue('next-caller-token');
      await first.messenger.call('CollectiblesController:recoverOperations', {
        address: account.address,
      });
      expect(
        first.controller.state.packPartner?.operations[account.address][memo]
          .status,
      ).toBe('paid');
      expect(first.snapMock).toHaveBeenCalledTimes(1);
      expect(first.fetchMock).toHaveBeenCalledTimes(3);
      persisted = getPersistentState(
        first.controller.state,
        first.controller.metadata,
      );
      expect(persisted).toEqual({ hasCompletedOnboarding: true });
    } finally {
      first.cleanup();
    }

    const restarted = buildPackPartnerIntegrationHarness(() => {
      throw new Error(
        'History belongs to API queries, not controller restoration',
      );
    }, persisted);
    try {
      await restarted.messenger.call(
        'CollectiblesController:recoverOperations',
        { address: account.address },
      );

      expect(restarted.fetchMock).not.toHaveBeenCalled();
      expect(restarted.snapMock).not.toHaveBeenCalled();
      expect(restarted.controller.state.packPartner).toEqual({
        operations: {},
        sales: {},
      });
    } finally {
      restarted.cleanup();
    }
  });

  it('opens an indexed pack using its public ID without initiating a transaction', async () => {
    const harness = buildPackPartnerIntegrationHarness((url, init) => {
      expect(url.pathname).toBe('/v1/packs/public-pack/open');
      expect(init?.method).toBe('POST');
      return {
        packId: 'public-pack',
        status: 'turbo_paid',
        amount: '49000000',
      };
    });
    try {
      const memo = await harness.messenger.call(
        'CollectiblesController:prepareIndexedOpening',
        {
          address: account.address,
          memo: receipt.memo,
          packId: 'public-pack',
          packCode: pack.external_id,
          packName: pack.name,
          priceAmount: pack.priceAmount,
          paymentSignature: receipt.signature,
        },
      );

      await harness.messenger.call('CollectiblesController:completePack', {
        account,
        memo,
      });

      expect(harness.snapMock).not.toHaveBeenCalled();
      expect(harness.fetchMock).toHaveBeenCalledTimes(1);
      expect(
        harness.controller.state.packPartner?.operations[account.address][memo],
      ).toMatchObject({ status: 'opened', turboPayoutAmount: '49000000' });
    } finally {
      harness.cleanup();
    }
  });
});
