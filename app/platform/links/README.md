# Open link

Mobile Platform capability for opening an external link. Import from `app/platform/links` only.

```ts
import { openLink, useOpenLink } from '../../platform/links';
```

Platform owns this contract. Feature teams own when to open a link, which origins they trust, and what they track. There is no automatic analytics or user-facing copy.

## API

```ts
type OpenLinkMode = 'system' | 'sheet';
type OpenLinkSurface = OpenLinkMode | 'webview';
type OpenLinkOptions = {
  onOpen?: (info: { mode: OpenLinkSurface; urlDomain: string }) => void;
  logContext?: string;
} & (
  | { mode: 'system'; fallback?: never; title?: never }
  | { mode: 'sheet'; fallback?: 'system' | 'none'; title?: never }
  | { mode: 'sheet'; fallback?: 'webview'; title?: string }
);
type OpenLinkResult =
  | { status: 'opened'; mode: OpenLinkSurface }
  | {
      status: 'rejected';
      reason: 'invalid-url' | 'blocked-scheme' | 'metamask-link' | 'in-flight';
    }
  | { status: 'failed'; error: Error };

openLink(url: string, options: OpenLinkOptions): Promise<OpenLinkResult>;
useOpenLink(): {
  openLink: (url: string, options: OpenLinkOptions & { closeSheet?: () => void }) => Promise<OpenLinkResult>;
  isOpening: boolean;
};
```

`mode` is required. The promise always resolves; it never rejects.

| Mode     | Opens with                         | Accepted schemes                                     |
| -------- | ---------------------------------- | ---------------------------------------------------- |
| `system` | `Linking.openURL`                  | `https:`, `mailto:`, `tel:`, `itms-apps:`, `market:` |
| `sheet`  | `react-native-inappbrowser-reborn` | `https:`                                             |

Use `openLink` outside React. Use `useOpenLink` in components: it gates repeat taps from the same instance (`isOpening` is UI state; a synchronous ref is the lock) and can close the calling bottom sheet.

## Results

- `opened`: the surface was handed the link. It does not confirm a page load or a remote action. For a native sheet the promise resolves after dismissal; native `cancel` and `dismiss` are both normal closes.
- `rejected`: nothing was opened.
  - `invalid-url`: not a well-formed URL (relative, whitespace or control characters, backslashes, userinfo, missing `https://` authority or hostname).
  - `blocked-scheme`: valid URL whose scheme is not allowed for the mode, including `http:`.
  - `metamask-link`: scheme in `metamask:`, `ethereum:`, `wc:`, `dapp:`, `solana:`, `expo-metamask:`, or a host in `METAMASK_DEEPLINK_HOSTS`. Callers keep their existing routing; this API never redirects a rejected link.
  - `in-flight`: another sheet open is in progress (shared across every caller of this API), or the same hook instance is already opening.
- `failed`: the opener failed and no fallback recovered. `error` is sanitized and never carries the raw error as `cause`.

The exact original string is passed to the opener. Hostnames are compared lowercase without the trailing dot, and the hostname that is parsed decides the destination, never userinfo. Bare `metamask.io` and `metamask.com` are not blocked.

Validation checks only the initial URL, not provenance or redirects.

## Sheet fallback

If the sheet is unavailable, or checking availability or opening throws, the configured `fallback` runs at most once:

- `webview` (default): navigates to `Routes.WEBVIEW.MAIN` / `Routes.WEBVIEW.SIMPLE` with `{ url, title }` through `NavigationService`. Fails when navigation is not ready. SimpleWebview does not apply the dapp browser's phishing checks and can follow redirects, so use `webview` only for feature-approved destinations (fixed links or verified partner URLs), never for arbitrary user input. Use `system` or `none` when the caller cannot justify loading the URL in the app.
- `system`: opens the same validated string with `Linking.openURL`.
- `none`: resolves `failed`.

## Callbacks and bottom sheets

- `onOpen` is an attempt callback. It fires once, before the first opener dispatch for a validated call that reaches a surface, with that first attempt's surface and the normalized hostname (empty for `mailto:` and `tel:`). It does not fire again on fallback, or on a rejection or duplicate.
- `closeSheet` (hook only) is called once, only after the native sheet is dismissed and only while the hook is still mounted. Keep the calling sheet mounted during the open. It is not called for fallbacks, direct system opens, rejections or failures.
- A throwing callback never rejects the promise or triggers a second destination; the launch result is preserved.

## Logging

Expected rejections log once with `Logger.log`. A native, callback or final failure logs at most one `Logger.error` per operation with tags `{ feature: 'open-link', mode }` (the requested mode), the optional static `logContext` and the normalized hostname. `logContext` must be a static feature identifier, never URL data. URL path, query, fragment, userinfo and native error text are never logged.

## Not covered

OAuth, inbound or MetaMask deeplinks, WalletConnect, payments, the dapp browser and SimpleWebview as a primary mode keep their existing entry points. This capability has no production consumers yet.
