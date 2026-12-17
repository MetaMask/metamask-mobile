import type { Spec } from '@json-render/core';
import { useTdpSduiSpec } from '../../../hooks/useTdpSduiSpec';

interface UseTokenOverviewSduiSpecParams {
  assetId: string | null | undefined;
  vsCurrency: string;
  enabled: boolean;
}

export const useTokenOverviewSduiSpec = ({
  assetId,
  vsCurrency,
  enabled,
}: UseTokenOverviewSduiSpecParams): { data: Spec | null } => {
  const { data } = useTdpSduiSpec({ assetId, vsCurrency, enabled });
  return { data: data?.overviewSpec ?? null };
};
