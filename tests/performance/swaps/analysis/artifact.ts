import { validate } from '@metamask/superstruct';
import { resolveScenarioBySlug } from '../scenarios/registry';
import type { ScenarioMetadata } from '../scenarios/types';
import { artifactSchema, type SwapsPerformanceArtifact } from '../schemas';

export type { SwapsPerformanceArtifact } from '../schemas';

function resolveArtifactMetadata(slug: string): ScenarioMetadata | null {
  try {
    return resolveScenarioBySlug(slug).metadata;
  } catch {
    return null;
  }
}

export function parseSwapsPerformanceArtifact(
  value: unknown,
): SwapsPerformanceArtifact | null {
  const [, artifact] = validate(value, artifactSchema, {
    coerce: true,
    mask: true,
  });
  if (!artifact) return null;

  const { run } = artifact;
  const metadata = resolveArtifactMetadata(run.scenario);
  return metadata &&
    run.scenarioId === metadata.id &&
    run.scenarioName === metadata.name &&
    run.scenarioDescription === metadata.description
    ? artifact
    : null;
}
