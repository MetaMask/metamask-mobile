import type { TokenDetailsV1TabKey } from '../constants/constants';
import { useTdpSduiSpec } from './useTdpSduiSpec';

interface UseTdpTabsSduiConfigParams {
  assetId: string | null | undefined;
  vsCurrency?: string;
  enabled: boolean;
}

export const useTdpTabsSduiConfig = ({
  assetId,
  vsCurrency = 'usd',
  enabled,
}: UseTdpTabsSduiConfigParams): { data: TokenDetailsV1TabKey[] | null } => {
  const { data } = useTdpSduiSpec({ assetId, vsCurrency, enabled });
  return { data: data?.tabs ?? null };
};
