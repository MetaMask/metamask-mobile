import type {
  ApyHistoryDailyApy,
  ApyHistoryResponse,
  InterestHistoryResponse,
  PositionResponse,
  VaultCompositionResponse,
} from '@metamask/money-account-api-data-service';
import Engine from '../../../app/core/Engine';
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
let earningsMessengerMockActive = false;
let allocationMessengerMockActive = false;

const STANDARD_POSITIONS_RESPONSE = {
  positions: [
    {
      vault_key: 'standard',
      current_value_usd: '100',
    },
  ],
} as PositionResponse;

let positionsResponse: PositionResponse | Promise<PositionResponse> =
  STANDARD_POSITIONS_RESPONSE;

const moneyHistoricalVaultApyDailyPoints: ApyHistoryDailyApy[] = [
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

export const moneyApyHistoryResponse: ApyHistoryResponse = {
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

type HistoricalApyVault = ApyHistoryResponse['vaults'][number];

export const withHistoricalApyVaultOverride = (
  response: ApyHistoryResponse,
  override: (vault: HistoricalApyVault) => HistoricalApyVault,
): ApyHistoryResponse => ({
  ...response,
  vaults: response.vaults.map(override),
});

interface SetupMoneyEarningsApiMockOptions {
  response?: InterestHistoryResponse | Record<string, unknown>;
  positionsResponse?: PositionResponse | Promise<PositionResponse>;
  status?: number;
  onRequest?: (url: string) => void;
}

interface SetupMoneyAllocationApiMockOptions {
  compositionResponse?:
    | VaultCompositionResponse
    | Record<string, unknown>
    | null
    | Promise<VaultCompositionResponse | Record<string, unknown> | null>;
  historicalApyResponse?:
    | ApyHistoryResponse
    | Record<string, unknown>
    | Promise<ApyHistoryResponse | Record<string, unknown>>;
  status?: number;
  compositionStatus?: number;
  historicalApyStatus?: number;
  onCompositionRequest?: (url: string) => void;
  onHistoricalApyRequest?: (url: string) => void;
}

const callPristineMessenger = async (
  action: string,
  args: unknown[],
): Promise<unknown> =>
  await (pristineMessengerImplementation?.(action, ...args) ??
    Promise.resolve(undefined));

/** Routes Money API messenger calls to component-view HTTP stubs. */
const setupMoneyApiMessengerMock = (): void => {
  messengerCall.mockImplementation(
    async (action: string, ...args: unknown[]) => {
      if (action === 'MoneyAccountApiDataService:fetchPositions') {
        return await positionsResponse;
      }

      if (action === 'MoneyAccountApiDataService:fetchVaultComposition') {
        const [address, options] = args as [
          string | undefined,
          { chainId?: number } | undefined,
        ];
        if (!address) {
          throw new Error(
            'MoneyAccountApiDataService:fetchVaultComposition mock requires a vault address',
          );
        }
        const query = new URLSearchParams();
        if (options?.chainId !== undefined) {
          query.set('chain_id', String(options.chainId));
        }
        const queryString = query.toString();
        const url = `${MONEY_EARNINGS_ORIGIN}/v1/vaults/${address.toLowerCase()}/composition${
          queryString ? `?${queryString}` : ''
        }`;
        const response = await fetch(url);

        if (!response.ok) {
          throw new Error(
            `Money Account API vault composition request failed with status '${response.status}'`,
          );
        }

        return await response.json();
      }

      if (action === 'MoneyAccountApiDataService:fetchApyHistory') {
        const [options] = args as [
          { chainId?: number; vaultAddress?: string } | undefined,
        ];
        const query = new URLSearchParams();
        if (options?.chainId !== undefined) {
          query.set('chain_id', String(options.chainId));
        }
        if (options?.vaultAddress) {
          query.set('vault_address', options.vaultAddress.toLowerCase());
        }
        const queryString = query.toString();
        const url = `${MONEY_EARNINGS_ORIGIN}${MONEY_VAULT_APY_HISTORY_PATH}${
          queryString ? `?${queryString}` : ''
        }`;
        const response = await fetch(url);

        if (!response.ok) {
          throw new Error(
            `Money Account API APY history request failed with status '${response.status}'`,
          );
        }

        return await response.json();
      }

      if (action === 'MoneyAccountApiDataService:fetchInterestHistory') {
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
      }

      return await callPristineMessenger(action, args);
    },
  );
};

const restoreMoneyApiMessengerMockIfUnused = (): void => {
  if (earningsMessengerMockActive || allocationMessengerMockActive) {
    setupMoneyApiMessengerMock();
    return;
  }

  if (pristineMessengerImplementation) {
    messengerCall.mockImplementation(pristineMessengerImplementation);
  } else {
    messengerCall.mockReset();
  }
};

export const setupMoneyEarningsApiMock = ({
  response = moneyHistoricalEarningsResponse,
  positionsResponse: nextPositionsResponse = STANDARD_POSITIONS_RESPONSE,
  status = 200,
  onRequest,
}: SetupMoneyEarningsApiMockOptions = {}): void => {
  positionsResponse = nextPositionsResponse;
  earningsMessengerMockActive = true;
  setupMoneyApiMessengerMock();
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    stubFetchPath(origin, MONEY_EARNINGS_PATH, response, status, {
      method: 'GET',
      onRequest: ({ url }) => onRequest?.(url),
    });
  });
};

export const clearMoneyEarningsApiMocks = (): void => {
  positionsResponse = STANDARD_POSITIONS_RESPONSE;
  earningsMessengerMockActive = false;
  restoreMoneyApiMessengerMockIfUnused();
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    restoreFetchPath(origin, MONEY_EARNINGS_PATH, { method: 'GET' });
  });
};

export const setupMoneyAllocationApiMock = ({
  compositionResponse = moneyVaultCompositionResponse,
  historicalApyResponse = moneyApyHistoryResponse,
  status = 200,
  compositionStatus = status,
  historicalApyStatus = status,
  onCompositionRequest,
  onHistoricalApyRequest,
}: SetupMoneyAllocationApiMockOptions = {}): void => {
  allocationMessengerMockActive = true;
  setupMoneyApiMessengerMock();
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    stubFetchPath(
      origin,
      MONEY_VAULT_COMPOSITION_PATH,
      compositionResponse,
      compositionStatus,
      {
        method: 'GET',
        onRequest: ({ url }) => onCompositionRequest?.(url),
      },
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
  allocationMessengerMockActive = false;
  restoreMoneyApiMessengerMockIfUnused();
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    restoreFetchPath(origin, MONEY_VAULT_COMPOSITION_PATH, { method: 'GET' });
  });
  MONEY_EARNINGS_ORIGINS.forEach((origin) => {
    restoreFetchPath(origin, MONEY_VAULT_APY_HISTORY_PATH, { method: 'GET' });
  });
};
