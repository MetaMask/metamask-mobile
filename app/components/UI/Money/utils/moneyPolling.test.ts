import { environmentManager } from '@tanstack/query-core';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { MONEY_VAULT_POLL_INTERVAL_MS } from '../constants/polling';
import {
  MONEY_VAULT_POLL_DEADLINE,
  moneyPollingDeadline,
} from './moneyPolling';

const VAULT_KEY = ['vaults'];
const HIDDEN_BALANCE_KEY = ['hidden-balance'];
const NOW = 1_000_000;

let client: QueryClient;
let subscriptions: (() => void)[];
let wasServer: boolean;

beforeEach(() => {
  wasServer = environmentManager.isServer();
  environmentManager.setIsServer(() => false);
  jest.useFakeTimers({ now: NOW });
  client = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false, retry: false } },
  });
  subscriptions = [];
});

afterEach(() => {
  subscriptions.forEach((unsubscribe) => unsubscribe());
  client.clear();
  jest.useRealTimers();
  environmentManager.setIsServer(() => wasServer);
});

function observePausedQuery(queryKey: string[], age: number) {
  const queryFn = jest.fn(async () => 'updated');
  const options = { queryKey, queryFn, refetchInterval: false as const };
  client.setQueryData(queryKey, 'cached', { updatedAt: Date.now() - age });
  const observer = new QueryObserver(client, options);
  subscriptions.push(observer.subscribe(() => undefined));
  return { observer, options, queryFn };
}

it('keeps cached APY and fetches on the next tick after returning overdue', async () => {
  const vault = observePausedQuery(VAULT_KEY, MONEY_VAULT_POLL_INTERVAL_MS);
  const hiddenBalance = observePausedQuery(HIDDEN_BALANCE_KEY, 600_000);

  vault.observer.setOptions({
    ...vault.options,
    refetchInterval: MONEY_VAULT_POLL_DEADLINE,
  });
  expect(vault.observer.getCurrentResult().data).toBe('cached');
  await jest.advanceTimersByTimeAsync(1);

  expect(vault.queryFn).toHaveBeenCalledTimes(1);
  expect(vault.observer.getCurrentResult().data).toBe('updated');
  expect(hiddenBalance.queryFn).not.toHaveBeenCalled();
});

it('resumes with one second left rather than restarting a five-minute timer', async () => {
  const { observer, options, queryFn } = observePausedQuery(
    VAULT_KEY,
    MONEY_VAULT_POLL_INTERVAL_MS - 1000,
  );

  observer.setOptions({
    ...options,
    refetchInterval: MONEY_VAULT_POLL_DEADLINE,
  });
  await jest.advanceTimersByTimeAsync(999);
  expect(queryFn).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  expect(queryFn).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(MONEY_VAULT_POLL_INTERVAL_MS - 1);

  expect(queryFn).toHaveBeenCalledTimes(1);
});

it('cancels a pending poll when the tab leaves before the deadline', async () => {
  const vault = observePausedQuery(
    VAULT_KEY,
    MONEY_VAULT_POLL_INTERVAL_MS - 1000,
  );

  vault.observer.setOptions({
    ...vault.options,
    refetchInterval: MONEY_VAULT_POLL_DEADLINE,
  });
  await jest.advanceTimersByTimeAsync(500);
  vault.observer.setOptions(vault.options);
  await jest.advanceTimersByTimeAsync(MONEY_VAULT_POLL_INTERVAL_MS);

  expect(vault.queryFn).not.toHaveBeenCalled();
});

it('waits a full cadence after an error instead of polling on every tick', async () => {
  const { observer, options, queryFn } = observePausedQuery(VAULT_KEY, 1000);
  queryFn.mockRejectedValueOnce(new Error('unavailable'));

  observer.setOptions({
    ...options,
    refetchInterval: moneyPollingDeadline(1000),
  });
  await jest.advanceTimersByTimeAsync(1);
  await jest.advanceTimersByTimeAsync(999);

  expect(queryFn).toHaveBeenCalledTimes(1);
});
