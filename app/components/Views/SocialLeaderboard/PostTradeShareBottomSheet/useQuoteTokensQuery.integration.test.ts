import { buildSocialIntegrationHarness } from '../../../../../tests/integration/harnesses/social';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import {
  __resetMockNetInfo,
  __setMockNetInfo,
} from '#app/__mocks__/@react-native-community/netinfo';
import { quoteTokensOptions } from '#app/core/Social';
import {
  resetSocialSession,
  createQuoteTokensResponse,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { getCachedQuoteTokens } from './quoteTokens';
import {
  usePrefetchQuoteTokens,
  useQuoteTokensQuery,
} from './useQuoteTokensQuery';

describe('post-trade quote tokens through Mobile React Query', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const empty = createQuoteTokensResponse({ natives: [], stablecoins: [] });

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
    __setMockNetInfo({ type: 'unknown' });
  });

  afterEach(() => {
    cleanup();
    __resetMockNetInfo();
    harness.destroy();
  });

  it('shares prefetch, reactive and submission reads and distinguishes an empty list from a missing one', async () => {
    const { wrapper, fetchMock, queryClient } = harness;
    fetchMock.mockResolvedValueOnce(jsonResponse(empty));
    expect(getCachedQuoteTokens()).toBeUndefined();
    renderHook(() => usePrefetchQuoteTokens(true), { wrapper });
    const { result } = renderHook(() => useQuoteTokensQuery(true), { wrapper });

    await queryClient.query(quoteTokensOptions());

    await waitFor(() => expect(result.current.data).toEqual(empty));
    expect(getCachedQuoteTokens()).toEqual(empty);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/api/v1/tokens/quote-tokens');
    act(() => resetSocialSession());
    expect(getCachedQuoteTokens()).toBeUndefined();
    expect(result.current.data).toBeUndefined();
  });

  it('skips offline work and reuses prefetch when the screen opens', async () => {
    const { wrapper, fetchMock, auth } = harness;
    const tokens = createQuoteTokensResponse();
    fetchMock.mockResolvedValueOnce(jsonResponse(tokens));
    __setMockNetInfo({ type: 'none', isInternetReachable: false });
    renderHook(() => usePrefetchQuoteTokens(true), { wrapper });
    expect(auth.getBearerToken).not.toHaveBeenCalled();

    act(() => __setMockNetInfo({ type: 'wifi', isInternetReachable: true }));
    await waitFor(() => expect(getCachedQuoteTokens()).toEqual(tokens));
    const { result } = renderHook(() => useQuoteTokensQuery(true), { wrapper });

    expect(result.current.data).toEqual(tokens);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('skips speculative work on slow cellular while allowing an eligibility read', async () => {
    const { wrapper, auth, fetchMock } = harness;
    __setMockNetInfo({
      type: 'cellular',
      details: { cellularGeneration: '3g' },
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(empty));
    renderHook(() => usePrefetchQuoteTokens(true), { wrapper });
    expect(auth.getBearerToken).not.toHaveBeenCalled();

    const { result } = renderHook(() => useQuoteTokensQuery(true), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(empty));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([401, 429])(
    'keeps submission and screen eligibility consistent after a %i refresh failure',
    async (status) => {
      const { wrapper, fetchMock, queryClient } = harness;
      const options = quoteTokensOptions();
      fetchMock
        .mockResolvedValueOnce(jsonResponse(empty))
        .mockResolvedValueOnce(jsonResponse({}, status));
      await queryClient.query(options);
      const { result } = renderHook(() => useQuoteTokensQuery(true), {
        wrapper,
      });

      await act(async () =>
        queryClient.invalidateQueries({ queryKey: options.queryKey }),
      );

      const expected = status === 401 ? undefined : empty;
      await waitFor(() => expect(result.current.data).toEqual(expected));
      expect(getCachedQuoteTokens()).toEqual(expected);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it('does not initiate a session for a passive read or prefetch', () => {
    const { wrapper, auth, fetchMock } = harness;
    resetSocialSession();

    renderHook(() => usePrefetchQuoteTokens(true), { wrapper });
    renderHook(() => useQuoteTokensQuery(true), { wrapper });

    expect(auth.getBearerToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
