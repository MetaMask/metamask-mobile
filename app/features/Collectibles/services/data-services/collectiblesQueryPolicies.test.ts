import {
  getNextPackTypeCardsCursor,
  collectiblesQueryPolicies,
  collectiblesQueryFamilies,
} from './collectiblesQueryPolicies';

const ADDRESS = 'So1anaWa11etAddre55';
const MINT = 'CardMint111111111111';

describe('collectiblesQueryPolicies', () => {
  it('describes a pack pool read whose family covers every pack of the environment', () => {
    const descriptor = collectiblesQueryPolicies.getPackTypeCards(
      'mainnet',
      'pokemon_50',
    );

    expect(descriptor).toEqual({
      queryKey: [
        'CollectiblesApiDataService:getPackTypeCards',
        'mainnet',
        'pokemon_50',
        {},
      ],
      family: ['CollectiblesApiDataService:getPackTypeCards', 'mainnet'],
      staleTime: 30_000,
    });
  });

  it('scopes the owned-cards read to one environment and one public address', () => {
    const descriptor = collectiblesQueryPolicies.getWalletCards(
      'mainnet',
      ADDRESS,
    );

    expect(descriptor).toEqual({
      queryKey: [
        'CollectiblesApiDataService:getWalletCards',
        'mainnet',
        ADDRESS,
      ],
      family: ['CollectiblesApiDataService:getWalletCards', 'mainnet', ADDRESS],
      staleTime: 30_000,
    });
  });

  it('keeps filtered holdings in the wallet invalidation family', () => {
    const filters = { category: 'pokemon', text: 'Pika' };

    const descriptor = collectiblesQueryPolicies.getWalletCards(
      'mainnet',
      ADDRESS,
      filters,
    );

    expect(descriptor.queryKey).toEqual([
      'CollectiblesApiDataService:getWalletCards',
      'mainnet',
      ADDRESS,
      filters,
    ]);
    expect(descriptor.family).toEqual(
      collectiblesQueryPolicies.getWalletCards('mainnet', ADDRESS).family,
    );
  });

  it('keeps empty filters on the complete snapshot key', () => {
    const descriptor = collectiblesQueryPolicies.getWalletCards(
      'mainnet',
      ADDRESS,
      {},
    );

    expect(descriptor.queryKey).toEqual(
      collectiblesQueryPolicies.getWalletCards('mainnet', ADDRESS).queryKey,
    );
  });

  it('keeps both card offer variants in one invalidation family', () => {
    const withoutOffer = collectiblesQueryPolicies.getCard('mainnet', MINT);
    const withOffer = collectiblesQueryPolicies.getCard('mainnet', MINT, true);

    expect(withoutOffer.queryKey).toEqual([
      'CollectiblesApiDataService:getCard',
      'mainnet',
      MINT,
      false,
    ]);
    expect(withOffer.queryKey).toEqual([
      'CollectiblesApiDataService:getCard',
      'mainnet',
      MINT,
      true,
    ]);
    expect(withOffer.family).toEqual(withoutOffer.family);
  });

  it('scopes the buyback offer read to one environment and one cardId', () => {
    const descriptor = collectiblesQueryPolicies.getBuybackOffer(
      'mainnet',
      MINT,
    );

    expect(descriptor).toEqual({
      queryKey: ['CollectiblesApiDataService:getBuybackOffer', 'mainnet', MINT],
      family: ['CollectiblesApiDataService:getBuybackOffer', 'mainnet', MINT],
      staleTime: 30_000,
    });
  });

  it('never shares a key between environments', () => {
    const mainnet = collectiblesQueryPolicies.getWalletCards(
      'mainnet',
      ADDRESS,
    );
    const devnet = collectiblesQueryPolicies.getWalletCards('devnet', ADDRESS);

    expect(mainnet.queryKey).not.toEqual(devnet.queryKey);
    expect(mainnet.family).not.toEqual(devnet.family);
  });
});

describe('collectiblesQueryFamilies', () => {
  it('refreshes the wallet collection and balance after an opening', () => {
    const families = collectiblesQueryFamilies.opened('mainnet', ADDRESS);

    expect(families).toEqual([
      ['CollectiblesApiDataService:getWalletCards', 'mainnet', ADDRESS],
      ['CollectiblesApiDataService:getWalletCardsBalance', 'mainnet', ADDRESS],
    ]);
  });

  it('refreshes the wallet collection, balance and offer after a sale', () => {
    const families = collectiblesQueryFamilies.sold('mainnet', ADDRESS, MINT);

    expect(families).toEqual([
      ['CollectiblesApiDataService:getWalletCards', 'mainnet', ADDRESS],
      ['CollectiblesApiDataService:getWalletCardsBalance', 'mainnet', ADDRESS],
      ['CollectiblesApiDataService:getBuybackOffer', 'mainnet', MINT],
      ['CollectiblesApiDataService:getCard', 'mainnet', MINT],
    ]);
  });

  it('refreshes only the offer of the card when the offer changed', () => {
    const families = collectiblesQueryFamilies.offerChanged('mainnet', MINT);

    expect(families).toEqual([
      ['CollectiblesApiDataService:getBuybackOffer', 'mainnet', MINT],
      ['CollectiblesApiDataService:getCard', 'mainnet', MINT],
    ]);
  });
});

describe('getNextPackTypeCardsCursor', () => {
  it.each([
    { nextCursor: undefined, expected: undefined },
    { nextCursor: 'first', expected: undefined },
    { nextCursor: 'next', expected: 'next' },
  ])(
    'returns $expected when the page reports $nextCursor',
    ({ nextCursor, expected }) => {
      const page = { items: [], nextCursor: nextCursor ?? null };
      const pageParams = [null, 'first', 'second'];

      const cursor = getNextPackTypeCardsCursor(
        page,
        [page],
        'second',
        pageParams,
      );

      expect(cursor).toBe(expected);
    },
  );
});
