# Open link

Import `openLink` and `useOpenLink` from `app/platform/links`. Use `openLink`
outside React and `useOpenLink` in components for repeat-tap protection and
`isOpening` state.

- `system` hands the link to the OS. `sheet` presents a native browser sheet and
  accepts HTTPS only.
- If the native sheet cannot open, `sheet` defaults to a WebView fallback. Use
  that fallback only for feature-approved destinations: validation checks the
  initial URL, not redirects, and SimpleWebview does not run the dapp browser's
  phishing checks. Choose `system` or `none` when the destination is untrusted.
- Both functions resolve to `opened`, `rejected`, or `failed`. `opened` means
  handoff, not a confirmed page load. For a native sheet, resolution follows
  dismissal. `openLink` accepts an optional third argument, `onSheetDismissed`,
  which runs only after native dismissal. The hook's `closeSheet` also checks
  that the caller is still mounted; keep the calling sheet mounted until then.
- `onOpen` runs once before the first dispatch, with the surface and normalized
  hostname. Analytics are caller-owned. Use a static `logContext`, never URL data.

See [`types.ts`](types.ts) and the [contract tests](openLink.test.ts) for the API.
