import { IconName } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import {
  getKalshiRejectedScreenContent,
  getKalshiRetryScreenContent,
} from './kalshiRetryScreen';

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
    expect(content.checklist).toBeUndefined();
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
      expect(content.checklist).toBeUndefined();
    },
  );

  it('builds a checklist for multiple resubmit reasons (row 11)', () => {
    const content = getKalshiRetryScreenContent([
      'document_resubmit',
      'selfie_resubmit',
    ]);

    expect(content.art).toBe('idScan');
    expect(strings(content.titleKey)).toBe('Let’s fix a few details');
    expect(strings(content.bodyKey)).toBe('Fix these to finish verifying.');
    expect(strings(content.primaryLabelKey)).toBe('Continue');
    expect(
      content.secondaryLabelKey ? strings(content.secondaryLabelKey) : null,
    ).toBe('Not now');
    expect(content.checklist).toHaveLength(2);
    expect(content.checklist?.[0]).toMatchObject({
      code: 'document_resubmit',
      icon: IconName.Card,
    });
    expect(strings(content.checklist?.[0].titleKey ?? '')).toBe(
      'Retake your ID photo',
    );
    expect(strings(content.checklist?.[0].descriptionKey ?? '')).toBe(
      'Show all four corners in good light.',
    );
    expect(content.checklist?.[1]).toMatchObject({
      code: 'selfie_resubmit',
      icon: IconName.FaceId,
    });
    expect(strings(content.checklist?.[1].titleKey ?? '')).toBe(
      'Redo your face scan',
    );
  });

  it('uses "A few more steps to verify" when every multi-item reason is a step-up', () => {
    const content = getKalshiRetryScreenContent([
      'document_required',
      'poa_required',
    ]);

    expect(strings(content.titleKey)).toBe('A few more steps to verify');
    expect(content.checklist?.map((item) => item.code)).toEqual([
      'document_required',
      'poa_required',
    ]);
  });

  it('drops edd_required from multi-item checklists', () => {
    const content = getKalshiRetryScreenContent([
      'edd_required',
      'document_resubmit',
      'invalid_phone',
    ]);

    expect(content.checklist?.map((item) => item.code)).toEqual([
      'document_resubmit',
      'invalid_phone',
    ]);
    expect(content.checklist?.[1].descriptionKey).toBeUndefined();
  });

  it('falls back to generic retry when multiple reasons have no known checklist items', () => {
    const content = getKalshiRetryScreenContent(['unknown_a', 'unknown_b']);

    expect(strings(content.titleKey)).toBe('Let’s fix a few details');
    expect(strings(content.bodyKey)).toBe(
      'Something didn’t go through. Start verification again.',
    );
    expect(content.checklist).toBeUndefined();
  });
});
