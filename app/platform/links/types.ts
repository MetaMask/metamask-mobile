export type OpenLinkMode = 'system' | 'sheet';

export type OpenLinkSurface = OpenLinkMode | 'webview';

interface OpenLinkCommonOptions {
  /** Attempt callback. Fires once, before the first opener dispatch. */
  onOpen?: (info: { mode: OpenLinkSurface; urlDomain: string }) => void;
  /** Static feature identifier for logs. Never URL data. */
  logContext?: string;
}

export type OpenLinkSystemOptions = OpenLinkCommonOptions & {
  mode: 'system';
  fallback?: never;
  title?: never;
};

type OpenLinkSheetWithoutWebviewOptions = OpenLinkCommonOptions & {
  mode: 'sheet';
  fallback?: 'system' | 'none';
  title?: never;
};

type OpenLinkSheetWithWebviewOptions = OpenLinkCommonOptions & {
  mode: 'sheet';
  /**
   * Defaults to WebView. Only the initial URL is validated; redirects are not.
   * SimpleWebview does not apply the dapp browser's phishing checks. Use it
   * only for feature-approved destinations, or choose system or none.
   */
  fallback?: 'webview';
  title?: string;
};

export type OpenLinkSheetOptions =
  | OpenLinkSheetWithoutWebviewOptions
  | OpenLinkSheetWithWebviewOptions;

export type OpenLinkOptions = OpenLinkSystemOptions | OpenLinkSheetOptions;

export interface OpenLinkResultOpened {
  status: 'opened';
  mode: OpenLinkSurface;
}

export interface OpenLinkResultRejected {
  status: 'rejected';
  reason: 'invalid-url' | 'blocked-scheme' | 'metamask-link' | 'in-flight';
}

export interface OpenLinkResultFailed {
  status: 'failed';
  error: Error;
}

export type OpenLinkResult =
  | OpenLinkResultOpened
  | OpenLinkResultRejected
  | OpenLinkResultFailed;
