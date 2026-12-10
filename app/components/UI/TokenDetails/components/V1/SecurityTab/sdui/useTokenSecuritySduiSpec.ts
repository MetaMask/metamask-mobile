import type { Spec } from '@json-render/core';
import { useQuery } from '@tanstack/react-query';
import { handleFetch } from '@metamask/controller-utils';

interface SduiTokenSecurityResponse {
  specVersion: string;
  surface: string;
  meta: {
    assetId: string;
  };
  spec: Spec;
}

interface UseTokenSecuritySduiSpecParams {
  assetId: string | null | undefined;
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

export const useTokenSecuritySduiSpec = ({
  assetId,
  enabled,
}: UseTokenSecuritySduiSpecParams) =>
  useQuery<Spec | null>({
    queryKey: ['sdui', 'token-security', assetId],
    enabled: enabled && Boolean(assetId),
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      if (!assetId) {
        return null;
      }

      const params = new URLSearchParams({ assetId });
      const url = `${getSduiBaseUrl()}/sdui/token-security?${params.toString()}`;
      const response = (await handleFetch(
        url,
      )) as Partial<SduiTokenSecurityResponse>;

      if (
        response?.surface !== 'token-security' ||
        !isValidSpec(response?.spec)
      ) {
        return null;
      }

      return response.spec;
    },
  });
