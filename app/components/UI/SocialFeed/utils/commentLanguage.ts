import { normalizeLanguageCode } from '../../../../selectors/preferencesController';
import { stripKlipyGifUrls } from './klipyGifComment';

const URL_PATTERN = /\b(?:https?:\/\/|www\.)\S+/gi;
const HEX_ADDRESS_PATTERN = /\b0x[a-f0-9]{6,}\b/gi;
const CASHTAG_PATTERN = /\$[a-z0-9]+/gi;
const MENTION_PATTERN = /@[a-z0-9_.-]+/gi;
const NUMERIC_SHORTHAND_PATTERN = /\b\d+(?:\.\d+)?[xkmbt]\b/gi;
const UNICODE_LETTER_PATTERN = /\p{L}/u;
const LATIN_WORD_PATTERN = /[\p{Script=Latin}]+/gu;
const MIN_SCORED_WORD_LENGTH = 3;

const HIRAGANA_KATAKANA_PATTERN = /[\u3040-\u309F\u30A0-\u30FF]/g;
const HANGUL_PATTERN = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g;
const CJK_PATTERN = /[\u4E00-\u9FFF\u3400-\u4DBF]/g;
const CYRILLIC_PATTERN = /[\u0400-\u04FF]/g;
const GREEK_PATTERN = /[\u0370-\u03FF]/g;
const ARABIC_PATTERN = /[\u0600-\u06FF]/g;
const DEVANAGARI_PATTERN = /[\u0900-\u097F]/g;
const THAI_PATTERN = /[\u0E00-\u0E7F]/g;
const HEBREW_PATTERN = /[\u0590-\u05FF]/g;

const VIETNAMESE_UNIQUE_DIACRITICS = /[\u1EA0-\u1EF9đĐơƠưƯăĂ]/g;
const TURKISH_UNIQUE_DIACRITICS = /[ğĞşŞıİ]/g;
const SPANISH_UNIQUE_DIACRITICS = /[ñÑ¿¡]/g;
const PORTUGUESE_UNIQUE_DIACRITICS = /[ãÃõÕ]/g;
const GERMAN_UNIQUE_DIACRITICS = /[ß]/g;
const FRENCH_UNIQUE_DIACRITICS = /[œŒùÙ]/g;

const SHARED_DIACRITIC_HINTS: readonly {
  pattern: RegExp;
  languages: readonly string[];
  weight: number;
}[] = [
  { pattern: /[çÇ]/g, languages: ['fr', 'pt', 'tr'], weight: 1.5 },
  { pattern: /[éÉèÈêÊ]/g, languages: ['fr'], weight: 1.5 },
  { pattern: /[àÀîÎïÏôÔûÛ]/g, languages: ['fr'], weight: 1 },
  { pattern: /[áÁéÉíÍóÓúÚ]/g, languages: ['es', 'pt'], weight: 1 },
  { pattern: /[âÂêÊôÔ]/g, languages: ['pt', 'fr'], weight: 1 },
  { pattern: /[äÄöÖüÜ]/g, languages: ['de'], weight: 2 },
  { pattern: /[öÖüÜ]/g, languages: ['tr'], weight: 1 },
];

/**
 * Words unique to one supported Latin language (length ≥ 3). Shared function
 * words (`me`, `no`, `la`, `de`, `in`, …) are omitted so they cannot tie a
 * comment to English.
 */
