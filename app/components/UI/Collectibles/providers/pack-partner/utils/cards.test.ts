import { PACK_PARTNER_TIMINGS } from '../constants/packPartner';
import { PpWalletCardStruct, type PpWalletCard } from '../schemas/packPartner';
import { create } from '@metamask/superstruct';
import type { PackPartnerCard } from '../types/packPartner';
import {
  buybackFromAvailability,
  cardFromWalletCard,
  isInBuybackWindow,
  inventoryCardFromNft,
  sortOwnedCards,
} from './cards';

const NOW = 1_800_000_000_000;

const MINT = 'MintA111111111111111111111111111111111111111';

describe('inventoryCardFromNft', () => {
  it('preserves the Set attribute separately from the original NFT name', () => {
    const nft = {
      nft_address: MINT,
      content: {
        metadata: {
          name: '2024 Exeggcute CGC 10',
          attributes: [
            { trait_type: 'Set', value: 'Paradise Dragona - sv7a - Japanese' },
            { trait_type: 'Year', value: '2024' },
            { trait_type: 'Category', value: 'Pokemon' },
            { trait_type: 'Grading ID', value: 'certificate-123' },
          ],
        },
      },
    };

    const card = inventoryCardFromNft(nft);

    expect(card.set).toBe('Paradise Dragona - sv7a - Japanese');
    expect(card.name).toBe(nft.content.metadata.name);
    expect(card).toMatchObject({
      year: '2024',
      category: 'Pokemon',
      gradingId: 'certificate-123',
    });
    expect(card).not.toHaveProperty('buyback');
  });

  it.each([
    ['  Pikachu  ', 'Pikachu'],
    [' \t ', MINT],
  ])('maps a metadata name of %j to %j', (name, expectedName) => {
    const nft = { nft_address: MINT, content: { metadata: { name } } };

    const card = inventoryCardFromNft(nft);

    expect(card.name).toBe(expectedName);
  });
});

const createWalletCard = (
  overrides: Partial<PpWalletCard> = {},
): PpWalletCard => ({
  nftAddress: MINT,
  itemName: 'Giratina EX (CC)',
  insuredValue: '800',
  grade: 'MINT 9',
  gradingCompany: 'BGS',
  category: 'Pokemon',
  year: 2024,
  set: 'Base',
  frontImage: 'https://cc/front.png',
  backImage: 'https://cc/back.png',
  images: {
    front: 'https://cc/front-full.png',
    frontM: 'https://cc/front-m.png',
    back: 'https://cc/back-full.png',
    backM: 'https://cc/back-m.png',
  },
  lastTransferredAt: '2026-08-01T00:00:00.000Z',
  ...overrides,
});

const createCard = (
  overrides: Partial<PackPartnerCard> = {},
): PackPartnerCard => ({
  mint: MINT,
  name: 'Giratina EX',
  acquiredAt: NOW - 10_000,
  buyback: { status: 'unknown' },
  ...overrides,
});

