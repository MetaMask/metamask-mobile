/**
 * PROTOTYPE: hands the banner's original "Get started" flow to the splash
 * screen, so the splash CTA continues into the existing VBA onboarding.
 */
let pendingContinue: (() => Promise<void> | void) | undefined;

export const setVbaSplashContinue = (fn: () => Promise<void> | void) => {
  pendingContinue = fn;
};

/** Resolves once the flow has navigated on (or failed). */
export const runVbaSplashContinue = async (): Promise<void> => {
  const fn = pendingContinue;
  pendingContinue = undefined;
  await fn?.();
};

export const clearVbaSplashContinue = () => {
  pendingContinue = undefined;
};
