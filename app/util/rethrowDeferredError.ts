/**
 * Preserve React Native 0.86's separate error turn for deferred callbacks.
 */
export function rethrowDeferredError(value: unknown): void {
  const error = value instanceof Error ? value : new Error(String(value));
  setTimeout(() => {
    throw error;
  }, 0);
}
