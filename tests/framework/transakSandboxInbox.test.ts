/**
 * @jest-environment node
 */

import { extractOtpCode, withEmailAlias } from './transakSandboxInbox';

describe('transakSandboxInbox', () => {
  describe('withEmailAlias', () => {
    it('inserts the alias before the domain', () => {
      expect(withEmailAlias('qa@example.com', 'failed')).toBe(
        'qa+failed@example.com',
      );
    });

    it('throws when the address has no local part', () => {
      expect(() => withEmailAlias('@example.com', 'failed')).toThrow(
        'Expected an email address with a local part',
      );
    });
  });

  describe('extractOtpCode', () => {
    it('returns the code that follows a label', () => {
      const raw = [
        'Subject: Your Transak code',
        '',
        'Order 1234567 is pending. Your verification code is 482913.',
      ].join('\r\n');

      expect(extractOtpCode(raw)).toBe('482913');
    });

    it('ignores colour values in HTML bodies', () => {
      const raw = [
        'Content-Type: text/html',
        '',
        '<style>p { color: #123456; }</style>',
        '<p style="color:#654321">Use <b>907153</b> to sign in.</p>',
      ].join('\r\n');

      expect(extractOtpCode(raw)).toBe('907153');
    });

    it('decodes quoted-printable soft line breaks', () => {
      const raw = [
        'Content-Transfer-Encoding: quoted-printable',
        '',
        'Your OTP =3D 31=',
        '4159',
      ].join('\r\n');

      expect(extractOtpCode(raw)).toBe('314159');
    });

    it('decodes base64 bodies', () => {
      const body = Buffer.from('Your code: 271828').toString('base64');
      const raw = ['Content-Transfer-Encoding: base64', '', body].join('\r\n');

      expect(extractOtpCode(raw)).toBe('271828');
    });

    it('returns undefined when no 6-digit code exists', () => {
      expect(extractOtpCode('Subject: hello\r\n\r\nNo code here 12345.')).toBe(
        undefined,
      );
    });
  });
});
