import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { onlineManager } from '@tanstack/react-query';
import { createDeferredPromise } from '@metamask/utils';
import { waitFor } from '@testing-library/react-native';
import { resetSocialSession } from '../session';
import { createCopyTradeIntentResponse, jsonResponse } from '../testUtils';
import { createCopyTradeIntent, createSocialOgImage } from './sharing';

describe('Social sharing', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    harness.destroy();
  });

  it('posts a card once with a bearer and returns its HTTPS image unchanged', async () => {
    const imageUrl = 'https://social.test/card.png?v=1';
    const body = { kind: 'generic' } as const;
    harness.fetchMock.mockResolvedValue(
      jsonResponse({ id: 'card', imageUrl, width: 1200, height: 630 }, 201),
    );

    const result = await createSocialOgImage(body);

    expect(result).toBe(imageUrl);
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
    expect(harness.fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/og-images$/u),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-bearer',
        }),
        body: JSON.stringify(body),
      }),
    );
    expect(JSON.stringify(harness.breadcrumb.mock.calls)).not.toContain(
      imageUrl,
    );
  });

  it('aborts an image request while waiting for authentication', async () => {
    const token = createDeferredPromise<string>();
    harness.auth.getBearerToken.mockReturnValueOnce(token.promise);
    const controller = new AbortController();
    const pending = createSocialOgImage({ kind: 'generic' }, controller.signal);
    await waitFor(() => expect(harness.auth.getBearerToken).toHaveBeenCalled());

    controller.abort();
    token.resolve('test-bearer');

    await expect(pending).rejects.toMatchObject({ kind: 'cancellation' });
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });

  it.each([200, 201])(
    'accepts a copy intent response with status %i',
    async (status) => {
      const response = createCopyTradeIntentResponse();
      const {
        origin,
        execution,
        copierAccount: { caip10 },
      } = response;
      const request = { origin, execution, copierAccount: { caip10 } };
      harness.fetchMock.mockResolvedValue(jsonResponse(response, status));

      const result = await createCopyTradeIntent(request);

      expect(result).toEqual(response);
      expect(harness.fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/copy-trade-intents$/u),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify(request),
        }),
      );
    },
  );

  it('never queues or replays a rejected write on reconnect', async () => {
    onlineManager.setOnline(false);
    harness.fetchMock.mockResolvedValue(jsonResponse({}, 503));

    await expect(
      createSocialOgImage({ kind: 'generic' }),
    ).rejects.toMatchObject({ httpStatus: 503 });
    onlineManager.setOnline(true);

    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending write on viewer retirement and refuses new writes', async () => {
    const { origin, execution, copierAccount } =
      createCopyTradeIntentResponse();
    const response = createDeferredPromise<Response>();
    harness.fetchMock.mockReturnValue(response.promise);
    const pending = createCopyTradeIntent({ origin, execution, copierAccount });
    await waitFor(() => expect(harness.fetchMock).toHaveBeenCalledTimes(1));

    resetSocialSession();
    response.resolve(jsonResponse(createCopyTradeIntentResponse()));

    await expect(pending).rejects.toMatchObject({ kind: 'cancellation' });
    await expect(createSocialOgImage({ kind: 'generic' })).rejects.toThrow(
      'Social session unavailable',
    );
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
  });
});
