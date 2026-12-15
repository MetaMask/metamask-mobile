import { KYC_KALSHI_ERROR_CODES, KycApiError } from '@metamask/kyc-controller';
import {
  describeKalshiError,
  getKalshiLinkOutcome,
  getRetryAfterSeconds,
  isAal2TokenRequiredError,
  isStepStale,
  isVendorRateLimited,
} from './kalshiErrors';

const VENDOR_MFA_CODES = KYC_KALSHI_ERROR_CODES.filter(
  (code) => code.startsWith('vendor_') || code === 'session_not_in_vendor_mfa',
);

describe('describeKalshiError', () => {
  it('words every code the user can hit', () => {
    expect(
      Object.fromEntries(
        KYC_KALSHI_ERROR_CODES.map((code) => [
          code,
          describeKalshiError(new KycApiError(400, 'failed', code)),
        ]),
      ),
    ).toMatchInlineSnapshot(`
      {
        "idos_relay_unavailable": "The verification service is unavailable. Try again in a moment.",
        "kalshi_account_exists": "This phone number belongs to another Kalshi account. Use a different number, or start again with that account’s email.",
        "kalshi_signed_request_a2t_invalid": "MetaMask couldn’t prove your Kalshi sign-in. Try again.",
        "kalshi_signed_request_a2t_missing": "MetaMask couldn’t prove your Kalshi sign-in. Try again.",
        "kalshi_signed_request_body_invalid": "MetaMask couldn’t send this request to Kalshi. Try again. (kalshi_signed_request_body_invalid)",
        "kalshi_signed_request_email_mismatch": "Kalshi has to be linked to the email you confirmed with MetaMask. Enter that address and try again.",
        "kalshi_signed_request_path_not_allowed": "MetaMask couldn’t send this request to Kalshi. Try again. (kalshi_signed_request_path_not_allowed)",
        "kalshi_signed_request_rejected": "Kalshi couldn’t confirm this request. Try again.",
        "kalshi_signed_request_required": "MetaMask couldn’t send this request to Kalshi. Try again. (kalshi_signed_request_required)",
        "kalshi_signed_request_signature_missing": "MetaMask couldn’t send this request to Kalshi. Try again. (kalshi_signed_request_signature_missing)",
        "kalshi_signed_request_sub_mismatch": "This Kalshi sign-in doesn’t match your MetaMask account. Sign out of MetaMask, sign back in, and try again.",
        "kalshi_signed_requests_sequence_invalid": "MetaMask couldn’t send this request to Kalshi. Try again. (kalshi_signed_requests_sequence_invalid)",
        "not_found": "Kalshi couldn’t find this sign-up. Try again, and contact support if it keeps happening. (not_found)",
        "otp_expired": "That code has expired. Tap Resend code to get a new one.",
        "otp_incorrect": "That code is wrong or has expired. Check it, or tap Resend code to get a new one.",
        "phone_invalid": "That phone number isn’t valid. Check the number and try again.",
        "session_not_in_email_verification": "MetaMask couldn’t send this request to Kalshi. Try again. (session_not_in_email_verification)",
        "session_not_in_vendor_mfa": "MetaMask couldn’t send this request to Kalshi. Try again. (session_not_in_vendor_mfa)",
        "vendor_account_blocked": "Kalshi can’t link this account. Contact Kalshi support to continue.",
        "vendor_account_conflict": "This Kalshi account changed while you were linking it. Start again to link it.",
        "vendor_account_deactivated": "Kalshi can’t link this account. Contact Kalshi support to continue.",
        "vendor_account_unfinished": "MetaMask couldn’t send this request to Kalshi. Try again. (vendor_account_unfinished)",
        "vendor_mfa_not_supported": "Kalshi didn’t accept this request, and trying again won’t change that. Contact Kalshi support to continue.",
        "vendor_rate_limited": "Kalshi needs a moment before it sends another code. Try again in 30 seconds.",
        "vendor_refused": "Kalshi didn’t accept this request, and trying again won’t change that. Contact Kalshi support to continue.",
        "vendor_user_id_bound_to_other_user": "This Kalshi account is already being linked from another MetaMask sign-up of yours. Finish linking it there.",
      }
    `);
  });

  it('finds a vendor MFA code that kyc-api left in the message', () => {
    expect(
      describeKalshiError(
        new KycApiError(429, 'vendor_rate_limited', 'too_many_requests'),
      ),
    ).toBe(
      describeKalshiError(new KycApiError(429, 'x', 'vendor_rate_limited')),
    );
  });

  it('words a code that only the message names', () => {
    const error = new KycApiError(
      400,
      "Fetching 'https://kyc-api.example/sessions/abc/onboarding/email/verify-otp' failed with status '400': otp_incorrect: invalid_request",
      'invalid_request',
    );

    expect(describeKalshiError(error)).toBe(
      'That code is wrong or has expired. Check it, or tap Resend code to get a new one.',
    );
  });

  it.each([
    ['a plain error', new Error('network down')],
    ['an unknown code', new KycApiError(400, 'failed', 'something_else')],
    ['a string', 'nope'],
  ])('has nothing to say about %s', (_name, error) => {
    expect(describeKalshiError(error)).toBeUndefined();
  });
});

