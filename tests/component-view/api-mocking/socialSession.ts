import {
  clearSocialTestSession,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { CV_SOCIAL_PROFILE } from '../presets/socialLeaderboard';

// Opt in only in suites that install Social HTTP mocks. Auth and onboarding
// tests use the same renderers but must retain control over their own viewer.
beforeEach(async () => setupSocialTestSession(CV_SOCIAL_PROFILE.profileId));
afterEach(clearSocialTestSession);
