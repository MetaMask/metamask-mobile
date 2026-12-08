import { getKalshiBannerState } from './kalshiBannerState';

jest.mock('../../../../core/Engine', () => ({}));
jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

describe('getKalshiBannerState', () => {
  it.each([
    [undefined, undefined, { state: 'getStarted' }],
    [null, undefined, { state: 'getStarted' }],
    ['none', [], { state: 'needMoreInfo' }],
    ['pending', [], { state: 'verifying' }],
    ['approved', [], { state: 'verified' }],
    ['rejected', [], { state: 'cantVerify' }],
    ['rejected', ['document_expired'], { state: 'cantVerify' }],
    ['rejected', ['sanctions', 'compliance'], { state: 'cantVerify' }],
  ] as const)(
    'maps status %s with reasons %s',
    (status, reasons, expected) => {
      expect(getKalshiBannerState(status, reasons)).toEqual(expected);
    },
  );

  it.each([
    [[], { state: 'retryOther' }],
    [undefined, { state: 'retryOther' }],
    [['other'], { state: 'retryOther' }],
    [['unknown_reason'], { state: 'retryOther' }],
    [['edd_required'], { state: 'retryEdd' }],
    [['document_required'], { state: 'retryDocumentRequired' }],
    [['selfie_required'], { state: 'retrySelfieRequired' }],
    [
      ['document_required', 'selfie_required'],
      { state: 'retryDocumentOrSelfieRequired' },
    ],
    [
      ['selfie_required', 'document_required'],
      { state: 'retryDocumentOrSelfieRequired' },
    ],
    [['poa_required'], { state: 'retryPoaRequired' }],
    [['document_resubmit'], { state: 'retryDocumentResubmit' }],
    [['selfie_resubmit'], { state: 'retrySelfieResubmit' }],
    [['poa_resubmit'], { state: 'retryPoaResubmit' }],
    [['invalid_phone'], { state: 'retryInvalidPhone' }],
    [['invalid_address'], { state: 'retryInvalidAddress' }],
    [['edd_required', 'poa_required'], { state: 'retryPoaRequired' }],
    [
      ['document_resubmit', 'selfie_resubmit'],
      { state: 'retryMultiple', reasonCount: 2 },
    ],
    [
      ['document_resubmit', 'selfie_resubmit', 'invalid_address'],
      { state: 'retryMultiple', reasonCount: 3 },
    ],
    [
      ['edd_required', 'document_resubmit', 'selfie_resubmit'],
      { state: 'retryMultiple', reasonCount: 2 },
    ],
    [
      ['document_resubmit', 'document_resubmit'],
      { state: 'retryDocumentResubmit' },
    ],
  ] as const)(
    'maps retry status with reasons %s',
    (reasons, expected) => {
      expect(getKalshiBannerState('retry', reasons)).toEqual(expected);
    },
  );
});
