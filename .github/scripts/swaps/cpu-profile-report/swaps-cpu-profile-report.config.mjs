/** The SLACK_BOT_TOKEN bot must be a member of this channel (#swaps-performance). */
export const SLACK_CHANNEL_ID = 'C0CFMPG4KB9';

/** Scheduled runs of this workflow on `main` produce the profiles. */
export const PERFORMANCE_WORKFLOW = 'run-performance-e2e-manual.yml';

/** Test titles as the performance specs declare them; the analyzer keys profiles on these. */
export const SCENARIOS = [
  {
    label: 'ETH swap',
    testName: 'Swap flow - ETH to LINK, SRP 1 + SRP 2 + SRP 3',
  },
  {
    label: 'Cross-chain swap',
    testName:
      'Cross-chain swap flow - ETH to SOL - 50+ accounts, SRP 1 + SRP 2 + SRP 3',
  },
];

/** A flagged scenario is audited by this model with the swaps-cpu-profile-audit skill, pinned to this MetaMask/skills commit. */
export const AUDIT_MODEL = 'claude-sonnet-5-5';
export const AUDIT_SKILLS_REF = '0c314a349890f42c6c0d16428fb47e391971164c';

/** The org LiteLLM proxy (OpenAI-compatible), as MetaMask/github-tools' clean-release-changelog.mts calls it. */
export const LITELLM_BASE_URL = 'https://litellm.consensys.info'; // pragma: allowlist secret