describe('isStepStale', () => {
  it('reads the step again when the session is past the email code', () => {
    expect(
      isStepStale(
        new KycApiError(412, 'failed', 'session_not_in_email_verification'),
      ),
    ).toBe(true);
  });

  it('reads the step again when the session is past the vendor code', () => {
    expect(
      isStepStale(new KycApiError(412, 'failed', 'session_not_in_vendor_mfa')),
    ).toBe(true);
  });

  it.each(
    KYC_KALSHI_ERROR_CODES.filter(
      (code) =>
        code !== 'session_not_in_email_verification' &&
        code !== 'session_not_in_vendor_mfa',
    ),
  )('stays put for %s', (code) => {
    expect(isStepStale(new KycApiError(400, 'failed', code))).toBe(false);
  });
});

describe('getKalshiLinkOutcome', () => {
  it('routes each vendor MFA code to its page', () => {
    expect(
      Object.fromEntries(
        VENDOR_MFA_CODES.map((code) => [
          code,
          getKalshiLinkOutcome(new KycApiError(409, 'failed', code)),
        ]),
      ),
    ).toMatchInlineSnapshot(`
      {
        "session_not_in_vendor_mfa": undefined,
        "vendor_account_blocked": {
          "code": "vendor_account_blocked",
          "kind": "stop",
          "message": "Kalshi can’t link this account. Contact Kalshi support to continue.",
        },
        "vendor_account_conflict": {
          "kind": "restart",
        },
        "vendor_account_deactivated": {
          "code": "vendor_account_deactivated",
          "kind": "stop",
          "message": "Kalshi can’t link this account. Contact Kalshi support to continue.",
        },
        "vendor_account_unfinished": {
          "kind": "unfinished",
        },
        "vendor_mfa_not_supported": {
          "code": "vendor_mfa_not_supported",
          "kind": "stop",
          "message": "Kalshi didn’t accept this request, and trying again won’t change that. Contact Kalshi support to continue.",
        },
        "vendor_rate_limited": undefined,
        "vendor_refused": {
          "code": "vendor_refused",
          "kind": "stop",
          "message": "Kalshi didn’t accept this request, and trying again won’t change that. Contact Kalshi support to continue.",
        },
        "vendor_user_id_bound_to_other_user": {
          "code": "vendor_user_id_bound_to_other_user",
          "kind": "stop",
          "message": "This Kalshi account is already being linked from another MetaMask sign-up of yours. Finish linking it there.",
        },
      }
    `);
  });

  it('reads a code left in the message', () => {
    expect(
      getKalshiLinkOutcome(
        new KycApiError(409, 'vendor_account_unfinished', 'conflict'),
      ),
    ).toStrictEqual({ kind: 'unfinished' });
  });

  it('leaves a plain error to the caller', () => {
    expect(getKalshiLinkOutcome(new Error('down'))).toBeUndefined();
  });
});

describe('isVendorRateLimited', () => {
  it.each([
    ['the relay code', new KycApiError(429, 'failed', 'vendor_rate_limited')],
    ['a 429 without a code', new KycApiError(429, 'Too Many Requests')],
  ])('recognizes %s', (_name, error) => {
    expect(isVendorRateLimited(error)).toBe(true);
  });

  it.each([
    ['a wrong code', new KycApiError(400, 'failed', 'otp_incorrect')],
    ['a plain error', new Error('down')],
    ['nothing', undefined],
  ])('ignores %s', (_name, error) => {
    expect(isVendorRateLimited(error)).toBe(false);
  });
});

describe('getRetryAfterSeconds', () => {
  it('reads the seconds core took from Retry-After', () => {
    expect(
      getRetryAfterSeconds(
        new KycApiError(429, 'failed', 'vendor_rate_limited', 45),
      ),
    ).toBe(45);
  });

  it.each([
    ['no header', new KycApiError(429, 'failed', 'vendor_rate_limited')],
    ['a plain error', new Error('down')],
    ['nothing', null],
  ])('has no wait for %s', (_name, error) => {
    expect(getRetryAfterSeconds(error)).toBeUndefined();
  });
});

describe('isAal2TokenRequiredError', () => {
  it('recognizes the refusal to create a session without an MFA token', () => {
    expect(
      isAal2TokenRequiredError(
        new Error(
          'VendorOnboardingController.startSession: aal2Token is required to create a KYC session.',
        ),
      ),
    ).toBe(true);
  });

  it.each([
    new Error('Kalshi is down'),
    new KycApiError(503, 'down', 'idos_relay_unavailable'),
    'aal2Token is required',
  ])('ignores other failures: %p', (error) => {
    expect(isAal2TokenRequiredError(error)).toBe(false);
  });
});
