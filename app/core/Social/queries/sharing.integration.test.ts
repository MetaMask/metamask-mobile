import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { onlineManager } from '@tanstack/react-query';
import { createDeferredPromise } from '@metamask/utils';
import { waitFor } from '@testing-library/react-native';
import { resetSocialSession } from '../session/lifecycle';
import { createCopyTradeIntentResponse, jsonResponse } from '../testUtils';
import { createCopyTradeIntent } from './copyTradeIntent';
import { createSocialOgImage } from './sharing';

describe('Social sharing', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const copyResponse = createCopyTradeIntentResponse();
  const copyIntent = {
    origin: { commentId: copyResponse.origin.id },
    caip10: copyResponse.copierAccount.caip10,
    execution: copyResponse.execution,
  };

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

  it('skips a superseded card before dispatch', async () => {
    const controller = new AbortController();
    controller.abort();

    const pending = createSocialOgImage({ kind: 'generic' }, controller.signal);

    await expect(pending).rejects.toMatchObject({
      kind: 'cancellation',
      dispatched: false,
    });
    expect(harness.auth.getBearerToken).not.toHaveBeenCalled();
  });

  it('ignores a card superseded while rendering', async () => {
    const controller = new AbortController();
    const response = createDeferredPromise<Response>();
    harness.fetchMock.mockReturnValueOnce(response.promise);
    const pending = createSocialOgImage({ kind: 'generic' }, controller.signal);
    await waitFor(() => expect(harness.fetchMock).toHaveBeenCalledTimes(1));

    controller.abort();
    response.resolve(jsonResponse({ imageUrl: 'https://social.test/old.png' }));

    await expect(pending).rejects.toMatchObject({
      kind: 'cancellation',
      dispatched: true,
    });
  });

  it('aborts an image request if the viewer retires during authentication', async () => {
    const token = createDeferredPromise<string>();
    harness.auth.getBearerToken.mockReturnValueOnce(token.promise);
    const pending = createSocialOgImage({ kind: 'generic' });
    await waitFor(() => expect(harness.auth.getBearerToken).toHaveBeenCalled());

    resetSocialSession();
    token.resolve('test-bearer');

    await expect(pending).rejects.toMatchObject({ kind: 'cancellation' });
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });

  it.each([200, 201])(
    'accepts a copy intent response with status %i',
    async (status) => {
      harness.fetchMock.mockResolvedValueOnce(
        jsonResponse(copyResponse, status),
      );

      const result = await createCopyTradeIntent(copyIntent);

      expect(result).toEqual(copyResponse);
      expect(harness.fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/copy-trade-intents$/u),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            origin: copyResponse.origin,
            copierAccount: { caip10: copyIntent.caip10 },
            execution: copyIntent.execution,
          }),
        }),
      );
    },
  );

  it.each(['image', 'copy intent'])(
    'never queues or replays a rejected %s write on reconnect',
    async (kind) => {
      onlineManager.setOnline(false);
      harness.fetchMock.mockResolvedValueOnce(jsonResponse({}, 503));

      const pending =
        kind === 'image'
          ? createSocialOgImage({ kind: 'generic' })
          : createCopyTradeIntent(copyIntent);
      await expect(pending).rejects.toMatchObject({ httpStatus: 503 });
      onlineManager.setOnline(true);

      expect(harness.fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('cancels a pending write on viewer retirement and refuses new writes', async () => {
    const response = createDeferredPromise<Response>();
    harness.fetchMock.mockReturnValueOnce(response.promise);
    const pending = createCopyTradeIntent(copyIntent);
    await waitFor(() => expect(harness.fetchMock).toHaveBeenCalledTimes(1));

    resetSocialSession();
    response.resolve(jsonResponse(copyResponse));

    await expect(pending).rejects.toMatchObject({ kind: 'cancellation' });
    await expect(
      createSocialOgImage({ kind: 'generic' }),
    ).rejects.toMatchObject({
      kind: 'cancellation',
      dispatched: false,
    });
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
  });
});
