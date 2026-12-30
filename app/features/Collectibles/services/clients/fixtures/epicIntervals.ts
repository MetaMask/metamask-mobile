import { hourMs } from '../../../Collectibles.constants';
import fixture from './devnet.json';

export const historicalEpicPullCounts = [
  150, 22, 47, 19, 0, 86, 124, 3, 92, 44, 187, 12, 75, 60, 15, 201, 23, 9, 38,
];

export const epicSamples = fixture.openedPacks
  .filter(({ card }) => card.rarity === 'epic')
  .map((pack) => ({
    ...pack,
    status: 'opened' as const,
    enrichmentStatus: 'complete' as const,
    recipient: { ...pack.recipient, namespace: 'solana' as const },
    card: { ...pack.card, rarity: 'epic' as const },
  }));

/**
 * Give each historical opening a distinct pack and card identity.
 * Preview cards reuse the matching pack type's artwork.
 */
export const historicalEpicPacks = epicSamples.flatMap((pack, packIndex) =>
  historicalEpicPullCounts.map((_, index) => {
    const packId =
      'ee' +
      String(packIndex * historicalEpicPullCounts.length + index + 1).padStart(
        62,
        '0',
      );
    const occurredAt = new Date(
      Date.parse(pack.opening.occurredAt) - (index + 1) * 24 * hourMs,
    ).toISOString();
    return {
      ...pack,
      packId,
      opening: { ...pack.opening, occurredAt },
      card: {
        ...pack.card,
        cardId: 'mock:epic:' + packId,
        external_id: packId,
      },
    };
  }),
);
