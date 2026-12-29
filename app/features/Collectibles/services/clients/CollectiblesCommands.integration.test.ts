import { createCollectiblesApiHttpClient } from './CollectiblesApiClient';

/** Real authenticated client/transport; only the HTTP boundary is replaced. */
describe('Collectibles API command transport', () => {
  it.each([
    {
      name: 'preparePurchase',
      path: 'providers/pack_partner/purchases',
      body: {
        wallet: 'wallet',
        packType: 'pack_partner:pokemon_25',
        quantity: 1,
      },
    },
    {
      name: 'prepareBuyback',
      path: 'providers/pack_partner/buybacks',
      body: { wallet: 'wallet', cardId: 'card:1' },
    },
    {
      name: 'submit',
      path: 'providers/pack_partner/transactions',
      body: { operationId: 'operation', signedTransaction: 'signed' },
    },
  ] as const)(
    'sends $name once through the authenticated client',
    async ({ name, path, body }) => {
      const result = { operationId: 'operation', memo: 'memo' };
      const fetcher = jest
        .fn()
        .mockResolvedValue({ ok: true, json: async () => result });
      const client = createCollectiblesApiHttpClient(
        'https://collectibles.test',
        async () => 'token',
        fetcher,
      );

      const response =
        name === 'preparePurchase'
          ? await client.preparePurchase(body)
          : name === 'prepareBuyback'
            ? await client.prepareBuyback(body)
            : await client.submit(body);

      expect(response).toBe(result);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher).toHaveBeenCalledWith(
        `https://collectibles.test/v1/${path}`,
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ Authorization: 'Bearer token' }),
          body: JSON.stringify(body),
        }),
      );
    },
  );

  it('distinguishes starting an opening from reading its result', async () => {
    const result = { packId: 'pack/1', status: 'pending' };
    const fetcher = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => result });
    const client = createCollectiblesApiHttpClient(
      'https://collectibles.test',
      async () => 'token',
      fetcher,
    );

    await client.open('pack/1');
    await client.opening('pack/1');

    expect(fetcher).toHaveBeenNthCalledWith(
      1,
      'https://collectibles.test/v1/packs/pack%2F1/open',
      expect.objectContaining({ method: 'POST', body: '{}' }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(
      2,
      'https://collectibles.test/v1/packs/pack%2F1/open',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(fetcher.mock.calls[1][1]).not.toHaveProperty('body');
  });

  it('does not retry a rejected submission through read policies', async () => {
    const fetcher = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    const client = createCollectiblesApiHttpClient(
      'https://collectibles.test',
      async () => 'token',
      fetcher,
    );

    const submission = client.submit({
      operationId: 'operation',
      signedTransaction: 'signed',
    });

    await expect(submission).rejects.toThrow(
      'Collectibles API returned HTTP 503',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
