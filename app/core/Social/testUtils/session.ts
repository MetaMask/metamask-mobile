let restore: (() => void) | undefined;

/** Paired with setupSocialTestSession in afterEach. */
export function clearSocialTestSession(): void {
  restore?.();
  restore = undefined;
}

/**
 * Start the real session against the test's Engine mock. Opt in per suite;
 * importing fixtures must not sign in, import Engine or affect auth tests.
 * Use a fresh context each time, as session startup ignores an already
 * subscribed authentication controller.
 */
export async function setupSocialTestSession(
  profileId = 'social-test-viewer',
  { installService = true } = {},
): Promise<void> {
  clearSocialTestSession();
  const [{ default: Engine }, { startSocialSession, resetSocialSession }] =
    await Promise.all([
      import('#app/core/Engine'),
      import('../session/lifecycle'),
    ]);
  const { context, controllerMessenger } = Engine;
  const profile = { profileId, canonicalProfileId: profileId };
  const keyring = context?.KeyringController;
  const auth: Partial<typeof context.AuthenticationController> | undefined =
    context?.AuthenticationController;
  Object.assign(Engine, {
    context: {
      ...context,
      KeyringController: {
        ...keyring,
        state: {
          ...keyring?.state,
          isUnlocked: true,
          keyrings: [
            { type: 'HD Key Tree', metadata: { id: 'primary' }, accounts: [] },
            ...(keyring?.state?.keyrings ?? []),
          ],
        },
      },
      AuthenticationController: {
        getBearerToken: jest.fn().mockResolvedValue('test-bearer'),
        getSessionProfile: jest.fn().mockResolvedValue(profile),
        ...auth,
        state: {
          ...auth?.state,
          isSignedIn: true,
          srpSessionData: { primary: { profile } },
        },
      },
    },
    controllerMessenger: {
      ...controllerMessenger,
      subscribe:
        controllerMessenger?.subscribe?.bind(controllerMessenger) ?? jest.fn(),
      unsubscribe:
        controllerMessenger?.unsubscribe?.bind(controllerMessenger) ??
        jest.fn(),
    },
  });
  let destroyService: (() => void) | undefined;
  restore = (): void => {
    resetSocialSession();
    destroyService?.();
    Object.assign(Engine, { context, controllerMessenger });
  };
  try {
    if (installService) {
      const { installSocialTestService } = await import(
        './installSocialTestService'
      );
      destroyService = installSocialTestService();
    }
    await startSocialSession();
  } catch (error) {
    clearSocialTestSession();
    throw error;
  }
}
