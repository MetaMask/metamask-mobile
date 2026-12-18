export interface ThumbnailUrls {
  raw: string | null;
  xs: string | null;
  sm: string | null;
}

export interface CommentReactionProfile {
  id: string;
  name: string;
  avatar?: ThumbnailUrls;
}

export interface CommentReaction {
  emotion: string;
  count: number;
  /** Sample only; the total is not the length of this array. */
  profiles: CommentReactionProfile[];
}

export interface CommentEngagement {
  reactions: CommentReaction[];
  userReaction: string | null;
  /** Present on feed comments, absent on reaction writes. */
  replyCount?: number;
}

export interface CommentTranslation {
  uid: string;
  /** Null when there is no caption or it is already in the target language. */
  text: string | null;
  sourceLanguage: string | null;
  translations: Record<string, string>;
}

export interface AuthorComment {
  uid: string;
  text: string;
  sourceLanguage?: string | null;
  translations?: Record<string, string>;
  /** Unix seconds. */
  timestamp: number;
  engagement: CommentEngagement;
}
