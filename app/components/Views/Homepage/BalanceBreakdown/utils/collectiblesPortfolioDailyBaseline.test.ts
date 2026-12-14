import StorageWrapper from '../../../../../store/storage-wrapper';
import {
  pickCollectiblesBaselineUsd,
  syncCollectiblesPortfolioDailySamples,
} from './collectiblesPortfolioDailyBaseline';

jest.mock('../../../../../store/storage-wrapper', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const now = Date.parse('2026-12-14T12:00:00.000Z');

describe('collectiblesPortfolioDailyBaseline', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('picks the newest sample at least 24 hours old', () => {
    const baseline = pickCollectiblesBaselineUsd(
      [
        { valueUsd: 50, capturedAt: now - dayMs - hourMs },
        { valueUsd: 40, capturedAt: now - dayMs - 3 * hourMs },
        { valueUsd: 80, capturedAt: now - 12 * hourMs },
      ],
      now,
    );

    expect(baseline).toBe(50);
  });

  it('has no baseline when every older sample is days old', () => {
    const baseline = pickCollectiblesBaselineUsd(
      [{ valueUsd: 50, capturedAt: now - 7 * dayMs }],
      now,
    );

    expect(baseline).toBeUndefined();
  });

  it('returns the prior sample as baseline when a newer one is recorded', async () => {
    jest.mocked(StorageWrapper.getItem).mockResolvedValue(
      JSON.stringify({
        samples: [{ valueUsd: 100, capturedAt: now - dayMs - 1000 }],
      }),
    );

    const { baselineUsd } = await syncCollectiblesPortfolioDailySamples(
      'alice',
      120,
      now,
    );

    expect(baselineUsd).toBe(100);
    expect(StorageWrapper.setItem).toHaveBeenCalled();
  });
});
