/** Bound used when Android presents a share sheet or download alert. */
export const WEB_VIEW_CALLBACK_BOUND_MS = 500;

/** Bound used when iOS presents the download document picker. */
export const WEB_VIEW_DOWNLOAD_IOS_BOUND_MS = 300;

/**
 * Lets a WebView message handler return before native UI is presented.
 *
 * Resolves on the next macrotask. `boundMs` resolves the same wait when that
 * macrotask is delayed. The later timer is cancelled so the wait settles once.
 *
 * @param boundMs - Maximum wait before the native surface is presented.
 * @returns Promise that resolves once, after the macrotask or the bound.
 */
export async function yieldForWebViewCallback(boundMs: number): Promise<void> {
  const timers: {
    macrotask?: ReturnType<typeof setTimeout>;
    bound?: ReturnType<typeof setTimeout>;
  } = {};

  await new Promise<void>((resolve) => {
    let settled = false;

    const finish = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (timers.macrotask !== undefined) {
        clearTimeout(timers.macrotask);
      }
      if (timers.bound !== undefined) {
        clearTimeout(timers.bound);
      }
      resolve();
    };

    timers.macrotask = setTimeout(finish, 0);
    timers.bound = setTimeout(finish, boundMs);
  });
}
