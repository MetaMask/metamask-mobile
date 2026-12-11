import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { Spec } from '@json-render/core';
import { handleFetch } from '@metamask/controller-utils';
import type { TokenDetailsV1TabKey } from '../constants/constants';

interface TdpTabConfig {
  id: TokenDetailsV1TabKey;
  labelKey?: string;
  label?: string;
  kind: 'native' | 'sdui';
  surface?: string;
}

interface SduiTdpResponse {
  specVersion: string;
  surface: 'tdp';
  meta: {
    assetId: string;
    vsCurrency: string;
    tabs: TdpTabConfig[];
  };
  surfaces: {
    'token-overview'?: Spec;
    'token-security'?: Spec;
  };
}

export interface TdpSduiData {
  tabs: TokenDetailsV1TabKey[] | null;
  overviewSpec: Spec | null;
  securitySpec: Spec | null;
}

interface UseTdpSduiSpecParams {
  assetId: string | null | undefined;
  vsCurrency?: string;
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

const isValidSpec = (spec: unknown): spec is Spec =>
  Boolean(
    spec &&
      typeof spec === 'object' &&
      'root' in spec &&
      typeof (spec as Spec).root === 'string' &&
      'elements' in spec &&
      Boolean((spec as Spec).elements),
  );

export const useTdpSduiSpec = ({
  assetId,
  vsCurrency = 'usd',
  enabled,
}: UseTdpSduiSpecParams): UseQueryResult<TdpSduiData | null> =>
  useQuery<TdpSduiData | null>({
    queryKey: ['sdui', 'tdp', assetId, vsCurrency],
    enabled: enabled && Boolean(assetId),
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      if (!assetId) {
        return null;
      }

      const params = new URLSearchParams({
        assetId,
        vsCurrency,
      });
      const url = `${getSduiBaseUrl()}/sdui/tdp?${params.toString()}`;
      const response = (await handleFetch(url)) as Partial<SduiTdpResponse>;

      if (response?.surface !== 'tdp') {
        return null;
      }

      const tabs = Array.isArray(response.meta?.tabs)
        ? response.meta.tabs
            .map((tab) => tab.id)
            .filter((id): id is TokenDetailsV1TabKey => VALID_TAB_KEYS.has(id))
        : [];

      const overviewCandidate = response.surfaces?.['token-overview'];
      const securityCandidate = response.surfaces?.['token-security'];

      return {
        tabs: tabs.length > 0 ? tabs : null,
        overviewSpec: isValidSpec(overviewCandidate) ? overviewCandidate : null,
        securitySpec: isValidSpec(securityCandidate) ? securityCandidate : null,
      };
    },
  });
