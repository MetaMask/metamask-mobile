import StorageWrapper from '../../../../../store/storage-wrapper';

const dayMs = 24 * 60 * 60 * 1000;
const retentionMs = 2 * dayMs;
const sampleThrottleMs = 60 * 60 * 1000;
const baselineToleranceMs = 12 * 60 * 60 * 1000;

interface PortfolioSample {
  valueUsd: number;
  capturedAt: number;
}

interface StoredPortfolioSamples {
  samples: PortfolioSample[];
}

const storageKey = (address: string) =>
  `collectibles-portfolio-daily-samples:${address}`;

export function pickCollectiblesBaselineUsd(
  samples: PortfolioSample[],
  now: number,
): number | undefined {
  const cutoff = now - dayMs;
  const eligible = samples
    .filter(
      (sample) =>
        sample.capturedAt <= cutoff &&
        sample.capturedAt >= cutoff - baselineToleranceMs,
    )
    .sort((a, b) => b.capturedAt - a.capturedAt);
  return eligible[0]?.valueUsd;
}

function parseStoredSamples(raw: string | null): PortfolioSample[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as StoredPortfolioSamples;
    return Array.isArray(parsed.samples) ? parsed.samples : [];
  } catch {
    return [];
  }
}

export async function syncCollectiblesPortfolioDailySamples(
  address: string,
  valueUsd: number,
  now = Date.now(),
): Promise<{ baselineUsd?: number }> {
  const existing = parseStoredSamples(
    await StorageWrapper.getItem(storageKey(address)),
  );
  const baselineUsd = pickCollectiblesBaselineUsd(existing, now);
  const pruned = existing.filter(
    (sample) => now - sample.capturedAt < retentionMs,
  );
  const last = pruned[pruned.length - 1];
  const shouldAppend =
    !last ||
    last.valueUsd !== valueUsd ||
    now - last.capturedAt >= sampleThrottleMs;
  const samples = shouldAppend
    ? [...pruned, { valueUsd, capturedAt: now }]
    : pruned;

  await StorageWrapper.setItem(
    storageKey(address),
    JSON.stringify({ samples } satisfies StoredPortfolioSamples),
  );

  return { baselineUsd };
}
