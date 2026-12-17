import type { KycStepObject } from '@metamask/kyc-controller';
import { getStepMetadata } from './stepMetadata';

describe('getStepMetadata', () => {
  it.each([
    ['no step yet', undefined],
    ['a step with no metadata', { id: 'terms' }],
    ['another step', { id: 'sumsub' }],
  ] as [string, KycStepObject | undefined][])(
    'hands the page nothing for %s',
    (_, step) => {
      expect(getStepMetadata(step, 'terms')).toBeUndefined();
    },
  );

  it('hands the page the whole metadata of its own step', () => {
    const metadata = { method: 'sms', hint: '0126' };
    const step = { id: 'terms', metadata } as unknown as KycStepObject;

    expect(getStepMetadata(step, 'terms')).toBe(metadata);
  });
});
