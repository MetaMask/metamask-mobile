declare const schemeChecked: unique symbol;
declare const schemeCheckedNavigation: unique symbol;

/**
 * A URL whose protocol (and hostname, where the allowlist names hosts) has
 * passed {@link isSchemeCheckedUrl}. The URL sinks in `schemeCheckedSinks.ts`
 * and `SchemeCheckedWebView.tsx` accept only this type, so a `string` from
 * untrusted content cannot reach `Linking.openURL`, the in-app browser or a
 * WebView without the check.
 */
export type SchemeCheckedUrl = string & { readonly [schemeChecked]: true };

/**
 * The result of {@link checkNavigationScheme}. `SchemeCheckedWebView` requires
 * its `onShouldStartLoadWithRequest` handler to return this type, so a handler
 * that returns a plain `boolean` without the check does not compile.
 */
export type SchemeCheckedNavigation = boolean & {
  readonly [schemeCheckedNavigation]: true;
};

export interface UrlSchemeAllowlist {
  /** Allowed `URL.protocol` values, each ending in `:` (e.g. `'https:'`). */
  readonly protocols: readonly `${string}:`[];
  /** Allowed `URL.hostname` values. When omitted, any hostname passes. */
  readonly hostnames?: readonly string[];
}

/**
 * Tests a URL's protocol, and hostname where the allowlist names hosts,
 * against an allowlist. A URL that does not parse fails.
 *
 * @param url - The URL to check.
 * @param allowlist - The protocols and hostnames the sink accepts.
 * @returns Whether the URL passes, narrowing it to {@link SchemeCheckedUrl}.
 */
export const isSchemeCheckedUrl = (
  url: string,
  allowlist: UrlSchemeAllowlist,
): url is SchemeCheckedUrl => {
  try {
    const { protocol, hostname } = new URL(url);
    if (!allowlist.protocols.some((allowed) => allowed === protocol)) {
      return false;
    }
    return allowlist.hostnames?.includes(hostname) ?? true;
  } catch {
    return false;
  }
};

/**
 * Decides a WebView navigation request with {@link isSchemeCheckedUrl}.
 *
 * @param url - The URL the WebView is about to load.
 * @param allowlist - The protocols and hostnames the WebView may load.
 * @returns Whether the navigation may proceed.
 */
export const checkNavigationScheme = (
  url: string,
  allowlist: UrlSchemeAllowlist,
): SchemeCheckedNavigation =>
  isSchemeCheckedUrl(url, allowlist) as SchemeCheckedNavigation;
