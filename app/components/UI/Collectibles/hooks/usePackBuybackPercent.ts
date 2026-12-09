import { useCollectiblesPackTypes } from './collectibles-api/useCollectiblesPackTypes';

export function usePackBuybackPercent(packCode: string) {
  const { data: catalog } = useCollectiblesPackTypes();

  return (
    catalog?.items.find(
      (item) => item.packType === packCode || item.external_id === packCode,
    )?.instantBuybackPercent ?? 0
  );
}
