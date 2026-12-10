import type { Spec } from '@json-render/core';
import { useQuery } from '@tanstack/react-query';
import { handleFetch } from '@metamask/controller-utils';

interface SduiTokenOverviewResponse {
  specVersion: string;
  surface: string;
  meta: {
    assetId: string;
    vsCurrency: string;
  };
  spec: Spec;
}

interface UseTokenOverviewSduiSpecParams {
  assetId: string | null | undefined;
  vsCurrency: string;
  enabled: boolean;
}

const DEFAULT_SDUI_API_URL = 'http://localhost:3080';

const getSduiBaseUrl = (): string =>
  process.env.SDUI_API_URL ?? DEFAULT_SDUI_API_URL;

const isValidSpec = (value: unknown): value is Spec => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.root === 'string' &&
    Boolean(candidate.elements) &&
    typeof candidate.elements === 'object'
  );
};

export const useTokenOverviewSduiSpec = ({
  assetId,
  vsCurrency,
  enabled,
}: UseTokenOverviewSduiSpecParams) =>
  useQuery<Spec | null>({
    queryKey: ['sdui', 'token-overview', assetId, vsCurrency],
    enabled: enabled && Boolean(assetId),
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      if (!assetId) {
        return null;
      }

      const params = new URLSearchParams({ assetId, vsCurrency });
      const url = `${getSduiBaseUrl()}/sdui/token-overview?${params.toString()}`;
      const response = (await handleFetch(
        url,
      )) as Partial<SduiTokenOverviewResponse>;

      if (
        response?.surface !== 'token-overview' ||
        !isValidSpec(response?.spec)
      ) {
        return null;
      }

      return response.spec;
    },
  });
