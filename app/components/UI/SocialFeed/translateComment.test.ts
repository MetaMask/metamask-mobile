import {
  clearSocialTestSession,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { translateComment } from './translateComment';

describe('translateComment', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  beforeEach(async () => {
    await setupSocialTestSession();
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('offline'));
  });

  afterEach(() => {
    fetchMock.mockRestore();
    clearSocialTestSession();
  });

  it('maps the translation payload to the translated state', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        uid: 'comment-1',
        sourceLanguage: 'fr',
        translations: { en: 'Hello world' },
        text: 'Hello world',
      }),
    );

    const result = await translateComment({
      commentId: 'comment-1',
      targetLanguage: 'en',
    });

    expect(result).toStrictEqual({
      state: 'translated',
      sourceLanguage: 'fr',
      translations: { en: 'Hello world' },
    });
  });

  it('uses the requested language text when translations omit that key', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        sourceLanguage: 'ko',
        translations: {},
        text: 'Hello',
      }),
    );

    const result = await translateComment({
      commentId: 'comment-1',
      targetLanguage: 'en',
    });

    expect(result).toStrictEqual({
      state: 'translated',
      sourceLanguage: 'ko',
      translations: { en: 'Hello' },
    });
  });

  it('returns the translated state when the comment is already in the target language', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        uid: 'comment-1',
        sourceLanguage: 'en',
        translations: { en: 'Obsolete' },
        text: null,
      }),
    );

    const result = await translateComment({
      commentId: 'comment-1',
      targetLanguage: 'en',
    });

    expect(result).toStrictEqual({
      state: 'translated',
      sourceLanguage: 'en',
      translations: {},
    });
  });

  it('handles text: null even when sourceLanguage is null', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        uid: 'comment-1',
        sourceLanguage: null,
        translations: { fr: 'Bonjour' },
        text: null,
      }),
    );

    const result = await translateComment({
      commentId: 'comment-1',
      targetLanguage: 'en',
    });

    expect(result).toStrictEqual({
      state: 'translated',
      sourceLanguage: null,
      translations: { fr: 'Bonjour' },
    });
  });

  it('normalizes targetLanguage to ISO 639-1 and sends only commentId and targetLanguage', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        uid: 'comment-1',
        sourceLanguage: 'ko',
        translations: { pt: 'Olá' },
        text: 'Olá',
      }),
    );

    const result = await translateComment({
      commentId: 'comment-1',
      targetLanguage: 'pt-BR',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/swap-comment/comment-1/translate'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ targetLanguage: 'pt' }),
      }),
    );
    expect(result).toStrictEqual({
      state: 'translated',
      sourceLanguage: 'ko',
      translations: { pt: 'Olá' },
    });
  });

  it('rejects a malformed locale before sending a request', async () => {
    await expect(
      translateComment({ commentId: 'comment-1', targetLanguage: 'invalid' }),
    ).resolves.toStrictEqual({ state: 'translationFailed' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns the failed state when the response lacks usable text', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ translations: {}, text: '' }),
    );

    await expect(
      translateComment({ commentId: 'comment-1', targetLanguage: 'en' }),
    ).resolves.toStrictEqual({ state: 'translationFailed' });
  });

  it('returns the failed state without retrying a rate-limited translation', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 429));

    const result = await translateComment({
      commentId: 'comment-1',
      targetLanguage: 'en',
    });

    expect(result).toStrictEqual({ state: 'translationFailed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
