import ReactQueryService from '#app/core/ReactQueryService';
import {
  requestCommentTranslation,
  type CommentTranslation,
  type TranslateCommentOptions,
} from '#app/core/Social';
import { normalizeLanguageCode } from '#app/selectors/preferencesController';

export type TranslateCommentResult =
  | {
      state: 'translated';
      sourceLanguage: string | null;
      translations: Record<string, string>;
    }
  | { state: 'translationFailed' };

const toTranslateCommentResult = (
  value: CommentTranslation,
  targetLanguage: string,
): TranslateCommentResult => {
  const translations = { ...value.translations };
  const sourceLanguage = value.sourceLanguage ?? null;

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

  if (!translations[targetLanguage]) {
    return { state: 'translationFailed' };
  }

  return {
    state: 'translated',
    sourceLanguage,
    translations,
  };
};

/** Normalize the locale and map failures (including 429) to explicit retry. */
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
    const result = await requestCommentTranslation(
      ReactQueryService.queryClient,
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
