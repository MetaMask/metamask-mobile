import { getKalshiStepMetadata, type KycStepData } from './kalshiStep';

describe('getKalshiStepMetadata', () => {
  it.each([
    ['no step yet', undefined],
    ['a step with no metadata', { id: 'terms' }],
    ['another step', { id: 'sumsub' }],
  ] as [string, KycStepData | undefined][])(
    'hands the page nothing for %s',
    (_, step) => {
      expect(getKalshiStepMetadata(step, 'terms')).toBeUndefined();
    },
  );

  it('hands the page the whole metadata of its own step', () => {
    const metadata = { method: 'sms', hint: '0126' };
    const step = { id: 'terms', metadata } as unknown as KycStepData;

    expect(getKalshiStepMetadata(step, 'terms')).toBe(metadata);
  });
});
