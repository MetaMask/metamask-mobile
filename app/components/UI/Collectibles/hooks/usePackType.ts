import { useCollectiblesPackTypes } from './collectibles-api/useCollectiblesPackTypes';

export function usePackType(packType: string) {
  const query = useCollectiblesPackTypes();

  return {
    ...query,
    data: query.data?.items.find((item) => item.packType === packType),
  };
}
