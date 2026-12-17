import { buildSocialIntegrationHarness } from '../../../../../tests/integration/harnesses/social';
import { cleanup, renderHook, waitFor } from '@testing-library/react-native';
import {
  __resetMockNetInfo,
  __setMockNetInfo,
} from '#app/__mocks__/@react-native-community/netinfo';
import { FEED_CAIP2_CHAINS, supportedNetworksOptions } from '#app/core/Social';
import {
  createSupportedNetworksResponse,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { useFeedChains } from './supportedNetworks';

describe('supported networks through Mobile React Query', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
    __setMockNetInfo({ type: 'wifi', isInternetReachable: true });
  });
  afterEach(() => {
    cleanup();
    __resetMockNetInfo();
    harness.destroy();
  });

  it('uses the fallback until full support loads and shares one request across observers', async () => {
    const { wrapper, fetchMock, queryClient } = harness;
    const networks = createSupportedNetworksResponse({
      fullSupport: ['eip155:1', 'eip155:999'],
      partialSupport: ['eip155:137'],
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(networks));

    const { result } = renderHook(() => useFeedChains(), { wrapper });
    expect(result.current).toBe(FEED_CAIP2_CHAINS);
    await queryClient.fetchQuery(supportedNetworksOptions());

    await waitFor(() => expect(result.current).toEqual(networks.fullSupport));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/api/v1/supportedNetworks');
  });

  it('keeps the fallback after a failed request', async () => {
    const { wrapper, fetchMock, queryClient } = harness;
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 401));

    const { result } = renderHook(() => useFeedChains(), { wrapper });

    await waitFor(() =>
      expect(
        queryClient.getQueryState(supportedNetworksOptions().queryKey)?.status,
      ).toBe('error'),
    );
    expect(result.current).toBe(FEED_CAIP2_CHAINS);
  });

  it('does not fetch while disabled', () => {
    const { wrapper, fetchMock, auth } = harness;

    const { result } = renderHook(() => useFeedChains(false), { wrapper });

    expect(result.current).toBe(FEED_CAIP2_CHAINS);
    expect(auth.getBearerToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
