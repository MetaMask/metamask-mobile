import Engine from '../../../core/Engine';
import { normalizeLanguageCode } from '../../../selectors/preferencesController';

export interface TranslateCommentOptions {
  commentId: string;
  targetLanguage: string;
}

export type TranslateCommentResult =
  | {
      state: 'translated';
      sourceLanguage: string | null;
      translations: Record<string, string>;
    }
  | { state: 'translationFailed' };

interface TranslateCommentMessenger {
  call: (
    action: 'SocialController:translateComment',
    options: TranslateCommentOptions,
  ) => Promise<unknown>;
}

const getMessenger = (): TranslateCommentMessenger =>
  Engine.controllerMessenger as unknown as TranslateCommentMessenger;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isStringRecord = (value: unknown): value is Record<string, string> =>
  isRecord(value) &&
  Object.values(value).every((entry) => typeof entry === 'string');

/**
 * SocialController returns `{ uid, sourceLanguage, translations, text }` from
 * `POST /v1/swap-comment/:commentId/translate`. The screen uses a local
 * `state` so a thrown error and a reported failure share one result.
 */
const toTranslateCommentResult = (
  value: unknown,
  targetLanguage: string,
): TranslateCommentResult => {
  if (!isRecord(value) || value.state === 'translationFailed') {
    return { state: 'translationFailed' };
  }

  const translations = isStringRecord(value.translations)
    ? { ...value.translations }
    : {};
  const sourceLanguage =
    typeof value.sourceLanguage === 'string' ? value.sourceLanguage : null;

  if (value.text === null) {
    delete translations[targetLanguage];
    return {
      state: 'translated',
      sourceLanguage,
      translations,
    };
  }

  if (
    typeof value.text === 'string' &&
    value.text.length > 0 &&
    translations[targetLanguage] == null
  ) {
    translations[targetLanguage] = value.text;
  }

  const alreadyInTargetLanguage =
    value.text == null &&
    sourceLanguage?.toLowerCase() === targetLanguage.toLowerCase();
  if (Object.keys(translations).length === 0 && !alreadyInTargetLanguage) {
    return { state: 'translationFailed' };
  }

  return {
    state: 'translated',
    sourceLanguage,
    translations,
  };
};

/**
 * Asks SocialController to translate a Call via
 * `POST /v1/swap-comment/:commentId/translate` with `{ targetLanguage }`
 * (strictly an ISO 639-1 two-letter language code).
 *
 * A thrown error (including 429 rate-limit or missing-route errors) resolves
 * to `{ state: 'translationFailed' }`.
 */
export const translateComment = async (
  options: TranslateCommentOptions,
): Promise<TranslateCommentResult> => {
  const normalizedTargetLanguage = normalizeLanguageCode(
    options.targetLanguage,
  );
  if (!normalizedTargetLanguage) {
    return { state: 'translationFailed' };
  }

  try {
    const result = await getMessenger().call(
      'SocialController:translateComment',
      {
        commentId: options.commentId,
        targetLanguage: normalizedTargetLanguage,
      },
    );
    return toTranslateCommentResult(result, normalizedTargetLanguage);
  } catch {
    return { state: 'translationFailed' };
  }
};
