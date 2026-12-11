import type { Spec } from '@json-render/core';
import { useQuery } from '@tanstack/react-query';
import { handleFetch } from '@metamask/controller-utils';

interface SduiYourBalanceResponse {
  specVersion: string;
  surface: string;
  meta: {
    assetId: string;
  };
  spec: Spec;
}

interface UseYourBalanceSduiSpecParams {
  assetId: string | undefined;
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

export const useYourBalanceSduiSpec = ({
  assetId,
  enabled,
}: UseYourBalanceSduiSpecParams) =>
  useQuery<Spec | null>({
    queryKey: ['sdui', 'your-balance', assetId],
    enabled: enabled && Boolean(assetId),
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      if (!assetId) {
        return null;
      }

      const params = new URLSearchParams({ assetId });
      const url = `${getSduiBaseUrl()}/sdui/your-balance?${params.toString()}`;
      const response = (await handleFetch(
        url,
      )) as Partial<SduiYourBalanceResponse>;

      if (
        response?.surface !== 'your-balance' ||
        !isValidSpec(response?.spec)
      ) {
        return null;
      }

      return response.spec;
    },
  });
