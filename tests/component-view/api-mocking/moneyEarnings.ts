import type { InterestHistoryResponse } from '@metamask/money-account-api-data-service';
import Engine from '../../../app/core/Engine';
import type {
  VaultApyHistoryDailyPoint,
  VaultApyHistoryResponse,
} from '../../../app/components/UI/Money/types/moneyHistoricalVaultApys';
import type { VaultCompositionResponse } from '../../../app/components/UI/Money/types/moneyVaultComposition';
import { moneyHistoricalEarningsResponse } from '../../../app/components/UI/Money/__fixtures__/moneyInterestHistory';
import { moneyVaultCompositionResponse } from '../../../app/components/UI/Money/__fixtures__/moneyVaultComposition';
import { restoreFetchPath, stubFetchPath } from './fetchStub';

const MONEY_EARNINGS_PATH =
  '/v1/positions/0x1234567890abcdef1234567890abcdef12345678/interest-history';
const MONEY_VAULT_COMPOSITION_PATH =
  '/v1/vaults/0xb4563bcd3b7764ccbf497f515585f70b6c3ea5ae/composition';
const MONEY_VAULT_APY_HISTORY_PATH = '/v1/vaults/apy-history';
const MONEY_EARNINGS_ORIGINS = [
  'https://money.dev-api.cx.metamask.io',
  'https://money.uat-api.cx.metamask.io',
  'https://money.api.cx.metamask.io',
] as const;
const MONEY_EARNINGS_ORIGIN = MONEY_EARNINGS_ORIGINS[2];

const messengerCall = (
  Engine.controllerMessenger as unknown as { call: jest.Mock }
).call;
const pristineMessengerImplementation = messengerCall.getMockImplementation();

const moneyHistoricalVaultApyDailyPoints: VaultApyHistoryDailyPoint[] = [
  {
    boundary_at: '2026-11-17T00:00:00Z',
    status: 'available',
    apy: '0.045',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-18T00:00:00Z',
    status: 'available',
    apy: '0.046',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-19T00:00:00Z',
    status: 'available',
    apy: '0.047',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-20T00:00:00Z',
    status: 'available',
    apy: '0.048',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-21T00:00:00Z',
    status: 'available',
    apy: '0.049',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-22T00:00:00Z',
    status: 'available',
    apy: '0.050',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-23T00:00:00Z',
    status: 'available',
    apy: '0.051',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-24T00:00:00Z',
    status: 'available',
    apy: '0.052',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-25T00:00:00Z',
    status: 'available',
    apy: '0.053',
    unavailable_reason: null,
  },
  {
    boundary_at: '2026-11-26T00:00:00Z',
    status: 'available',
    apy: '0.054',
    unavailable_reason: null,
  },
];

export const moneyHistoricalVaultApysResponse: VaultApyHistoryResponse = {
  chain_id: 143,
  vaults: [
    {
      vault_key: 'standard',
      vault_address: moneyVaultCompositionResponse.vault_address,
      daily_apy: moneyHistoricalVaultApyDailyPoints,
      periods: {
        '7d': {
          status: 'available',
          start_timestamp: '2026-11-19T00:00:00Z',
          end_timestamp: '2026-11-26T00:00:00Z',
          average_apy: '0.052',
          realized_period_apy: '0.001',
          previous_start_timestamp: '2026-11-12T00:00:00Z',
          previous_end_timestamp: '2026-11-19T00:00:00Z',
          previous_average_apy: '0.05',
          absolute_change: '0.002',
          relative_change: '0.04',
          direction: 'increase',
          unavailable_reason: null,
        },
        '30d': {
          status: 'available',
          start_timestamp: '2026-10-27T00:00:00Z',
          end_timestamp: '2026-11-26T00:00:00Z',
          average_apy: '0.052',
          realized_period_apy: '0.004',
          previous_start_timestamp: '2026-09-27T00:00:00Z',
          previous_end_timestamp: '2026-10-27T00:00:00Z',
          previous_average_apy: '0.05',
          absolute_change: '0.002',
          relative_change: '0.04',
          direction: 'increase',
          unavailable_reason: null,
        },
        '90d': {
          status: 'available',
          start_timestamp: '2026-08-28T00:00:00Z',
          end_timestamp: '2026-11-26T00:00:00Z',
          average_apy: '0.051',
          realized_period_apy: '0.012',
          previous_start_timestamp: '2026-05-30T00:00:00Z',
          previous_end_timestamp: '2026-08-28T00:00:00Z',
          previous_average_apy: '0.049',
          absolute_change: '0.002',
          relative_change: '0.04',
          direction: 'increase',
          unavailable_reason: null,
        },
        '180d': {
          status: 'available',
          start_timestamp: '2026-05-30T00:00:00Z',
          end_timestamp: '2026-11-26T00:00:00Z',
          average_apy: '0.05',
          realized_period_apy: '0.024',
          previous_start_timestamp: '2026-01-01T00:00:00Z',
          previous_end_timestamp: '2026-05-30T00:00:00Z',
          previous_average_apy: '0.048',
          absolute_change: '0.002',
          relative_change: '0.04',
          direction: 'increase',
          unavailable_reason: null,
        },
      },
    },
  ],
};

