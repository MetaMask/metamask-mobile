import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { CancelledError, useQuery } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import { getSocialScope, resetSocialSession } from '../session/lifecycle';
import { useSocialReady, useSocialScope } from '../session/hooks';
import { openPositionForAssetOptions, positionByIdOptions } from './positions';
import { createPosition, jsonResponse } from '../testUtils';

describe('Social position reads through Mobile React Query', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const position = createPosition();
  const { positionId } = position;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness('active-viewer');
  });

  afterEach(() => harness.destroy());

  it('cancels passive position and PnL reads before bearer lookup without a ready viewer', async () => {
    const { queryClient, auth, fetchMock } = harness;
    resetSocialSession();
    const asset = {
      walletAddress: `0x${'ab'.repeat(20)}`,
      assetId: 'eip155:1/slip44:60',
    };

    const reads = await Promise.allSettled([
      queryClient.query(positionByIdOptions(positionId)),
      queryClient.query(openPositionForAssetOptions(asset)),
    ]);

    for (const read of reads) {
      expect(read).toEqual({
        status: 'rejected',
        reason: expect.objectContaining({
          kind: 'cancellation',
          dispatched: false,
        }),
      });
    }
    expect(auth.getBearerToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shares concurrent Messenger reads without creating an unobserved UI entry', async () => {
    const { messenger, fetchMock, queryClient } = harness;
    const scope = getSocialScope();
    fetchMock.mockResolvedValueOnce(jsonResponse(position));

    const results = await Promise.all([
      messenger.call('SocialDataService:fetchPositionById', scope, {
        positionId,
      }),
      messenger.call('SocialDataService:fetchPositionById', scope, {
        positionId,
      }),
    ]);

    expect(results).toEqual([position, position]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      queryClient.getQueryData(positionByIdOptions(positionId).queryKey),
    ).toBeUndefined();
  });

  it('shares an in-flight read across a hook projection and an imperative lookup', async () => {
    const { fetchMock, queryClient, wrapper } = harness;
    const response = createDeferredPromise<Response>();
    fetchMock.mockReturnValue(response.promise);
    const { result, unmount } = renderHook(
      () =>
        useQuery({
          ...positionByIdOptions(positionId, useSocialScope()),
          enabled: useSocialReady(),
          select: (row) => row?.pnlValueUsd,
        }),
      { wrapper },
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const options = positionByIdOptions(positionId);
    // Exercise callers still using fetchQuery alongside the hook.
    const lookup = queryClient.fetchQuery(options);
    response.resolve(jsonResponse(position));

    await expect(lookup).resolves.toEqual(position);
    await waitFor(() => expect(result.current.data).toBe(position.pnlValueUsd));
    expect(getSocialScope().profileId).toBe('active-viewer');
    expect(queryClient.getQueryData(options.queryKey)).toEqual(position);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('discards a late result when the viewer retires during a read', async () => {
    const { fetchMock, queryClient } = harness;
    const response = createDeferredPromise<Response>();
    fetchMock.mockReturnValue(response.promise);
    const options = positionByIdOptions(positionId);
    const lookup = queryClient.query(options);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    resetSocialSession();
    response.resolve(jsonResponse(position));

    await expect(lookup).rejects.toBeInstanceOf(CancelledError);
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(queryClient.getQueryState(options.queryKey)).toBeUndefined();
  });
});
