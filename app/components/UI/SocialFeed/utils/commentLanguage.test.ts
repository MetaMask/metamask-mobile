import {
  detectCommentLanguage,
  extractTranslatableText,
  hasTranslatableText,
  resolveCommentLanguage,
  shouldShowTranslateButton,
} from './commentLanguage';
import { KLIPY_STATIC_GIF_EXAMPLE } from './klipyGifComment';

describe('commentLanguage', () => {
  describe('extractTranslatableText & hasTranslatableText', () => {
    it('returns false for empty, whitespace, emoji, URL, GIF, or ticker-only comments', () => {
      expect(hasTranslatableText('')).toBe(false);
      expect(hasTranslatableText('   \n\t  ')).toBe(false);
      expect(hasTranslatableText('🚀🔥💎🙌')).toBe(false);
      expect(hasTranslatableText(KLIPY_STATIC_GIF_EXAMPLE)).toBe(false);
      expect(hasTranslatableText('https://metamask.io/news')).toBe(false);
      expect(hasTranslatableText('$BTC $ETH 100x 🚀')).toBe(false);
      expect(hasTranslatableText('@alice 0x1234567890abcdef')).toBe(false);
      expect(hasTranslatableText('12345 !!! ???')).toBe(false);
    });

    it('extracts human prose while stripping URLs, GIFs, and cashtags', () => {
      const comment = `$ETH Bonjour tout le monde 🚀 ${KLIPY_STATIC_GIF_EXAMPLE}`;
      expect(extractTranslatableText(comment)).toBe('Bonjour tout le monde 🚀');
      expect(hasTranslatableText(comment)).toBe(true);
    });
  });

  describe('detectCommentLanguage', () => {
    it.each([
      ['This is an amazing position, going long now!', 'en'],
      ['Bonjour tout le monde, très bonne position', 'fr'],
      ['Hola amigos, ¿cómo están? Muy buena entrada', 'es'],
      ['Muito bom esse trade, não acredito nisso', 'pt'],
      ['Das ist eine sehr gute Position für heute', 'de'],
      ['이 내용은 한국어입니다.', 'ko'],
      ['これは素晴らしいトレードです', 'ja'],
      ['这个代币太强了', 'zh'],
      ['Отличная сделка на сегодня', 'ru'],
      ['Giao dịch này rất tốt không thể tin được', 'vi'],
      ['Bu çok güzel bir işlem teşekkürler', 'tr'],
    ])('detects %p as %s', (text, expected) => {
      expect(detectCommentLanguage(text)).toBe(expected);
    });

    it('returns null for non-translatable text', () => {
      expect(detectCommentLanguage('🚀🔥')).toBeNull();
      expect(detectCommentLanguage(KLIPY_STATIC_GIF_EXAMPLE)).toBeNull();
      expect(detectCommentLanguage('')).toBeNull();
    });
  });

  describe('resolveCommentLanguage', () => {
    it('prefers normalized sourceLanguage when provided', () => {
      expect(resolveCommentLanguage('Hello world', 'FR-ca')).toBe('fr');
      expect(resolveCommentLanguage('Bonjour', 'en_US')).toBe('en');
    });

    it('falls back to client-side detection when sourceLanguage is null', () => {
      expect(
        resolveCommentLanguage('Bonjour tout le monde, merci beaucoup', null),
      ).toBe('fr');
      expect(resolveCommentLanguage('이 내용은 한국어입니다.', null)).toBe(
        'ko',
      );
    });

    it('returns null when comment has no translatable text even if sourceLanguage is set', () => {
      expect(resolveCommentLanguage('🚀🔥', 'ko')).toBeNull();
    });
  });

  describe('shouldShowTranslateButton', () => {
    it('returns true when sourceLanguage differs from userLanguage', () => {
      expect(
        shouldShowTranslateButton({
          commentText: '이 내용은 한국어입니다.',
          sourceLanguage: 'ko',
          userLanguage: 'en',
        }),
      ).toBe(true);
    });

    it('returns false when sourceLanguage matches userLanguage (case/region insensitive)', () => {
      expect(
        shouldShowTranslateButton({
          commentText: 'Amazing position',
          sourceLanguage: 'en-US',
          userLanguage: 'en_GB',
        }),
      ).toBe(false);
    });

    it('uses client-side detection when sourceLanguage is null', () => {
      expect(
        shouldShowTranslateButton({
          commentText: 'Bonjour tout le monde, très bien!',
          sourceLanguage: null,
          userLanguage: 'en',
        }),
      ).toBe(true);

      expect(
        shouldShowTranslateButton({
          commentText: 'This is already in English',
          sourceLanguage: null,
          userLanguage: 'en',
        }),
      ).toBe(false);

      expect(
        shouldShowTranslateButton({
          commentText: 'Bonjour tout le monde, très bien!',
          sourceLanguage: null,
          userLanguage: 'fr-FR',
        }),
      ).toBe(false);
    });

    it('returns false for empty, emoji-only, or GIF-only comments', () => {
      expect(
        shouldShowTranslateButton({
          commentText: '🚀🔥💎',
          sourceLanguage: null,
          userLanguage: 'en',
        }),
      ).toBe(false);

      expect(
        shouldShowTranslateButton({
          commentText: KLIPY_STATIC_GIF_EXAMPLE,
          sourceLanguage: 'ko',
          userLanguage: 'en',
        }),
      ).toBe(false);
    });
  });
});