const UNIQUE_LANGUAGE_WORDS: Readonly<Record<string, ReadonlySet<string>>> = {
  en: new Set(
    'about after all already also amazing and any are awesome back bearish been best big bullish but buy buying call can comment could die dip down dump english entry exit for from get going good great had has hat have hello her here high him his hold holding how into just keep let like long look looking looks loss low market moon more new nice not now one only original our out over position price profit pump really right see sell selling she short shorts should some still strong take target thanks that the their there they think this time today token told trade very war was what when where who why will with world would you your'.split(
      ' ',
    ),
  ),
  fr: new Set(
    'alors avec avoir beaucoup bonjour bonne cela ces cette chez comme dans donc elle elles est faire fait ici ils jour leur merci mes moi monde notre nous pas peu peut quand rien salut ses sont suis tes toi toujours tous toute trop très une vais vers vos votre vous être'.split(
      ' ',
    ),
  ),
  es: new Set(
    'ahora algo alguien amigos aquí así buen buena bueno creo cuando cómo desde donde dónde ella ellas ellos eres esa ese eso esto estoy están fue gracias gusta hace hacer hasta hola las los mejor mis mucho muy más nada nosotros nuestro pero puede quien qué siempre sus también tengo tiene unos vez'.split(
      ' ',
    ),
  ),
  pt: new Set(
    'agora ainda aqui assim bem boa bom com dela dele depois ela elas ele eles essa esse estou estão fazer foi hoje isso isto melhor meu meus minha muito nas nem nosso num numa não nós obrigado olá onde pela pelo pode pouco pra quem sem seu seus sua suas são também tem tenho ter toda tudo tão têm uma você vocês'.split(
      ' ',
    ),
  ),
  de: new Set(
    'aber als auch auf aus bei bist danke dann dass dein dem der dich dies diese dieser dieses doch durch ein eine einem einen einer eines etwas euch für ganz geht gute guten haben hallo hier ich ihm ihn ihr ihre immer ist jetzt kann kein keine komme machen mehr meine mich mir mit nach nicht nichts noch nur oder schon sehr sein seine sich sie sind und uns unser unter viel vom von vor weil weiter wenn werden wie wieder wir wird zum zur über'.split(
      ' ',
    ),
  ),
  it: new Set(
    'alla anche bene buono che ciao cosa così degli dei della delle dello grazie hanno loro meglio mio molto nel nella noi oggi perché più può quale questa questi questo sei senza siamo sono sul suo tra tutti tutto voi'.split(
      ' ',
    ),
  ),
  tr: new Set(
    'ama bir daha değil evet gibi güzel hayır hem hiç ile iyi için kadar merhaba nasıl neden olarak oldu olur siz teşekkürler var veya yani yok zaman çok'.split(
      ' ',
    ),
  ),
  id: new Set(
    'adalah akan aku apa atau bagus banyak beli bisa dari dengan dia hari ini itu jadi jangan jual juga kalau kami kamu karena kita lagi lebih mereka naik nya pada sama sangat saya sekarang semua sudah tapi terima tidak turun untuk yang'.split(
      ' ',
    ),
  ),
  vi: new Set(
    'anh bây bạn chưa cái cũng của giờ khi không làm lên mua người nhiều như nhưng này nếu rất rồi trong tôi tốt vào với xin đang đây được'.split(
      ' ',
    ),
  ),
};

/**
 * Maps a word to the one language that owns it. English wins any overlap so a
 * common English token never scores for another language; words claimed by
 * several non-English languages are dropped as ambiguous.
 */
const buildWordToLanguage = (): ReadonlyMap<string, string> => {
  const owners = new Map<string, Set<string>>();
  for (const [lang, words] of Object.entries(UNIQUE_LANGUAGE_WORDS)) {
    for (const word of words) {
      const langs = owners.get(word) ?? new Set<string>();
      langs.add(lang);
      owners.set(word, langs);
    }
  }

  const wordToLanguage = new Map<string, string>();
  for (const [word, langs] of owners) {
    if (langs.has('en')) {
      wordToLanguage.set(word, 'en');
    } else if (langs.size === 1) {
      wordToLanguage.set(word, [...langs][0]);
    }
  }
  return wordToLanguage;
};

const WORD_TO_LANGUAGE = buildWordToLanguage();

const LATIN_LANGUAGE_CODES = Object.keys(UNIQUE_LANGUAGE_WORDS);

const countMatches = (text: string, pattern: RegExp): number => {
  const matches = text.match(pattern);
  return matches ? matches.length : 0;
};

const pickUniqueWinner = (
  scores: Readonly<Record<string, number>>,
): string | null => {
  let bestLang: string | null = null;
  let bestScore = 0;
  let isTie = false;
  for (const [lang, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      bestLang = lang;
      isTie = false;
    } else if (score === bestScore && score > 0) {
      isTie = true;
    }
  }
  return bestScore > 0 && !isTie ? bestLang : null;
};

/**
 * Strips non-translatable tokens (Klipy GIF URLs, web URLs, hex addresses,
 * cashtags, mentions) so language detection and translatability checks operate
 * only on human prose.
 */
export const extractTranslatableText = (commentText: string): string =>
  stripKlipyGifUrls(commentText)
    .replace(URL_PATTERN, ' ')
    .replace(HEX_ADDRESS_PATTERN, ' ')
    .replace(CASHTAG_PATTERN, ' ')
    .replace(MENTION_PATTERN, ' ')
    .replace(NUMERIC_SHORTHAND_PATTERN, ' ')
    .trim();

/**
 * Returns `true` when the comment contains at least one Unicode letter outside
 * URLs, GIFs, emojis, cashtags, mentions, and numbers.
 */
