import { renderHook } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import type { CaipAccountId, CaipChainId } from '@metamask/utils';
import { mapPerpsTransaction } from '#app/util/activity-adapters';
import { selectSelectedAccountCaipId } from '../../../../../selectors/activity';
import { selectPerpsEnabledFlag } from '../../../../UI/Perps/selectors/featureFlags';
import { selectPerpsNetwork } from '../../../../UI/Perps/selectors/perpsController';
import { usePerpsActivityQuery } from './usePerpsActivityQuery';
import { usePerpsDetailsItem } from './usePerpsDetailsItem';
import type { PerpsTransaction } from './ActivityDetailsPerps.utils';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@metamask/perps-controller', () => ({
  ARBITRUM_MAINNET_CAIP_CHAIN_ID: 'eip155:42161',
  ARBITRUM_TESTNET_CAIP_CHAIN_ID: 'eip155:421614',
}));

jest.mock('@metamask/perps-controller/constants/hyperLiquidConfig', () => ({
  getCaipChainId: (isTestnet: boolean) =>
    isTestnet ? 'eip155:421614' : 'eip155:42161',
  USDC_ARBITRUM_MAINNET_ADDRESS: '0xUSDC',
  USDC_ARBITRUM_TESTNET_ADDRESS: '0xUSDCT',
}));

jest.mock('../../../../../selectors/activity', () => ({
  selectSelectedAccountCaipId: jest.fn(),
}));

jest.mock('../../../../UI/Perps/selectors/perpsController', () => ({
  selectPerpsNetwork: jest.fn(),
}));

jest.mock('./usePerpsActivityQuery', () => ({
  usePerpsActivityQuery: jest.fn(),
}));

jest.mock('#app/util/activity-adapters', () => ({
  getPerpsActivityMappingIds: jest.requireActual(
    '#app/util/activity-adapters/adapters/perps/perps-transaction',
  ).getPerpsActivityMappingIds,
  isPerpsActivityKind: jest.requireActual('#app/util/activity-adapters/types')
    .isPerpsActivityKind,
  mapPerpsTransaction: jest.fn(),
}));

const useSelectorMock = jest.mocked(useSelector);
const selectSelectedAccountCaipIdMock = jest.mocked(
  selectSelectedAccountCaipId,
);
const usePerpsActivityQueryMock = jest.mocked(usePerpsActivityQuery);
const mapPerpsTransactionMock = jest.mocked(mapPerpsTransaction);

const selectedAccountId: CaipAccountId =
  'eip155:42161:0x1234567890123456789012345678901234567890';
const trade = { id: 'fill-1' } as PerpsTransaction;
const deposit = {
  id: 'wallet-1',
  depositWithdrawal: { txHash: '0xabc' },
} as PerpsTransaction;

interface MockSelectorOptions {
  accountId?: CaipAccountId | undefined;
  isPerpsEnabled?: boolean;
  perpsNetwork?: 'mainnet' | 'testnet';
}

function mockSelectors(options: MockSelectorOptions = {}) {
  const {
    accountId,
    isPerpsEnabled = true,
    perpsNetwork = 'mainnet',
  } = options;
  const selectedAccount =
    'accountId' in options ? accountId : selectedAccountId;
  selectSelectedAccountCaipIdMock.mockReturnValue(selectedAccount);
  useSelectorMock.mockImplementation((selector: unknown) => {
    if (selector === selectPerpsEnabledFlag) {
      return isPerpsEnabled;
    }
    if (selector === selectPerpsNetwork) {
      return perpsNetwork;
    }
    return (selector as (state: unknown) => unknown)({});
  });
}

