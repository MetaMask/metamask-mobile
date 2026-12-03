import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../../../../reducers';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  Button,
  ButtonVariant,
  Text,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useCollectiblesWalletPacks } from '../../hooks/collectibles-api/useCollectiblesWalletPacks';
import { usePrepareIndexedOpening } from '../../providers/pack-partner/hooks/usePackPartnerCommands';
import { selectPackPartnerOperations } from '../../providers/pack-partner/selectors/packPartner';
import {
  INDEXED_PURCHASE_LOOKBACK,
  isRecentPartnerPurchase,
} from '../../providers/pack-partner/utils/indexedPurchase';

/** Reading the index is passive. Only a tap restores the original payment's memo. */
export const IndexedPurchaseNotices = ({
  address,
  onOpen,
}: {
  address: string;
  onOpen: (memo: string) => void;
}): React.ReactElement | null => {
  const [since] = useState(() =>
    new Date(Date.now() - INDEXED_PURCHASE_LOOKBACK).toISOString(),
  );
  const history = useCollectiblesWalletPacks(
    {
      account: { namespace: 'solana', address: address ?? '' },
      status: 'purchased',
      since,
      limit: 20,
    },
    { enabled: Boolean(address) },
  );
  const prepare = usePrepareIndexedOpening();
  const local = useSelector((state: RootState) =>
    selectPackPartnerOperations(state, address),
  );
  const purchases = history.data?.pages
    .flatMap(({ items }) => items)
    .filter((pack) => isRecentPartnerPurchase(pack, address, Date.now()))
    .filter(({ external_id: memo }) => !local?.[memo]);
  if (!purchases?.length && !history.hasNextPage) return null;
  return (
    <Box twClassName="px-4 pb-3" gap={2}>
      {purchases?.map((pack) => (
        <BannerAlert
          key={pack.packId}
          severity={BannerAlertSeverity.Info}
          title={pack.packName}
          description={strings('collectibles_discovery.pending_purchase')}
          actionButtonLabel={strings('collectibles_discovery.open')}
          actionButtonOnPress={() => {
            if (!prepare.isPending) {
              prepare.mutate(
                {
                  address,
                  packId: pack.packId,
                  assetId: pack.purchase.token.id,
                  memo: pack.external_id,
                  paymentSignature: pack.purchase.transactionId,
                  packCode: pack.packType.slice('pack_partner:'.length),
                  packName: pack.packName,
                  priceAmount: pack.purchase.amount,
                  turbo: pack.turbo ?? undefined,
                },
                {
                  onSuccess: (memo) => onOpen(memo),
                  onError: () => {
                    history.refetch().catch(() => undefined);
                  },
                },
              );
            }
          }}
        />
      ))}
      {prepare.isError && (
        <Text>{strings('collectibles.toast.open_failed')}</Text>
      )}
      {history.hasNextPage && (
        <Button
          variant={ButtonVariant.Tertiary}
          isDisabled={history.isFetchingNextPage}
          onPress={() => {
            history.fetchNextPage().catch(() => undefined);
          }}
        >
          {strings('collectibles_discovery.see_more')}
        </Button>
      )}
    </Box>
  );
};
