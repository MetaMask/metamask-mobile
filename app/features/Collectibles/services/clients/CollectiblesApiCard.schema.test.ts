import { is } from '@metamask/superstruct';
import { walletCardSnapshotStruct } from './CollectiblesApiCard.schema';
import fixture from './fixtures/devnet.json';

const snapshot = {
  items: [fixture.card],
  nextCursor: null,
  totalInsuredValue: fixture.card.insuredValue,
  asOf: '2026-11-26T12:00:00Z',
};

describe('walletCardSnapshotStruct', () => {
  it('accepts a complete API snapshot with externalCategoryId', () => {
    expect(is(snapshot, walletCardSnapshotStruct)).toBe(true);
  });

  it.each(['category', 'externalCategory'])(
    'accepts a complete API snapshot with the legacy %s field',
    (field) => {
      const {
        categoryId: _categoryId,
        externalCategoryId,
        ...legacyCard
      } = fixture.card;

      const valid = is(
        {
          ...snapshot,
          items: [{ ...legacyCard, [field]: externalCategoryId }],
        },
        walletCardSnapshotStruct,
      );

      expect(valid).toBe(true);
    },
  );

  it.each([
    { cardId: ' ' },
    { insuredValue: '-1' },
    { insuredValue: '1.25' },
    { externalCategoryId: 1 },
    { nftStandard: 'unsupported' },
    { buyback: { status: 'available', amount: '1.5' } },
  ])('rejects incompatible stored card fields %j', (fields) => {
    const invalid = { ...snapshot, items: [{ ...fixture.card, ...fields }] };

    const valid = is(invalid, walletCardSnapshotStruct);

    expect(valid).toBe(false);
  });
});
