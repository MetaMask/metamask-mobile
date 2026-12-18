import {
  clearSocialTestSession,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import Engine from '#app/core/Engine';
import EngineSingleton from '#app/core/Engine/Engine';
import { CV_SOCIAL_PROFILE } from '../presets/socialLeaderboard';

// Opt in only in suites that install Social HTTP mocks. Auth and onboarding
// tests use the same renderers but must retain control over their own viewer.
let restoreMessenger: () => void;
beforeEach(async () => {
  await setupSocialTestSession(CV_SOCIAL_PROFILE.profileId);
  // ReactQueryService imports the singleton directly, while the screen helpers
  // use the Engine barrel. Both need to dispatch to the same Social service.
  const messenger = jest
    .spyOn(EngineSingleton, 'controllerMessenger', 'get')
    .mockImplementation(() => Engine.controllerMessenger);
  restoreMessenger = () => messenger.mockRestore();
});
afterEach(() => {
  restoreMessenger?.();
  clearSocialTestSession();
});
