import { strings } from '../../../../../locales/i18n';
import {
  getKalshiRejectedScreenContent,
  getKalshiRetryScreenContent,
} from './kalshiStatusScreenContent';

describe('getKalshiRejectedScreenContent', () => {
  it('returns the final rejected screen content without a secondary action', () => {
    const content = getKalshiRejectedScreenContent();

    expect(content.art).toBe('cantVerify');
    expect(strings(content.titleKey)).toBe('We can’t verify your identity');
    expect(strings(content.bodyKey)).toBe(
      'You can’t use this feature right now.',
    );
    expect(strings(content.primaryLabelKey)).toBe('Got it');
    expect(content.secondaryLabelKey).toBeUndefined();
  });
});

describe('getKalshiRetryScreenContent', () => {
  it.each([
    [
      ['edd_required'],
      'One more step to verify',
      'Something didn’t go through. Start verification again.',
      'Try again',
    ],
    [
      ['document_required'],
      'One more step to verify',
      'Upload a photo of your ID to finish verifying.',
      'Continue',
    ],
    [
      ['selfie_required'],
      'One more step to verify',
      'Complete a face scan to finish verifying.',
      'Continue',
    ],
    [
      ['document_required', 'selfie_required'],
      'One more step to verify',
      'Add your ID or complete a face scan to finish verifying.',
      'Continue',
    ],
    [
      ['selfie_required', 'document_required'],
      'One more step to verify',
      'Add your ID or complete a face scan to finish verifying.',
      'Continue',
    ],
    [
      ['poa_required'],
      'One more step to verify',
      'Upload proof of address to finish verifying.',
      'Upload document',
    ],
    [
      ['document_resubmit'],
      'Let’s fix a few details',
      'Retake the photo of your ID to finish verifying.',
      'Try again',
    ],
    [
      ['selfie_resubmit'],
      'Let’s fix a few details',
      'Redo your face scan to finish verifying.',
      'Redo face scan',
    ],
    [
      ['poa_resubmit'],
      'Let’s fix a few details',
      'Upload a new proof of address to finish verifying.',
      'Upload document',
    ],
    [
      ['invalid_phone'],
      'Let’s fix a few details',
      'Check your phone number to finish verifying.',
      'Check details',
    ],
    [
      ['invalid_address'],
      'Let’s fix a few details',
      'Check your home address to finish verifying.',
      'Check details',
    ],
    [
      ['other'],
      'Let’s fix a few details',
      'Something didn’t go through. Start verification again.',
      'Try again',
    ],
    [
      [],
      'Let’s fix a few details',
      'Something didn’t go through. Start verification again.',
      'Try again',
    ],
    [
      undefined,
      'Let’s fix a few details',
      'Something didn’t go through. Start verification again.',
      'Try again',
    ],
    [
      ['unknown_reason'],
      'Let’s fix a few details',
      'Something didn’t go through. Start verification again.',
      'Try again',
    ],
    [
      ['edd_required', 'poa_required'],
      'One more step to verify',
      'Upload proof of address to finish verifying.',
      'Upload document',
    ],
    [
      ['document_resubmit', 'document_resubmit'],
      'Let’s fix a few details',
      'Retake the photo of your ID to finish verifying.',
      'Try again',
    ],
  ])(
    'maps %s to the expected single-screen retry copy',
    (reasons, title, body, primary) => {
      const content = getKalshiRetryScreenContent(reasons);

      expect(content.art).toBe('idScan');
      expect(strings(content.titleKey)).toBe(title);
      expect(strings(content.bodyKey)).toBe(body);
      expect(strings(content.primaryLabelKey)).toBe(primary);
      expect(
        content.secondaryLabelKey ? strings(content.secondaryLabelKey) : null,
      ).toBe('Not now');
    },
  );

  it.each([
    [['document_resubmit', 'selfie_resubmit']],
    [['document_required', 'poa_required']],
    [['edd_required', 'document_resubmit', 'invalid_phone']],
    [['unknown_a', 'unknown_b']],
  ] as const)(
    'shows the generic retry message for multiple reasons %s',
    (reasons) => {
      const content = getKalshiRetryScreenContent(reasons);

      expect(content.art).toBe('idScan');
      expect(strings(content.titleKey)).toBe('Let’s fix a few details');
      expect(strings(content.bodyKey)).toBe(
        'Something didn’t go through. Start verification again.',
      );
      expect(strings(content.primaryLabelKey)).toBe('Try again');
      expect(
        content.secondaryLabelKey ? strings(content.secondaryLabelKey) : null,
      ).toBe('Not now');
    },
  );
});
