import { getKalshiBannerState } from './kalshiBannerState';

jest.mock('../../../../core/Engine', () => ({}));
jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

describe('getKalshiBannerState', () => {
  it.each([
    [undefined, 'getStarted'],
    [null, 'getStarted'],
    ['none', 'needMoreInfo'],
    ['retry', 'stepUp'],
    ['pending', 'verifying'],
    ['approved', 'verified'],
    ['rejected', 'cantVerify'],
  ] as const)('maps status %s to %s', (status, expected) => {
    expect(getKalshiBannerState(status)).toBe(expected);
  });
});
