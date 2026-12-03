export type OpenLinkMode = 'system' | 'sheet';

export type OpenLinkSurface = OpenLinkMode | 'webview';

export type OpenLinkOptions = {
  /** Attempt callback. Fires once, before the first opener dispatch. */
  onOpen?: (info: { mode: OpenLinkSurface; urlDomain: string }) => void;
  /** Static feature identifier for logs. Never URL data. */
  logContext?: string;
} & (
  | { mode: 'system'; fallback?: never; title?: never }
  | { mode: 'sheet'; fallback?: 'system' | 'none'; title?: never }
  | { mode: 'sheet'; fallback?: 'webview'; title?: string }
);

export type OpenLinkResult =
  | { status: 'opened'; mode: OpenLinkSurface }
  | {
      status: 'rejected';
      reason: 'invalid-url' | 'blocked-scheme' | 'metamask-link' | 'in-flight';
    }
  | { status: 'failed'; error: Error };