describe('usePerpsDetailsItem', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectors();
    usePerpsActivityQueryMock.mockReturnValue({
      transactions: [trade, deposit],
      isFetching: false,
    } as ReturnType<typeof usePerpsActivityQuery>);
    mapPerpsTransactionMock.mockReturnValue(null);
  });

  it('returns the transaction matching the identifier', () => {
    const { result } = renderHook(() => usePerpsDetailsItem('FILL-1'));

    expect(result.current.transaction).toBe(trade);
  });

  it('matches a deposit by transaction hash', () => {
    const { result } = renderHook(() => usePerpsDetailsItem('0xABC'));

    expect(result.current.transaction).toBe(deposit);
  });

  it('resolves a row id that only exists while aggregation is turned off', () => {
    // The list can be showing individual executions when a row is tapped, and those ids do
    // not exist in the aggregated set the details screen builds by default.
    const individualFillId = 'fill-order-1-1700000000000-3000-1.5-0';
    const individualFill = { id: individualFillId } as PerpsTransaction;
    usePerpsActivityQueryMock.mockImplementation(
      (_accountId, _enabled, options) =>
        ({
          transactions:
            options?.fillDisplay === 'individual'
              ? [individualFill]
              : [trade, deposit],
          isFetching: false,
        }) as ReturnType<typeof usePerpsActivityQuery>,
    );

    const { result } = renderHook(() => usePerpsDetailsItem(individualFillId));

    expect(result.current.transaction).toBe(individualFill);
  });

  it('returns undefined when nothing matches', () => {
    const { result } = renderHook(() => usePerpsDetailsItem('missing'));

    expect(result.current.transaction).toBeUndefined();
  });

  it('enables the activity query for a supported perps transaction', () => {
    renderHook(() => usePerpsDetailsItem('fill-1'));

    expect(usePerpsActivityQueryMock).toHaveBeenCalledWith(
      selectedAccountId,
      true,
    );
  });

  it.each([
    {
      name: 'missing identifier',
      arrange: () => undefined,
      identifier: undefined,
      chainId: undefined,
    },
    {
      name: 'disabled perps',
      arrange: () => mockSelectors({ isPerpsEnabled: false }),
      identifier: 'fill-1',
      chainId: undefined,
    },
    {
      name: 'unsupported chain',
      arrange: () => undefined,
      identifier: 'fill-1',
      chainId: 'eip155:1' as CaipChainId,
    },
    {
      name: 'missing account',
      arrange: () => mockSelectors({ accountId: undefined }),
      identifier: 'fill-1',
      chainId: undefined,
    },
  ])(
    'keeps the activity query disabled for $name',
    ({ arrange, identifier, chainId }) => {
      arrange();

      renderHook(() => usePerpsDetailsItem(identifier, chainId));

      expect(usePerpsActivityQueryMock).toHaveBeenCalledWith(undefined, false);
    },
  );

  it('skips the activity query for a non-perps row on the perps chain', () => {
    // A plain Arbitrum transfer shares the perps chain but has no perps record,
    // so paging the Hyperliquid feed for it would always come back empty.
    renderHook(() => usePerpsDetailsItem('0xplain', 'eip155:42161', 'send'));

    expect(usePerpsActivityQueryMock).toHaveBeenCalledWith(undefined, false);
  });

  // Orders went through the old `isPerpsOrderKind` gate, which silently
  // rejected the rest of the perps kinds and left those rows unresolved.
  it.each([
    'marketLong',
    'limitCloseLong',
    'perpsOpenLong',
    'perpsCloseLongTakeProfit',
    'perpsPaidFundingFees',
    'perpsReceivedFundingFees',
    'perpsAddFunds',
    'perpsWithdraw',
  ] as const)('still queries for the %s row kind', (kind) => {
    renderHook(() => usePerpsDetailsItem('fill-1', 'eip155:42161', kind));

    expect(usePerpsActivityQueryMock).toHaveBeenCalledWith(
      selectedAccountId,
      true,
    );
  });

  it.each(['perpsAddFunds', 'perpsWithdraw'] as const)(
    'queries for %s on a non-Arbitrum chain such as Ethereum',
    (kind) => {
      renderHook(() => usePerpsDetailsItem('fill-1', 'eip155:1', kind));

      expect(usePerpsActivityQueryMock).toHaveBeenCalledWith(
        selectedAccountId,
        true,
      );
    },
  );

  it('keeps the activity query disabled for non-funds perps rows on non-Arbitrum chains', () => {
    renderHook(() => usePerpsDetailsItem('fill-1', 'eip155:1', 'marketLong'));

    expect(usePerpsActivityQueryMock).toHaveBeenCalledWith(undefined, false);
  });

  it('queries when the kind is unknown (deep link / notification)', () => {
    renderHook(() => usePerpsDetailsItem('fill-1', 'eip155:42161'));

    expect(usePerpsActivityQueryMock).toHaveBeenCalledWith(
      selectedAccountId,
      true,
    );
  });

  it('reports loading while fetching a transaction missing from cache', () => {
    usePerpsActivityQueryMock.mockReturnValue({
      transactions: [] as PerpsTransaction[],
      isFetching: true,
    } as ReturnType<typeof usePerpsActivityQuery>);

    const { result } = renderHook(() => usePerpsDetailsItem('fill-1'));

    expect(result.current.isLoading).toBe(true);
  });

  it('builds the account id on eip155:421614 when Perps is on testnet for a Sepolia row', () => {
    const testnetAccountId: CaipAccountId =
      'eip155:421614:0x1234567890123456789012345678901234567890';
    mockSelectors({
      accountId: testnetAccountId,
      perpsNetwork: 'testnet',
    });

    renderHook(() =>
      usePerpsDetailsItem('deposit-1', 'eip155:11155111', 'perpsAddFunds'),
    );

    expect(selectSelectedAccountCaipIdMock).toHaveBeenCalledWith(
      expect.anything(),
      'eip155:421614',
    );
    expect(usePerpsActivityQueryMock).toHaveBeenCalledWith(
      testnetAccountId,
      true,
    );
  });
});
