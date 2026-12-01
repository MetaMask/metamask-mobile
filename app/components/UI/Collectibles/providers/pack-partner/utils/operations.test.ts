import type {
  PackPartnerCard,
  PackPartnerPackOperation,
} from '../types/packPartner';
import { patchOperation } from './operations';

const NOW = 1_800_000_000_000;

const createOperation = (
  overrides: Partial<PackPartnerPackOperation> = {},
): PackPartnerPackOperation => ({
  memo: 'cc-memo-1',
  packCode: 'pokemon_50',
  packName: 'Elite Pokémon Collectibles Pack',
  price: 50,
  priceAmount: '50000000',
  status: 'submitted',
  createdAt: NOW - 1000,
  updatedAt: NOW - 1000,
  ...overrides,
});

const createCard = (
  overrides: Partial<PackPartnerCard> = {},
): PackPartnerCard => ({
  mint: 'MintA',
  name: 'Giratina EX',
  acquiredAt: NOW - 10_000,
  buyback: { status: 'unknown' },
  ...overrides,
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

  it('sets the awarded mint and result when the pack is opened', () => {
    const card = createCard({ memo: 'cc-memo-1' });
    const operation = createOperation({ status: 'paid' });

    const next = patchOperation(
      operation,
      { status: 'opened', mint: card.mint, result: card },
      NOW,
    );

    expect(next).toStrictEqual({
      ...operation,
      status: 'opened',
      mint: 'MintA',
      result: card,
      updatedAt: NOW,
    });
  });

  it('removes the result and mint patched as undefined', () => {
    const operation = createOperation({
      status: 'opened',
      mint: 'MintA',
      result: createCard(),
    });

    const next = patchOperation(
      operation,
      { status: 'failed', mint: undefined, result: undefined },
      NOW,
    );

    expect(next).not.toHaveProperty('mint');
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
      { status: 'opened', mint: 'MintA' },
      NOW,
    );

    expect(next).toStrictEqual({
      ...operation,
      status: 'opened',
      mint: 'MintA',
      updatedAt: NOW,
    });
    expect(next.result).toBe(card);
  });
});