type HistoricalApyVault = VaultApyHistoryResponse['vaults'][number];

export const withHistoricalApyVaultOverride = (
  response: VaultApyHistoryResponse,
  override: (vault: HistoricalApyVault) => HistoricalApyVault,
): VaultApyHistoryResponse => ({
  ...response,
  vaults: response.vaults.map(override),
});

interface SetupMoneyEarningsApiMockOptions {
  response?: InterestHistoryResponse | Record<string, unknown>;
  status?: number;
  onRequest?: (url: string) => void;
}

interface SetupMoneyAllocationApiMockOptions {
  compositionResponse?:
    | VaultCompositionResponse
    | Record<string, unknown>
    | null;
  historicalApyResponse?: VaultApyHistoryResponse | Record<string, unknown>;
  status?: number;
  compositionStatus?: number;
  historicalApyStatus?: number;
  onHistoricalApyRequest?: (url: string) => void;
}

/** Routes interest-history messenger calls to the component-view HTTP stub. */
const setupMoneyEarningsMessengerMock = (): void => {
  messengerCall.mockImplementation(
    async (action: string, ...args: unknown[]) => {
      if (action !== 'MoneyAccountApiDataService:fetchInterestHistory') {
        return (
          pristineMessengerImplementation?.(action, ...args) ??
          Promise.resolve(undefined)
        );
      }

      const [address, options] = args as [
        string | undefined,
        { chainId?: number } | undefined,
      ];
      if (!address || options?.chainId === undefined) {
        throw new Error(
          'MoneyAccountApiDataService:fetchInterestHistory mock requires an address and chain ID',
        );
      }
      const url = `${MONEY_EARNINGS_ORIGIN}${MONEY_EARNINGS_PATH.replace(
        '0x1234567890abcdef1234567890abcdef12345678',
        address.toLowerCase(),
      )}?chain_id=${options.chainId}`;
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(
          `Money Account API interest history request failed with status '${response.status}'`,
        );
      }

      return await response.json();
    },
  );
};

export const setupMoneyEarningsApiMock = ({
  response = moneyHistoricalEarningsResponse,
  status = 200,
  onRequest,
}: SetupMoneyEarningsApiMockOptions = {}): void => {
  setupMoneyEarningsMessengerMock();
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    stubFetchPath(origin, MONEY_EARNINGS_PATH, response, status, {
      method: 'GET',
      onRequest: ({ url }) => onRequest?.(url),
    });
  });
};

export const clearMoneyEarningsApiMocks = (): void => {
  if (pristineMessengerImplementation) {
    messengerCall.mockImplementation(pristineMessengerImplementation);
  } else {
    messengerCall.mockReset();
  }
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    restoreFetchPath(origin, MONEY_EARNINGS_PATH, { method: 'GET' });
  });
};

export const setupMoneyAllocationApiMock = ({
  compositionResponse = moneyVaultCompositionResponse,
  historicalApyResponse = moneyHistoricalVaultApysResponse,
  status = 200,
  compositionStatus = status,
  historicalApyStatus = status,
  onHistoricalApyRequest,
}: SetupMoneyAllocationApiMockOptions = {}): void => {
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    stubFetchPath(
      origin,
      MONEY_VAULT_COMPOSITION_PATH,
      compositionResponse,
      compositionStatus,
      { method: 'GET' },
    );
  });
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    stubFetchPath(
      origin,
      MONEY_VAULT_APY_HISTORY_PATH,
      historicalApyResponse,
      historicalApyStatus,
      {
        method: 'GET',
        onRequest: ({ url }) => onHistoricalApyRequest?.(url),
      },
    );
  });
};

export const clearMoneyAllocationApiMocks = (): void => {
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    restoreFetchPath(origin, MONEY_VAULT_COMPOSITION_PATH, { method: 'GET' });
  });
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    restoreFetchPath(origin, MONEY_VAULT_APY_HISTORY_PATH, { method: 'GET' });
  });
};
