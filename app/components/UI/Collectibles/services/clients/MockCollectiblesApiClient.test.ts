import { MockCollectiblesApiClient } from './MockCollectiblesApiClient';

describe('MockCollectiblesApiClient', () => {
  it('never prepares a signable purchase', async () => {
    const api = new MockCollectiblesApiClient();

    const purchase = await api.preparePurchase();

    expect(api.signingEnabled).toBe(false);
    expect(purchase.transactions).toEqual([]);
  });

  it('never provides signed buyback bytes', async () => {
    const api = new MockCollectiblesApiClient();

    const buyback = await api.prepareBuyback();

    expect(buyback.transaction).toBe('');
    expect(buyback.amount).toBe('0');
  });

  it('never reports a fixture submission as confirmed', async () => {
    const api = new MockCollectiblesApiClient();

    const receipt = await api.submit();

    expect(receipt.status).toBe('pending');
    expect(receipt.signature).toBe('');
  });

  it.each([
    ['openedAt', true],
    ['insuredValue', false],
  ] as const)(
    'uses the API response shape for sort=%s',
    async (sort, paginated) => {
      const api = new MockCollectiblesApiClient();

      const packs = await api.getPacks({ sort });

      if (paginated)
        expect(packs).toEqual({ items: expect.any(Array), nextCursor: null });
      else expect(packs).toEqual(expect.any(Array));
    },
  );
});
