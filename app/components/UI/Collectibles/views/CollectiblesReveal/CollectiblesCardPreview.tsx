import { getCardTitle } from '../../components/CardDisplay/cardLabels';
import React, { useCallback } from 'react';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HeaderStandard } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { AppStackNavigationProp } from '../../../../../core/NavigationService/types';
import PackReveal from '../../components/PackReveal';
import OwnedCardState from '../../components/CardDisplay/OwnedCardState';
import { CollectiblesRevealTestIds } from '../../Collectibles.testIds';
import { useOwnedCollectiblesCard } from '../../hooks/presentation/useOwnedCollectiblesCard';

/** Replays a collected card without mounting the purchase or buyback flows. */
const CollectiblesCardPreview = ({ cardId }: { cardId: string }) => {
  const tw = useTailwind();
  const navigation = useNavigation<AppStackNavigationProp>();
  const isFocused = useIsFocused();
  const { card, isLoading, error, refetch } = useOwnedCollectiblesCard(cardId);
  const close = useCallback(() => navigation.goBack(), [navigation]);

  return (
    <SafeAreaView
      edges={card ? ['top', 'left', 'right'] : ['left', 'right']}
      style={tw.style('flex-1 bg-default')}
      testID={CollectiblesRevealTestIds.CONTAINER}
    >
      {!card && (
        <HeaderStandard
          includesTopInset
          onClose={close}
          closeButtonProps={{ testID: CollectiblesRevealTestIds.CLOSE_BUTTON }}
        />
      )}
      {card ? (
        <PackReveal
          key={card.cardId}
          name={getCardTitle(card)}
          image={card.imageUrl ?? undefined}
          previewImage={card.thumbnailUrl ?? undefined}
          year={card.year ?? undefined}
          gradingCompany={card.gradingCompany ?? undefined}
          grade={card.grade ?? undefined}
          rarity={card.rarity ?? undefined}
          isActive={isFocused}
          onRevealed={close}
        />
      ) : (
        <OwnedCardState
          isLoading={isLoading}
          error={error}
          onRetry={() => {
            refetch().catch(() => undefined);
          }}
        />
      )}
    </SafeAreaView>
  );
};

export default CollectiblesCardPreview;
