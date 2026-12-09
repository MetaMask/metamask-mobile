import { renderHook } from '@testing-library/react-native';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import ReactQueryService from '../../../../core/ReactQueryService';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectMoneyAccountDisplayAddress } from '../../../../selectors/moneyAccountLifecycleController';
import { useSelector } from 'react-redux';
import {
  MONEY_BALANCE_POLL_INTERVAL_MS,
  MONEY_VAULT_POLL_INTERVAL_MS,
} from '../constants/polling';
import {
  MoneyAccountApiDataServiceQueryKeys,
  MoneyAccountBalanceServiceQueryKeys,
} from '../queryKeys';
import { useRefreshMoneyOnTabReturn } from './useRefreshMoneyOnTabReturn';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../core/ReactQueryService', () => ({
  __esModule: true,
  default: { queryClient: undefined },
}));

const BALANCE_KEY = [
  MoneyAccountBalanceServiceQueryKeys.FETCH_BALANCE_WITH_FALLBACK,
  '0xDisplay',
];
const POSITIONS_KEY = [
  MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
  '0xprimary',
];
const VAULTS_KEY = [MoneyAccountApiDataServiceQueryKeys.FETCH_VAULTS];

let client: QueryClient;
let subscriptions: (() => void)[];

function observeQuery(
  queryKey: string[],
  age: number,
  enabled = true,
): jest.Mock<Promise<string>, []> {
  const queryFn = jest.fn(async () => 'updated');
  client.setQueryData(queryKey, 'cached', { updatedAt: Date.now() - age });
  const observer = new QueryObserver(client, {
    queryKey,
    queryFn,
    enabled,
    refetchOnMount: false,
  });
  subscriptions.push(observer.subscribe(() => undefined));
  return queryFn;
}

beforeEach(() => {
  jest.mocked(Date.now).mockReturnValue(1_000_000);
  client = new QueryClient();
  ReactQueryService.queryClient = client;
  subscriptions = [];
  jest.mocked(useSelector).mockImplementation((selector) => {
    if (selector === selectMoneyAccountDisplayAddress) {
      return '0xDisplay';
    }
    if (selector === selectPrimaryMoneyAccount) {
      return { address: '0xPrimary' };
    }
    return undefined;
  });
});

afterEach(() => {
  jest.mocked(Date.now).mockReturnValue(123);
  subscriptions.forEach((unsubscribe) => unsubscribe());
  client.clear();
});

it('keeps cached data and revalidates only overdue active Money queries on tab return', () => {
  const balance = observeQuery(BALANCE_KEY, MONEY_BALANCE_POLL_INTERVAL_MS);
  const vaults = observeQuery(VAULTS_KEY, MONEY_VAULT_POLL_INTERVAL_MS);
  const recentPositions = observeQuery(POSITIONS_KEY, 0);
  const otherAccount = observeQuery([BALANCE_KEY[0], '0xOther'], 600_000);
  const unrelated = observeQuery(['anotherService:fetch'], 600_000);
  const disabled = observeQuery([...BALANCE_KEY, 'disabled'], 600_000, false);
  const { rerender } = renderHook(
    ({ selected }) => useRefreshMoneyOnTabReturn(selected, true),
    { initialProps: { selected: true } },
  );
  expect(balance).not.toHaveBeenCalled();

  rerender({ selected: false });
  expect(balance).not.toHaveBeenCalled();
  rerender({ selected: true });
  rerender({ selected: true });

  expect(client.getQueryData(VAULTS_KEY)).toBe('cached');
  expect(balance).toHaveBeenCalledTimes(1);
  expect(vaults).toHaveBeenCalledTimes(1);
  expect(recentPositions).not.toHaveBeenCalled();
  expect(otherAccount).not.toHaveBeenCalled();
  expect(unrelated).not.toHaveBeenCalled();
  expect(disabled).not.toHaveBeenCalled();
});

it('does not revalidate when a sheet closes without a tab switch', () => {
  const vaults = observeQuery(VAULTS_KEY, MONEY_VAULT_POLL_INTERVAL_MS);
  const { rerender } = renderHook(
    ({ focused }) => useRefreshMoneyOnTabReturn(true, focused),
    { initialProps: { focused: true } },
  );

  rerender({ focused: false });
  rerender({ focused: true });

  expect(vaults).not.toHaveBeenCalled();
});

it('waits for focus after selection and honors the screen position cadence', () => {
  const positions = observeQuery(POSITIONS_KEY, 60_000);
  const { rerender } = renderHook(
    ({ selected, focused }) =>
      useRefreshMoneyOnTabReturn(selected, focused, 60_000),
    { initialProps: { selected: false, focused: false } },
  );

  rerender({ selected: true, focused: false });
  expect(positions).not.toHaveBeenCalled();
  rerender({ selected: true, focused: true });

  expect(positions).toHaveBeenCalledTimes(1);
});

it('leaves an explicitly paused positions query alone', () => {
  const positions = observeQuery(POSITIONS_KEY, MONEY_VAULT_POLL_INTERVAL_MS);
  const { rerender } = renderHook(
    ({ selected }) => useRefreshMoneyOnTabReturn(selected, true, false),
    { initialProps: { selected: false } },
  );

  rerender({ selected: true });

  expect(positions).not.toHaveBeenCalled();
});
