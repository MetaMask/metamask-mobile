import { KYC_STEPS } from '@metamask/kyc-controller';
import { deriveKalshiScreen } from './kalshiScreen';

describe('deriveKalshiScreen', () => {
  it('shows a loading page before kyc-api answers', () => {
    expect(deriveKalshiScreen(undefined)).toBe('loading');
    expect(deriveKalshiScreen(null)).toBe('loading');
  });

  it.each([
    ['mfa', 'confirm'],
    ['terms', 'terms'],
    ['kalshi_email_link', 'email'],
    ['kalshi_phone_link', 'phone'],
    ['sumsub', 'sumsub'],
    ['error', 'error'],
  ] as const)('maps %s to the %s page', (step, expected) => {
    expect(deriveKalshiScreen(step)).toBe(expected);
  });

  it('has a page for every step kyc-api can send', () => {
    for (const step of KYC_STEPS) {
      expect(deriveKalshiScreen(step)).not.toBe('loading');
    }
  });

  it('shows a retry on the same page as the first attempt', () => {
    expect(deriveKalshiScreen('sumsub')).toBe('sumsub');
  });
});
