import { createEndpoints, type SocialOgImageRequest } from './index';

const options = {
  signal: new AbortController().signal,
  deadline: 1700000015000,
};

describe('appeals', () => {
  const appeal = {
    email: 'trader@example.invalid',
    description: 'Please review.',
  };

  it('submits the appeal and returns the confirmed support ticket', async () => {
    const request = jest.fn().mockResolvedValue({ ticketId: '42' });

    const result = await createEndpoints(request).submitSocialAppeal(
      appeal,
      options,
    );

    expect(request).toHaveBeenCalledWith(
      'submitSocialAppeal',
      '/api/v1/appeal',
      {
        ...options,
        method: 'POST',
        body: appeal,
      },
    );
    expect(result).toEqual({ ticketId: '42' });
  });

  it.each([null, { ticketId: 42 }, { ticketId: '' }])(
    'rejects a missing ticket ID (case %#)',
    async (body) => {
      const api = createEndpoints(jest.fn().mockResolvedValue(body));

      const result = api.submitSocialAppeal(appeal);

      await expect(result).rejects.toThrow('Missing Social appeal ticket ID');
    },
  );
});

describe('Open Graph image creation', () => {
  const card: SocialOgImageRequest = { kind: 'generic', colorVariant: 2 };

  it('returns the HTTPS URL exactly as published by the server', async () => {
    const imageUrl = 'https://images.example.invalid/share.png?v=2';
    const request = jest.fn().mockResolvedValue({ imageUrl });

    const result = await createEndpoints(request).createSocialOgImage(
      card,
      options,
    );

    expect(request).toHaveBeenCalledWith(
      'createSocialOgImage',
      '/api/v1/og-images',
      {
        ...options,
        method: 'POST',
        body: card,
      },
    );
    expect(result).toBe(imageUrl);
  });

  it.each([
    null,
    { imageUrl: 'not a URL' },
    { imageUrl: 'http://example.invalid' },
  ])(
    'rejects a missing or non-HTTPS URL without exposing the input (case %#)',
    async (body) => {
      const api = createEndpoints(jest.fn().mockResolvedValue(body));

      const result = api.createSocialOgImage(card);

      await expect(result).rejects.toThrow(
        'Expected an HTTPS Social share image URL',
      );
    },
  );
});
