import type { OpenedPack } from '../../services/clients/CollectiblesApi.types';
import React, { useState } from 'react';
import { useCollectiblesCard } from '../../hooks/collectibles-api/useCollectiblesCard';
import { useCollectiblesPresentation } from '../../hooks/presentation/useCollectiblesPresentation';
import { useNavigation } from '@react-navigation/native';
import type {
  CollectiblesInventoryCard,
  CollectiblesWalletAccount,
} from '../../types/collectibles';
import CollectiblesPublicCard, {
  type PublicCardSaleReceipt,
} from '../CollectiblesPack/CollectiblesPublicCard';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useAvailableCollectiblesPackTypes } from '../../hooks/presentation/useAvailableCollectiblesPackTypes';
import { usePackPartnerAccount } from '../../providers/pack-partner/hooks/usePackPartnerAccount';
import { useUsdcBalance } from '../../providers/pack-partner/hooks/useUsdcBalance';
import { getCollectiblesPackArtwork } from '../../constants/packArtwork';
import PackPurchaseSheet from '../../components/PackPurchaseSheet';
import { resolveDiscoveryPack } from '../../components/CollectiblesDiscovery/discoveryPack';

/** Public and historical discovery share the same read-only interactive card screen. */
export const DiscoveryCardDetail = ({
  card,
  onClose,
  saleReceipt,
  sourcePackType,
  sourcePackName,
  caption,
  opening,
}: {
  card: CollectiblesInventoryCard;
  onClose: () => void;
  caption?: string;
  opening?: OpenedPack;
  saleReceipt?: PublicCardSaleReceipt;
  sourcePackType?: string;
  sourcePackName?: string;
}): React.JSX.Element => {
  const navigation = useNavigation<AppNavigationProp>();
  const { online } = useCollectiblesPresentation();
  const { data: detail } = useCollectiblesCard(card.cardId, false, {
    enabled: online && Boolean(card.cardId),
  });
  // Historical valuations belong to the opening. Live metadata may fill display details.
  const displayCard = detail
    ? {
        ...card,
        backImageUrl: card.backImageUrl ?? detail.backImageUrl,
        backThumbnailUrl: card.backThumbnailUrl ?? detail.backThumbnailUrl,
        imageUrl: card.imageUrl ?? detail.imageUrl,
        thumbnailUrl: card.thumbnailUrl ?? detail.thumbnailUrl,
        gradingCompany: card.gradingCompany ?? detail.gradingCompany,
        gradingId: card.gradingId ?? detail.gradingId,
        year: card.year ?? detail.year,
        set: card.set ?? detail.set,
      }
    : card;
  const { packs } = useAvailableCollectiblesPackTypes(
    {},
    { enabled: !saleReceipt },
  );
  const account = usePackPartnerAccount();
  const [reviewAccount, setReviewAccount] =
    useState<CollectiblesWalletAccount>();
  const { source, buyPack } = resolveDiscoveryPack(card, packs, sourcePackType);
  const balance = useUsdcBalance(buyPack?.assetId, reviewAccount?.id);
  if (
    reviewAccount &&
    (reviewAccount.id !== account?.id ||
      reviewAccount.address !== account?.address)
  ) {
    setReviewAccount(undefined);
  }
  if (reviewAccount && buyPack && !saleReceipt) {
    return (
      <PackPurchaseSheet
        pack={buyPack}
        account={reviewAccount}
        balance={balance.baseUnits}
        onClose={() => setReviewAccount(undefined)}
        onPurchased={(purchaseMemo, options) => {
          onClose();
          navigation.navigate(Routes.COLLECTIBLES.REVEAL, {
            memo: purchaseMemo,
            skipReveal: options?.skipReveal,
          });
        }}
      />
    );
  }
  return (
    <CollectiblesPublicCard
      card={displayCard}
      opening={opening}
      onClose={onClose}
      saleReceipt={saleReceipt}
      contextLabel={caption}
      sourcePackName={
        source
          ? (getCollectiblesPackArtwork(source.packType).name ?? source.name)
          : sourcePackName
      }
      onBuyPack={
        buyPack && account && !saleReceipt
          ? (): void => setReviewAccount(account)
          : undefined
      }
    />
  );
};
