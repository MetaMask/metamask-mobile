import { parseSwapsPerformanceArtifact } from './artifact';
import { createArtifact } from './artifact.fixture';

describe('Swaps performance artifact', () => {
  it('parses the current artifact schema', () => {
    const artifact = createArtifact();

    const parsed = parseSwapsPerformanceArtifact(artifact);

    expect(parsed).toEqual(artifact);
  });

  it.each(['scenarioId', 'scenarioName', 'scenarioDescription'] as const)(
    'rejects an artifact without %s',
    (field) => {
      const artifact = createArtifact();
      const run = { ...artifact.run };
      delete run[field];

      const parsed = parseSwapsPerformanceArtifact({ ...artifact, run });

      expect(parsed).toBeNull();
    },
  );

  it('rejects an unknown scenario slug', () => {
    const artifact = createArtifact();
    artifact.run.scenario = 'unknown-scenario';

    const parsed = parseSwapsPerformanceArtifact(artifact);

    expect(parsed).toBeNull();
  });
});
