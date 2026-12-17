import type { AuthorComment, CommentReaction } from '#app/core/Social';

export const FEED_REACTION_EMOJIS = [
  '❤️',
  '🔥',
  '👍',
  '😂',
  '👀',
  '😢',
  '😮',
  '❗',
  '🐐',
  '😡',
  '👎',
  '🚀',
  '💎',
  '📈',
  '💀',
] as const;

export type FeedReaction = Pick<CommentReaction, 'emotion' | 'count'>;

export const readAuthorComment = (core: object): AuthorComment | null => {
  const value = (core as { authorComment?: AuthorComment | null })
    .authorComment;
  if (!value || typeof value.uid !== 'string') {
    return null;
  }
  return value;
};

export const totalReactionCount = (reactions: FeedReaction[]): number =>
  reactions.reduce((sum, reaction) => sum + reaction.count, 0);

export const visibleReactions = (reactions: FeedReaction[]): FeedReaction[] =>
  reactions.filter((reaction) => reaction.count > 0);
