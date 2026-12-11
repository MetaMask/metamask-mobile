import type { Spec } from '@json-render/core';
import { useTdpSduiSpec } from '../../../../hooks/useTdpSduiSpec';

interface UseTokenSecuritySduiSpecParams {
  assetId: string | null | undefined;
  vsCurrency?: string;
  enabled: boolean;
}

export const useTokenSecuritySduiSpec = ({
  assetId,
  vsCurrency = 'usd',
  enabled,
}: UseTokenSecuritySduiSpecParams): { data: Spec | null } => {
  const { data } = useTdpSduiSpec({ assetId, vsCurrency, enabled });
  return { data: data?.securitySpec ?? null };
};
