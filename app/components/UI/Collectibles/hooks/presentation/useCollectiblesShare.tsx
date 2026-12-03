import { usdFromBaseUnits } from '../../utils/format';
import React, { useEffect, useState } from 'react';
import {
  getCardTitle,
  getGradeLabel,
} from '../../components/CardDisplay/cardLabels';
import CollectiblesShareComposer from '../../components/CollectiblesShareComposer/CollectiblesShareComposer';
import type { CollectiblesCard } from '../../types/collectibles';
import type { CollectiblesCardShareSnapshot } from '../../services/clients/CollectiblesSocialApi.types';
import { usePackPartnerAccount } from '../../providers/pack-partner/hooks/usePackPartnerAccount';

/** Snapshot once when opening the composer; later wallet updates cannot change the draft. */
export function useCollectiblesShare() {
  const account = usePackPartnerAccount();
  const [cards, setCards] = useState<CollectiblesCardShareSnapshot[]>();
  useEffect(() => setCards(undefined), [account?.address]);
  const open = (selected: CollectiblesCard[]) => {
    setCards(
      selected.map((card) => ({
        cardId: card.cardId,
        name: getCardTitle(card),
        imageUrl: card.thumbnailUrl ?? card.imageUrl ?? null,
        insuredValueUsd:
          usdFromBaseUnits(card.insuredValue)?.toString() ?? null,
        rarity: card.rarity ?? undefined,
        grade: getGradeLabel(card),
        memo: card.memoId ?? undefined,
      })),
    );
  };
  return {
    open,
    composer: cards ? (
      <CollectiblesShareComposer
        cards={cards}
        onClose={() =>
          setCards((current) => (current === cards ? undefined : current))
        }
      />
    ) : null,
  };
}
