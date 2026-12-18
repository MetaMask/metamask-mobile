import { createCard as apiCard } from '../../../testUtils/packPartnerFixtures';
import type {
  PackPartnerBuybackOperation,
  PackPartnerCard,
  PackPartnerPackOperation,
} from '../types/packPartner';
import {
  getAttentionOperations,
  patchOperation,
  toCardSale,
  withCardJournal,
} from './operations';

const NOW = 1_800_000_000_000;

const createOperation = (
  overrides: Partial<PackPartnerPackOperation> = {},
): PackPartnerPackOperation => ({
  memo: 'cc-memo-1',
  packCode: 'pokemon_50',
  packName: 'Elite Pokémon Collectibles Pack',
  price: '50000000',
  priceAmount: '50000000',
  status: 'submitted',
  createdAt: NOW - 1000,
  updatedAt: NOW - 1000,
  ...overrides,
});

const createCard = (
  overrides: Partial<PackPartnerCard> = {},
): PackPartnerCard => ({
  ...apiCard(),
  cardId: 'MintA',
  name: 'Giratina EX',
  acquiredAt: new Date(NOW - 10_000).toISOString(),
  buyback: { status: 'unknown' },
  ...overrides,
});

const createSale = (
  overrides: Partial<PackPartnerBuybackOperation> = {},
): PackPartnerBuybackOperation => ({
  cardId: 'MintA',
  memo: 'buyback-memo',
  status: 'pending',
  amount: '42500000',
  submissionAttempted: false,
  createdAt: NOW - 1000,
  updatedAt: NOW - 1000,
  ...overrides,
});

describe('getAttentionOperations', () => {
  it('returns an empty list without operations', () => {
    expect(getAttentionOperations(undefined)).toStrictEqual([]);
  });

  it('returns processing, opened, expired and failed operations newest first', () => {
    const operations = {
      a: createOperation({ memo: 'a', status: 'paid', createdAt: 1 }),
      b: createOperation({ memo: 'b', status: 'opened', createdAt: 3 }),
      c: createOperation({ memo: 'c', status: 'expired', createdAt: 2 }),
      d: createOperation({ memo: 'd', status: 'failed', createdAt: 4 }),
    };

    const result = getAttentionOperations(operations);

    expect(result.map((operation) => operation.memo)).toStrictEqual([
      'd',
      'b',
      'c',
      'a',
    ]);
  });

  it('orders operations created at the same time by memo, descending', () => {
    const operations = {
      a: createOperation({ memo: 'a', createdAt: 1 }),
      b: createOperation({ memo: 'b', createdAt: 1 }),
    };

    const result = getAttentionOperations(operations);

    expect(result.map((operation) => operation.memo)).toStrictEqual(['b', 'a']);
  });
});

describe('patchOperation', () => {
  it('records the submitted purchase without its unsigned transaction and clears the error', () => {
    const generated = {
      status: 'generated',
      transaction: 'unsigned-tx',
      error: { code: 'NETWORK_ERROR' },
    } as const;
    const operation = createOperation(generated);

    const next = patchOperation(
      operation,
      { status: 'submitted', transaction: undefined },
      NOW,
    );

    expect(next).toStrictEqual(
      createOperation({ status: 'submitted', updatedAt: NOW }),
    );
    expect(operation).toStrictEqual(createOperation(generated));
  });

  it('sets the awarded cardId and result when the pack is opened', () => {
    const card = createCard({ memoId: 'cc-memo-1' });
    const operation = createOperation({ status: 'paid' });

    const next = patchOperation(
      operation,
      { status: 'opened', cardId: card.cardId, result: card },
      NOW,
    );

    expect(next).toStrictEqual({
      ...operation,
      status: 'opened',
      cardId: 'MintA',
      result: card,
      updatedAt: NOW,
    });
  });

  it('removes the result and cardId patched as undefined', () => {
    const operation = createOperation({
      status: 'opened',
      cardId: 'MintA',
      result: createCard(),
    });

    const next = patchOperation(
      operation,
      { status: 'failed', cardId: undefined, result: undefined },
      NOW,
    );

    expect(next).not.toHaveProperty('cardId');
    expect(next).not.toHaveProperty('result');
    expect(next.status).toBe('failed');
  });

  it('keeps the required fields and the optional fields left out of the patch', () => {
    const card = createCard();
    const operation = createOperation({
      status: 'paid',
      batchId: 'batch',
      batchMemos: ['cc-memo-1', 'cc-memo-2'],
      turbo: true,
      result: card,
    });

    const next = patchOperation(
      operation,
      { status: 'opened', cardId: 'MintA' },
      NOW,
    );

    expect(next).toStrictEqual({
      ...operation,
      status: 'opened',
      cardId: 'MintA',
      updatedAt: NOW,
    });
    expect(next.result).toBe(card);
  });
});

describe('toCardSale', () => {
  it('returns undefined without a buyback operation', () => {
    expect(toCardSale(undefined)).toBeUndefined();
  });

  it('projects a pending sale without workflow bookkeeping', () => {
    const sale = createSale({ submissionAttempted: true });

    const display = toCardSale(sale);

    expect(display).toStrictEqual({
      status: 'pending',
      amount: '42500000',
      updatedAt: NOW - 1000,
    });
  });

  it('includes the signature once known', () => {
    const sale = createSale({
      status: 'completed',
      signature: 'buyback-signature',
      updatedAt: NOW,
    });

    const display = toCardSale(sale);

    expect(display).toStrictEqual({
      status: 'completed',
      amount: '42500000',
      signature: 'buyback-signature',
      updatedAt: NOW,
    });
  });
});

describe('withCardJournal', () => {
  it('returns the same list without buyback operations', () => {
    const cards = [createCard()];

    expect(withCardJournal(cards, undefined)).toBe(cards);
  });

  it('decorates only the cards with a buyback operation', () => {
    const sold = createCard({ cardId: 'MintA' });
    const kept = createCard({ cardId: 'MintB' });
    const sales = {
      MintA: createSale({
        cardId: 'MintA',
        status: 'completed',
        updatedAt: NOW,
      }),
    };

    const result = withCardJournal([sold, kept], sales);

    expect(result[0]).toStrictEqual({
      ...sold,
      sale: { status: 'completed', amount: '42500000', updatedAt: NOW },
    });
    expect(result[1]).toBe(kept);
    expect(sold).not.toHaveProperty('sale');
  });

  it('keeps an automatic Turbo sale on a card without a buyback operation', () => {
    const turbo = createCard({
      cardId: 'MintTurbo',
      sale: {
        status: 'completed',
        automatic: true,
        amount: '10000000',
        updatedAt: NOW,
      },
    });

    const result = withCardJournal([turbo], { MintA: createSale() });

    expect(result[0]).toBe(turbo);
  });

  it('ignores buyback operations of cards absent from the list', () => {
    const card = createCard({ cardId: 'MintB' });

    const result = withCardJournal([card], { MintA: createSale() });

    expect(result).toStrictEqual([card]);
  });
});
