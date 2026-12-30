import {
  buybackWindowMs,
  hourMs,
  minuteMs,
} from '../../../Collectibles.constants';
import type { ApiCard } from '../CollectiblesApiCard.schema';
import type { OpenedPack } from '../CollectiblesApi.types';
import fixture from './devnet.json';
import walletCards from './walletCards.json';

const packs = fixture.catalogue.items.map(({ pack }) => pack);
const template = fixture.openedPacks[0] as OpenedPack;
const offerAges = [
  minuteMs,
  hourMs,
  6 * hourMs,
  24 * hourMs,
  48 * hourMs,
  buybackWindowMs - 35 * minuteMs,
];

/** Anchor offers once so refreshing the detail never extends a countdown. */
export function createCollection(now: number): {
  cards: ApiCard[];
  openings: OpenedPack[];
  feed: OpenedPack[];
  asOf: string;
} {
  const openings: OpenedPack[] = [];
  const cards = walletCards.items.map((item, index): ApiCard => {
    const pack =
      packs.find((candidate) => candidate.packType === item.sourcePackType) ??
      packs.find((candidate) => candidate.categoryId === item.categoryId) ??
      packs.find((candidate) => candidate.code === 'sports_25') ??
      packs[0];
    const age = offerAges[index] ?? buybackWindowMs + index * hourMs;
    const acquiredAt = new Date(now - age).toISOString();
    const card = item as ApiCard;
    const memo = card.memoId ?? null;
    const packId = (index + 1).toString(16).padStart(64, '0');
    const pokedexEntryId = item.name?.includes('Pikachu') ? 25 : null;
    openings.push({
      ...template,
      packId,
      memoId: memo,
      external_id: memo,
      packType: pack.packType,
      packName: pack.name,
      buyer: template.recipient,
      purchase: {
        occurredAt: acquiredAt,
        transactionId: packId,
        token: { id: pack.assetId, decimals: 6 },
        amount: pack.price,
        amountUsd: pack.price,
      },
      opening: { occurredAt: acquiredAt, transactionId: null },
      card: {
        ...item,
        rarity: card.rarity,
        pokedexEntryId,
      },
    });
    return {
      ...card,
      acquiredAt,
      sourcePackType: pack.packType,
      buyback:
        age < buybackWindowMs
          ? {
              status: 'available',
              amount: String(
                Math.floor(
                  (Number(item.insuredValue) * pack.instantBuybackPercent) /
                    100,
                ),
              ),
              assetId: pack.assetId,
              expiresAt: now - age + buybackWindowMs,
            }
          : { status: index === offerAges.length ? 'unknown' : 'unavailable' },
    };
  });
  // A past sale belongs to history, never to the current inventory.
  const samples = fixture.openedPacks as OpenedPack[];
  const sold = samples[1];
  const seller = {
    ...fixture.openedPacks[0].recipient,
    namespace: 'solana' as const,
  };
  const occurredAt = new Date(now - 8 * 24 * hourMs).toISOString();
  const purchase = {
    occurredAt,
    transactionId: 'mock-purchase',
    token: { id: packs[0].assetId, decimals: 6 },
    amount: '50000000',
    amountUsd: '50000000',
  };
  openings.push({
    ...sold,
    packId: 'f'.repeat(64),
    recipient: seller,
    buyer: seller,
    status: 'bought_back',
    purchase,
    opening: { occurredAt, transactionId: null },
    buyback: {
      ...purchase,
      transactionId: 'mock-sale',
      seller,
      recipient: seller,
      amount: '425000000',
      amountUsd: '425000000',
    },
    realizedPnl: '375000000',
  });
  // Older pulls fill the public feed without changing the wallet's history.
  const history = [...openings, ...samples]
    .filter(({ card }) => card.cardId !== sold.card.cardId)
    .map(
      ({ packType, packName, card }, index): OpenedPack => ({
        ...template,
        packId: 'a' + (index + 1).toString(16).padStart(63, '0'),
        packType,
        packName,
        card,
        opening: {
          occurredAt: new Date(
            Date.parse(occurredAt) - (index + 1) * hourMs,
          ).toISOString(),
          transactionId: null,
        },
      }),
    );
  return {
    cards,
    openings,
    feed: [...openings, ...history],
    asOf: new Date(now).toISOString(),
  };
}