export const hasTranslatableText = (
  commentText: string | null | undefined,
): boolean => {
  if (!commentText) {
    return false;
  }
  return UNICODE_LETTER_PATTERN.test(extractTranslatableText(commentText));
};

/**
 * Lightweight client-side ISO 639-1 language detector for swap comments.
 *
 * Checks unambiguous non-Latin Unicode scripts first, then scores Latin-script
 * text using language-specific diacritics and unique high-frequency words.
 * Returns `null` when the text has no translatable content, scores tie, or
 * cannot be confidently classified.
 */
export const detectCommentLanguage = (commentText: string): string | null => {
  const cleaned = extractTranslatableText(commentText);
  if (!UNICODE_LETTER_PATTERN.test(cleaned)) {
    return null;
  }

  // Hiragana/Katakana before CJK so Japanese is not classified as Chinese.
  if (countMatches(cleaned, HIRAGANA_KATAKANA_PATTERN) > 0) {
    return 'ja';
  }

  const scriptWinner = pickUniqueWinner({
    ko: countMatches(cleaned, HANGUL_PATTERN),
    zh: countMatches(cleaned, CJK_PATTERN),
    ru: countMatches(cleaned, CYRILLIC_PATTERN),
    el: countMatches(cleaned, GREEK_PATTERN),
    ar: countMatches(cleaned, ARABIC_PATTERN),
    hi: countMatches(cleaned, DEVANAGARI_PATTERN),
    th: countMatches(cleaned, THAI_PATTERN),
    he: countMatches(cleaned, HEBREW_PATTERN),
  });
  if (scriptWinner) {
    return scriptWinner;
  }

  const scores: Record<string, number> = Object.fromEntries(
    LATIN_LANGUAGE_CODES.map((lang) => [lang, 0]),
  );

  scores.vi += countMatches(cleaned, VIETNAMESE_UNIQUE_DIACRITICS) * 4;
  scores.tr += countMatches(cleaned, TURKISH_UNIQUE_DIACRITICS) * 4;
  scores.es += countMatches(cleaned, SPANISH_UNIQUE_DIACRITICS) * 4;
  scores.pt += countMatches(cleaned, PORTUGUESE_UNIQUE_DIACRITICS) * 4;
  scores.de += countMatches(cleaned, GERMAN_UNIQUE_DIACRITICS) * 4;
  scores.fr += countMatches(cleaned, FRENCH_UNIQUE_DIACRITICS) * 3;

  for (const hint of SHARED_DIACRITIC_HINTS) {
    const count = countMatches(cleaned, hint.pattern);
    if (count > 0) {
      for (const lang of hint.languages) {
        scores[lang] += count * hint.weight;
      }
    }
  }

  const words = cleaned.toLowerCase().match(LATIN_WORD_PATTERN) ?? [];
  for (const word of words) {
    if (word.length < MIN_SCORED_WORD_LENGTH) {
      continue;
    }
    const lang = WORD_TO_LANGUAGE.get(word);
    if (lang) {
      scores[lang] += 2;
    }
  }

  return pickUniqueWinner(scores);
};

/**
 * Resolves the ISO 639-1 language code of a comment:
 * - Uses normalized `sourceLanguage` when provided by the backend.
 * - Otherwise detects the language client-side from `commentText`.
 */
export const resolveCommentLanguage = (
  commentText: string,
  sourceLanguage?: string | null,
): string | null => {
  if (!hasTranslatableText(commentText)) {
    return null;
  }
  const normalizedSource = normalizeLanguageCode(sourceLanguage);
  if (normalizedSource) {
    return normalizedSource;
  }
  return detectCommentLanguage(commentText);
};

export interface ShouldShowTranslateButtonOptions {
  commentText: string | null | undefined;
  sourceLanguage?: string | null;
  userLanguage: string | null | undefined;
}

/**
 * Returns `true` only when the comment has translatable text and its resolved
 * language differs from the user's normalized ISO 639-1 language.
 */
export const shouldShowTranslateButton = ({
  commentText,
  sourceLanguage,
  userLanguage,
}: ShouldShowTranslateButtonOptions): boolean => {
  if (!commentText || !hasTranslatableText(commentText)) {
    return false;
  }
  const normalizedUserLanguage = normalizeLanguageCode(userLanguage) ?? 'en';
  const commentLanguage = resolveCommentLanguage(commentText, sourceLanguage);
  if (!commentLanguage) {
    return false;
  }
  return commentLanguage !== normalizedUserLanguage;
};
