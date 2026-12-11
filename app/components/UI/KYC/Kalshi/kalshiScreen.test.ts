import { KYC_STEPS } from '@metamask/kyc-controller';
import { deriveKalshiScreen } from './kalshiScreen';

describe('deriveKalshiScreen', () => {
  it('shows a loading page before kyc-api answers', () => {
    expect(deriveKalshiScreen(undefined, 'none')).toBe('loading');
    expect(deriveKalshiScreen(null, null)).toBe('loading');
  });

  it.each([
    ['mfa', 'confirm'],
    ['terms', 'terms'],
    ['kalshi_email_link', 'email'],
    ['kalshi_mfa_challenge', 'vendorMfa'],
    ['kalshi_phone_link', 'phone'],
    ['sumsub', 'sumsub'],
    ['error', 'error'],
  ] as const)('maps %s to the %s page', (step, expected) => {
    expect(deriveKalshiScreen({ id: step }, 'none')).toBe(expected);
  });

  it('has a page for every step kyc-api can send', () => {
    for (const step of KYC_STEPS) {
      expect(deriveKalshiScreen({ id: step }, 'none')).not.toBe('loading');
    }
  });

  it('shows a retry on the same page as the first attempt', () => {
    expect(deriveKalshiScreen({ id: 'sumsub' }, 'retry')).toBe('sumsub');
  });

  it.each([
    ['approved', 'done'],
    ['rejected', 'rejected'],
    ['retry', 'sumsub'],
    ['pending', 'waiting'],
    ['none', 'waiting'],
  ] as const)('shows a %s decision as the %s page', (status, expected) => {
    expect(deriveKalshiScreen({ id: 'decision' }, status)).toBe(expected);
  });
});
