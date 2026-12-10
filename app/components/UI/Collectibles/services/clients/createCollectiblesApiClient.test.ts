import { createCollectiblesApiClient } from './createCollectiblesApiClient';
import { MockCollectiblesApiClient } from './MockCollectiblesApiClient';

describe('createCollectiblesApiClient', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([undefined, '', ' \t '])(
    'selects unsigned fixtures for an absent URL %j',
    (baseUrl) => {
      const getAccessToken = jest.fn();

      const client = createCollectiblesApiClient(baseUrl, getAccessToken);

      expect(client).toBeInstanceOf(MockCollectiblesApiClient);
      expect(client.signingEnabled).toBe(false);
      expect(getAccessToken).not.toHaveBeenCalled();
    },
  );

  it('selects authenticated HTTP for a configured URL', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"items":[]}'));
    const getAccessToken = jest.fn().mockResolvedValue('token');

    const client = createCollectiblesApiClient(
      '  https://collectibles.test/  ',
      getAccessToken,
    );
    const result = await client.getPackCategories();

    expect(client.signingEnabled).toBe(true);
    expect(result).toEqual({ items: [] });
    expect(fetcher).toHaveBeenCalledWith(
      'https://collectibles.test/v1/pack-categories',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer token' }),
      }),
    );
    expect(getAccessToken).toHaveBeenCalledTimes(1);
  });

  it('does not fall back to fixtures when the configured API fails', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('', { status: 503 }));
    const client = createCollectiblesApiClient(
      'https://collectibles.test',
      async () => 'token',
    );

    const result = client.getPackCategories();

    await expect(result).rejects.toThrow('Collectibles API returned HTTP 503');
  });
});
