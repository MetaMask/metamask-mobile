import { useQuery } from '@tanstack/react-query';
import { handleFetch } from '@metamask/controller-utils';
import type { TokenDetailsV1TabKey } from '../constants/constants';

interface TdpTabConfig {
  id: TokenDetailsV1TabKey;
  labelKey: string;
  kind: 'native' | 'sdui';
  surface?: string;
}

interface SduiTdpTabsResponse {
  specVersion: string;
  surface: string;
  meta: {
    assetId: string;
    tabs: TdpTabConfig[];
  };
}

interface UseTdpTabsSduiConfigParams {
  assetId: string | null | undefined;
  enabled: boolean;
}

const VALID_TAB_KEYS = new Set<TokenDetailsV1TabKey>([
  'overview',
  'security',
  'holders',
  'feed',
]);

const DEFAULT_SDUI_API_URL = 'http://localhost:3080';

const getSduiBaseUrl = (): string =>
  process.env.SDUI_API_URL ?? DEFAULT_SDUI_API_URL;

export const useTdpTabsSduiConfig = ({
  assetId,
  enabled,
}: UseTdpTabsSduiConfigParams) =>
  useQuery<TokenDetailsV1TabKey[] | null>({
    queryKey: ['sdui', 'tdp-tabs', assetId],
    enabled: enabled && Boolean(assetId),
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      if (!assetId) {
        return null;
      }

      const params = new URLSearchParams({ assetId });
      const url = `${getSduiBaseUrl()}/sdui/tdp-tabs?${params.toString()}`;
      const response = (await handleFetch(url)) as Partial<SduiTdpTabsResponse>;

      if (
        response?.surface !== 'tdp-tabs' ||
        !Array.isArray(response?.meta?.tabs)
      ) {
        return null;
      }

      const tabs = response.meta.tabs
        .map((tab) => tab.id)
        .filter((id): id is TokenDetailsV1TabKey => VALID_TAB_KEYS.has(id));

      return tabs.length > 0 ? tabs : null;
    },
  });
