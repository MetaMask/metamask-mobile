# Open link

Import `openLink` and `useOpenLink` from `app/platform/links`. The hook adds repeat-tap protection and `isOpening` state.

- `system` hands the link to the OS. `sheet` presents a native browser sheet and accepts HTTPS only.
- When the native sheet cannot open, the default fallback is WebView. Use it only for feature-approved destinations: validation checks the initial URL, not redirects, and SimpleWebview does not run the dapp browser's phishing checks. Choose `system` or `none` for untrusted destinations.
- Both functions resolve to `opened`, `rejected`, or `failed`. `opened` means handoff. `onSheetDismissed` runs only after native dismissal; the hook's `closeSheet` also requires the caller to still be mounted.
- `onOpen` runs once before the first dispatch, with the surface and normalized hostname. Analytics are caller-owned. Use a static `logContext`, never URL data.

See [`types.ts`](types.ts) and the [contract tests](openLink.test.ts) for the API.
