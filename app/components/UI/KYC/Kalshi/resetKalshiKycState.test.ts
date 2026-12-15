import { clearRecordedKalshiOnboardingStatus } from '../../PredictNext';
import {
  getKalshiEmailCodeSentAt,
  markKalshiEmailCodeSent,
} from './kalshiEmailCodeSent';
import { resetKalshiKycState } from './resetKalshiKycState';

const mockReset = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  context: {
    VendorOnboardingController: {
      reset: (...args: unknown[]) => mockReset(...args),
    },
  },
}));

jest.mock('../../PredictNext', () => ({
  clearRecordedKalshiOnboardingStatus: jest.fn(),
}));

describe('resetKalshiKycState', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReset.mockReset();
  });

  it('resets the Kalshi vendor and forgets the in-memory Kalshi reads', () => {
    markKalshiEmailCodeSent(1_000);

    resetKalshiKycState();

    expect({
      resetCalls: mockReset.mock.calls,
      emailCodeSentAt: getKalshiEmailCodeSentAt(),
      clearedRecordedStatus: jest.mocked(clearRecordedKalshiOnboardingStatus)
        .mock.calls.length,
    }).toMatchInlineSnapshot(`
{
  "clearedRecordedStatus": 1,
  "emailCodeSentAt": undefined,
  "resetCalls": [
    [
      {
        "vendor": "kalshi",
      },
    ],
  ],
}
`);
  });

  it('propagates a failing controller reset so the caller can log it', () => {
    mockReset.mockImplementation(() => {
      throw new Error('reset failed');
    });

    expect(() => resetKalshiKycState()).toThrow('reset failed');
    expect(mockReset).toHaveBeenCalledTimes(1);
  });
});
