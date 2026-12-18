import { jsonResponse } from '../../testUtils';
import { buildTestService, viewer } from '../../testUtils/dataService';
import type { SocialOgImageRequest } from './index';

let harness: ReturnType<typeof buildTestService>;
beforeEach(() => {
  harness = buildTestService();
});
afterEach(() => harness.service.destroy());

describe('appeals', () => {
  const appeal = {
    email: 'trader@example.invalid',
    description: 'Please review.',
  };

  it('submits the appeal and returns the confirmed support ticket', async () => {
    harness.request.mockResolvedValueOnce(jsonResponse({ ticketId: '42' }));

    const result = await harness.service.submitSocialAppeal(viewer, appeal);

    expect(harness.request).toHaveBeenCalledWith(
      'https://social.example.invalid/api/v1/appeal',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(appeal) }),
    );
    expect(result).toEqual({ ticketId: '42' });
  });

  it.each([null, { ticketId: 42 }, { ticketId: '' }])(
    'rejects a missing ticket ID (case %#)',
    async (body) => {
      harness.request.mockResolvedValueOnce(jsonResponse(body));

      const result = harness.service.submitSocialAppeal(viewer, appeal);

      await expect(result).rejects.toThrow('Missing Social appeal ticket ID');
    },
  );
});

describe('Open Graph image creation', () => {
  const card: SocialOgImageRequest = { kind: 'generic', colorVariant: 2 };

  it('returns the HTTPS URL exactly as published by the server', async () => {
    const imageUrl = 'https://images.example.invalid/share.png?v=2';
    harness.request.mockResolvedValueOnce(jsonResponse({ imageUrl }));

    const result = await harness.service.createSocialOgImage(viewer, card);

    expect(harness.request).toHaveBeenCalledWith(
      'https://social.example.invalid/api/v1/og-images',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(card) }),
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
      harness.request.mockResolvedValueOnce(jsonResponse(body));

      const result = harness.service.createSocialOgImage(viewer, card);

      await expect(result).rejects.toThrow(
        'Expected an HTTPS Social share image URL',
      );
    },
  );
});
