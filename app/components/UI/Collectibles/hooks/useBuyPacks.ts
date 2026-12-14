import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { usePackPartnerAccount } from '../providers/pack-partner/hooks/usePackPartnerAccount';
import {
  createPackPartnerError,
  toPackPartnerError,
} from '../providers/pack-partner/services/errors';
import type { PackPartnerPackRef } from '../providers/pack-partner/types/packPartner';

export function useBuyPacks(pack: PackPartnerPackRef) {
  const account = usePackPartnerAccount();
  const memoRef = useRef<string | undefined>(undefined);

  return useMutation({
    networkMode: 'always',
    mutationFn: async (quantity: number) => {
      if (!account || quantity !== 1) {
        throw createPackPartnerError({ code: 'CONFIGURATION_ERROR' });
      }

      const { CollectiblesController } = Engine.context;
      memoRef.current ??= await CollectiblesController.generatePack({
        account,
        pack,
      });
      const card = await CollectiblesController.completePack({
        account,
        memo: memoRef.current,
      });

      if (!card) {
        throw createPackPartnerError({ code: 'PACK_FAILED' });
      }

      memoRef.current = undefined;

      return { cardId: card.cardId };
    },
    onError: (error) => {
      Logger.error(toPackPartnerError(error), 'Collectibles: buy failed');
    },
  });
}
