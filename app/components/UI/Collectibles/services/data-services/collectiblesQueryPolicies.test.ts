import { partialMatchKey } from '@tanstack/query-core';
import {
  getNextPackTypeCardsCursor,
  collectiblesQueryFamilies,
} from './collectiblesQueryPolicies';
import { collectiblesQueryKeys } from './collectiblesQueryKeys';

const ADDRESS = 'So1anaWa11etAddre55';
const MINT = 'CardMint111111111111';

describe('collectiblesQueryFamilies', () => {
  it('refreshes the wallet collection and balance after an opening', () => {
    const families = collectiblesQueryFamilies.opened('mainnet', ADDRESS);

    expect(families).toEqual([
      [
        'CollectiblesApiDataService:getWalletCards',
        'mainnet',
        { address: ADDRESS },
      ],
      [
        'CollectiblesApiDataService:getWalletCardsBalance',
        'mainnet',
        { address: ADDRESS },
      ],
    ]);
  });

  it('refreshes the wallet collection, balance and offer after a sale', () => {
    const families = collectiblesQueryFamilies.sold('mainnet', ADDRESS, MINT);

    expect(families).toEqual([
      [
        'CollectiblesApiDataService:getWalletCards',
        'mainnet',
        { address: ADDRESS },
      ],
      [
        'CollectiblesApiDataService:getWalletCardsBalance',
        'mainnet',
        { address: ADDRESS },
      ],
      [
        'CollectiblesApiDataService:getBuybackOffer',
        'mainnet',
        { cardId: MINT },
      ],
      ['CollectiblesApiDataService:getCard', 'mainnet', { cardId: MINT }],
    ]);
  });

  it('refreshes only the offer of the card when the offer changed', () => {
    const families = collectiblesQueryFamilies.offerChanged('mainnet', MINT);

    expect(families).toEqual([
      [
        'CollectiblesApiDataService:getBuybackOffer',
        'mainnet',
        { cardId: MINT },
      ],
      ['CollectiblesApiDataService:getCard', 'mainnet', { cardId: MINT }],
    ]);
  });

  it('covers filtered holdings of the opened wallet', () => {
    const [walletCards] = collectiblesQueryFamilies.opened('mainnet', ADDRESS);
    const filtered = collectiblesQueryKeys.api('getWalletCards', 'mainnet', {
      address: ADDRESS,
      category: 'pokemon',
      text: 'Pika',
    });

    expect(partialMatchKey(filtered, walletCards)).toBe(true);
  });

  it('covers both offer variants of the sold card', () => {
    const [, , , card] = collectiblesQueryFamilies.sold(
      'mainnet',
      ADDRESS,
      MINT,
    );

    expect(
      [false, true].map((includeOffer) =>
        partialMatchKey(
          collectiblesQueryKeys.api('getCard', 'mainnet', {
            cardId: MINT,
            includeOffer,
          }),
          card,
        ),
      ),
    ).toEqual([true, true]);
  });

  it('never covers another environment or wallet', () => {
    const [walletCards] = collectiblesQueryFamilies.opened('mainnet', ADDRESS);

    expect(
      [
        collectiblesQueryKeys.api('getWalletCards', 'devnet', {
          address: ADDRESS,
        }),
        collectiblesQueryKeys.api('getWalletCards', 'mainnet', {
          address: 'OtherWallet',
        }),
      ].map((key) => partialMatchKey(key, walletCards)),
    ).toEqual([false, false]);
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