describe('cardFromWalletCard', () => {
  it.each([
    ['pNFT', 'pnft'],
    ['cnft-core', 'cnft-core'],
  ] as const)(
    'stores the %s standard from the cards API as %s',
    (raw, standard) => {
      const walletCard = createWalletCard({ nftStandard: raw });

      const card = cardFromWalletCard(walletCard);

      expect(card.nftStandard).toBe(standard);
    },
  );

  it('builds the card from the PackPartner cards API', () => {
    const card = cardFromWalletCard(createWalletCard());

    expect(card).toStrictEqual({
      mint: MINT,
      name: 'Giratina EX (CC)',
      nftStandard: 'unknown',
      image: 'https://cc/front-full.png',
      mediumImage: 'https://cc/front-m.png',
      backImage: 'https://cc/back-full.png',
      mediumBackImage: 'https://cc/back-m.png',
      grade: 'MINT 9',
      gradingCompany: 'BGS',
      insuredValue: 800,
      category: 'Pokemon',
      year: '2024',
      set: 'Base',
      acquiredAt: Date.parse('2026-08-01T00:00:00.000Z'),
      buyback: { status: 'unknown' },
    });
  });

  it('uses the front image and mint while leaving a missing transfer date unknown', () => {
    const walletCard = createWalletCard({
      itemName: undefined,
      images: null,
      lastTransferredAt: undefined,
    });

    const card = cardFromWalletCard(walletCard);

    expect(card.name).toBe(MINT);
    expect(card.image).toBe('https://cc/front.png');
    expect(card.backImage).toBe('https://cc/back.png');
    expect(card.mediumImage).toBeUndefined();
    expect(card.mediumBackImage).toBeUndefined();
    expect(card.acquiredAt).toBe(0);
  });

  it('falls back to medium images when the originals are unavailable', () => {
    const walletCard = createWalletCard({
      images: {
        frontM: 'https://cc/front-m.png',
        backM: 'https://cc/back-m.png',
      },
      frontImage: undefined,
      backImage: undefined,
    });

    const card = cardFromWalletCard(walletCard);

    expect(card.image).toBe('https://cc/front-m.png');
    expect(card.backImage).toBe('https://cc/back-m.png');
    expect(card.mediumImage).toBe('https://cc/front-m.png');
    expect(card.mediumBackImage).toBe('https://cc/back-m.png');
  });

  it('leaves the grading certificate absent when only the card serial is known', () => {
    const walletCard = createWalletCard({ serial: '017' });

    const card = cardFromWalletCard(walletCard);

    expect(card.gradingId).toBeUndefined();
  });

  it.each([
    ['USDC', '20', 20],
    ['USD', 20, 20],
    ['USDC', 0, 0],
  ] as const)(
    'reads an active %s listing priced at %p',
    (currency, price, expected) => {
      const walletCard = create(
        createWalletCard({ listing: { status: 'Active', currency, price } }),
        PpWalletCardStruct,
      );

      const card = cardFromWalletCard(walletCard);

      expect(card.listedPriceUsd).toBe(expected);
      expect(card.insuredValue).toBe(800);
    },
  );

  it.each([
    undefined,
    { status: 'Closed', currency: 'USDC', price: '20' },
    { status: 'Active', currency: 'SOL', price: '20' },
    { status: 'Active', price: '20' },
    { currency: 'USDC', price: '20' },
  ])('ignores an absent or unsupported listing %p', (listing) => {
    const walletCard = createWalletCard({ listing });

    const card = cardFromWalletCard(walletCard);

    expect(card).not.toHaveProperty('listedPriceUsd');
  });

  it.each(['-20', 'not a price', '', 'Infinity', null])(
    'ignores an asking price of %p',
    (price) => {
      const walletCard = createWalletCard({
        listing: { status: 'Active', currency: 'USDC', price },
      });

      const card = cardFromWalletCard(walletCard);

      expect(card).not.toHaveProperty('listedPriceUsd');
    },
  );
});

describe('buybackFromAvailability', () => {
  it('maps an available offer', () => {
    const buyback = buybackFromAvailability({
      available: true,
      amount: '100',
    });

    expect(buyback).toStrictEqual({ status: 'available', amount: '100' });
  });

  it('maps an unavailable offer', () => {
    const buyback = buybackFromAvailability({ available: false });

    expect(buyback).toStrictEqual({ status: 'unavailable' });
  });
});

describe('isInBuybackWindow', () => {
  const { BUYBACK_WINDOW } = PACK_PARTNER_TIMINGS;

  it.each([
    [true, 'acquired just now', NOW],
    [true, 'acquired just inside 72h', NOW - BUYBACK_WINDOW + 1],
    [false, 'acquired exactly 72h ago', NOW - BUYBACK_WINDOW],
    [false, 'acquired more than 72h ago', NOW - BUYBACK_WINDOW - 1],
    [true, 'with an unknown acquisition date', 0],
  ])('returns %p for a card %s', (expected, _label, acquiredAt) => {
    const card = createCard({ acquiredAt });

    const inWindow = isInBuybackWindow(card, NOW);

    expect(inWindow).toBe(expected);
  });
});

describe('sortOwnedCards', () => {
  it('returns an empty list without cards', () => {
    expect(sortOwnedCards([])).toStrictEqual([]);
  });

  it('sorts by acquisition date, newest first, then by mint', () => {
    const unknown = createCard({ mint: 'A', acquiredAt: 0 });
    const older = createCard({ mint: 'B', acquiredAt: 1 });
    const newerC = createCard({ mint: 'C', acquiredAt: 2 });
    const newerD = createCard({ mint: 'D', acquiredAt: 2 });

    const sorted = sortOwnedCards([unknown, newerD, older, newerC]);

    expect(sorted.map((card) => card.mint)).toStrictEqual(['C', 'D', 'B', 'A']);
  });

  it('returns a copy and leaves the input order unchanged', () => {
    const older = createCard({ mint: 'A', acquiredAt: 1 });
    const newer = createCard({ mint: 'B', acquiredAt: 2 });
    const cards = [older, newer];

    const sorted = sortOwnedCards(cards);

    expect(sorted).not.toBe(cards);
    expect(cards).toStrictEqual([older, newer]);
    expect(sorted[0]).toBe(newer);
  });

  it('keeps a sold card in the server snapshot', () => {
    const sold = createCard({
      mint: 'A',
      acquiredAt: 2,
      sale: { status: 'completed', amount: '1', updatedAt: NOW },
    });
    const owned = createCard({ mint: 'B', acquiredAt: 1 });

    const sorted = sortOwnedCards([owned, sold]);

    expect(sorted).toStrictEqual([sold, owned]);
  });
});
