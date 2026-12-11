import { planKalshiRetry } from './kalshiRetryPlan';

describe('planKalshiRetry', () => {
  it.each([
    [['document_required'], 'identity', false, false],
    [['document_resubmit'], 'identity', true, false],
    [['selfie_required'], 'selfie', false, false],
    [['selfie_resubmit'], 'selfie', true, false],
    [['invalid_address'], 'details', false, false],
    [['invalid_ssn'], 'details', false, false],
    [['edd_required', 'document_required'], 'identity', false, true],
    [['edd_required', 'selfie_required'], 'selfie', false, true],
    [['edd_required', 'selfie_resubmit'], 'selfie', true, true],
    [['edd_required', 'document_resubmit'], 'identity', true, true],
    [['document_resubmit', 'selfie_resubmit'], 'identity', true, false],
    [['document_required', 'selfie_required'], 'identity', false, false],
    [['selfie_resubmit', 'selfie_required'], 'selfie', true, false],
    [['document_resubmit', 'invalid_address'], 'list', true, false],
    [['selfie_required', 'invalid_name'], 'list', false, false],
    [['document_required', 'other'], 'identity', false, false],
    [['invalid_address', 'unknown_reason'], 'details', false, false],
    [[], 'generic', false, false],
    [['other'], 'generic', false, false],
    [['unknown_reason'], 'generic', false, false],
    [
      ['poa_required', 'invalid_phone', 'poa_resubmit'],
      'generic',
      false,
      false,
    ],
    [['edd_required'], 'generic', false, true],
    [['edd_required', 'edd_required'], 'generic', false, true],
  ] as const)(
    'plans %s as the %s screen (again: %s, step-up: %s)',
    (reasons, screen, isResubmit, isStepUp) => {
      expect(planKalshiRetry(reasons)).toMatchObject({
        screen,
        isResubmit,
        isStepUp,
      });
    },
  );

  it.each([undefined, null])(
    'plans %s reasons as the generic screen',
    (reasons) => {
      expect(planKalshiRetry(reasons)).toEqual({
        isStepUp: false,
        screen: 'generic',
        groups: [],
        isResubmit: false,
        fields: [],
      });
    },
  );

  it('lists the groups in display order, without the selfie under the ID or other', () => {
    expect(
      planKalshiRetry([
        'invalid_date_of_birth',
        'other',
        'selfie_resubmit',
        'invalid_address',
        'edd_required',
        'document_required',
        'invalid_address',
      ]),
    ).toMatchInlineSnapshot(`
{
  "fields": [
    "address",
    "date_of_birth",
  ],
  "groups": [
    "identity",
    "details",
  ],
  "isResubmit": true,
  "isStepUp": true,
  "screen": "list",
}
`);
  });

  it('names every refused field in display order', () => {
    expect(
      planKalshiRetry([
        'invalid_date_of_birth',
        'invalid_name',
        'invalid_ssn',
        'invalid_address',
      ]),
    ).toMatchInlineSnapshot(`
{
  "fields": [
    "address",
    "ssn",
    "name",
    "date_of_birth",
  ],
  "groups": [
    "details",
  ],
  "isResubmit": false,
  "isStepUp": false,
  "screen": "details",
}
`);
  });

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
    'treats the Object.prototype name %s as an unknown reason',
    (reason) => {
      expect(planKalshiRetry([reason]).screen).toBe('generic');
    },
  );
});
