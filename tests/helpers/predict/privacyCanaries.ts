/**
 * Fake personal data, secrets and identifiers for the PredictNext privacy
 * check. Every value is synthetic and drawn from a reserved or never-issued
 * range (example.com, 555-01xx, the 987-65-432x advertising SSN block), so no
 * real person's data ever sits in a fixture.
 *
 * A canary has one or more forms. The check reports which form it matched, so
 * a masked email or a phone's last four is named as such rather than missed
 * because the full value never appeared.
 */

export type PrivacySink =
  | 'analytics'
  | 'logs'
  | 'traces'
  | 'crash-reports'
  | 'local-storage';

export const PRIVACY_SINKS: readonly PrivacySink[] = [
  'analytics',
  'logs',
  'traces',
  'crash-reports',
  'local-storage',
];

export type PrivacyCanaryKind =
  | 'personal'
  | 'secret'
  | 'identifier'
  | 'search'
  | 'kyc';

export interface PrivacyCanaryForm {
  form: string;
  pattern: RegExp;
}

export interface PrivacyCanary {
  id: string;
  kind: PrivacyCanaryKind;
  value: string;
  forms: readonly PrivacyCanaryForm[];
  /** The sinks the ticket forbids this value in. All of them by default. */
  sinks: readonly PrivacySink[];
}

export interface PrivacyCanaryMatch {
  canary: string;
  form: string;
  excerpt: string;
}

const MASK = '[*•●∙·…]';

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const literal = (value: string, form = 'full'): PrivacyCanaryForm => ({
  form,
  pattern: new RegExp(escapeRegExp(value), 'iu'),
});

const digits = (value: string, form: string): PrivacyCanaryForm => ({
  form,
  pattern: new RegExp(`(?<!\\d)${value}(?!\\d)`, 'u'),
});

/**
 * Base64 and base64url renderings at all three byte alignments, trimmed to
 * the characters that do not depend on the neighbouring bytes. Catches a
 * value inside an encoded envelope or header.
 */
const encodedForms = (value: string): PrivacyCanaryForm[] => {
  if (value.length < 12) {
    return [];
  }
  const segments = new Set<string>();
  [0, 1, 2].forEach((offset) => {
    const prefix = 'A'.repeat(offset);
    const encoded = Buffer.from(prefix + value, 'utf8').toString('base64');
    const start = Math.ceil((offset * 4) / 3) + 1;
    const end = encoded.replace(/[=]+$/u, '').length - 2;
    const segment = encoded.slice(start, end);
    if (segment.length >= 8) {
      segments.add(segment);
      segments.add(segment.replace(/\+/gu, '-').replace(/\//gu, '_'));
    }
  });
  return [...segments].map((segment) => ({
    form: 'base64',
    pattern: new RegExp(escapeRegExp(segment), 'u'),
  }));
};

const urlEncodedForms = (value: string): PrivacyCanaryForm[] => {
  const encoded = encodeURIComponent(value);
  const forms: PrivacyCanaryForm[] = [];
  if (encoded !== value) {
    forms.push(literal(encoded, 'url-encoded'));
  }
  if (value.includes(' ')) {
    forms.push(literal(value.replace(/ /gu, '+'), 'form-encoded'));
  }
  return forms;
};

const canary = (
  id: string,
  kind: PrivacyCanaryKind,
  value: string,
  forms: PrivacyCanaryForm[],
  sinks: readonly PrivacySink[] = PRIVACY_SINKS,
): PrivacyCanary => ({
  id,
  kind,
  value,
  forms: [...forms, ...urlEncodedForms(value), ...encodedForms(value)],
  sinks,
});

const addressForms = (address: string): PrivacyCanaryForm[] => {
  const hex = address.slice(2);
  return [
    {
      form: 'full',
      pattern: new RegExp(`(?:0x)?${hex}`, 'iu'),
    },
    {
      form: 'shortened',
      pattern: new RegExp(
        `${address.slice(0, 6)}[0-9a-f]{0,4}(?:\\.{2,3}|…)[0-9a-f]{0,4}${address.slice(-4)}`,
        'iu',
      ),
    },
  ];
};

const tokenForms = (token: string): PrivacyCanaryForm[] => [
  literal(token),
  literal(token.slice(0, 14), 'head'),
  literal(token.slice(-14), 'tail'),
];

/** Masked email detector: the first letter, a mask run, and the domain. */
const maskedEmailForm: PrivacyCanaryForm = {
  form: 'masked-email',
  pattern: new RegExp(
    `z[a-z0-9._-]{0,2}(?:${MASK}+|\\.{3})[a-z0-9._-]{0,2}@(?:example\\.com|e${MASK}+\\.[a-z]{2,})`,
    'iu',
  ),
};

/** A phone's last four, in the shapes an app shows or stores it. */
const lastFourForms: PrivacyCanaryForm[] = [
  {
    form: 'last-four-masked',
    // A lone `x` is left out so a hex value like `0x0147…` is not a match.
    pattern: new RegExp(
      `(?:${MASK}|#|[xX]{2})[*•●∙·…xX#\\s().+-]*0147(?!\\d)`,
      'u',
    ),
  },
  {
    form: 'last-four-phrase',
    pattern:
      /(?:end(?:s|ing)\s+(?:in|with)|last\s*(?:4|four)\D{0,12})\s*0147(?!\d)/iu,
  },
  {
    form: 'last-four-value',
    pattern: /(?:^|["'=:]\s*)0147(?=["'\s,}&]|$)/u,
  },
];

const hex40 = (head: string, tail: string): string =>
  `0x${head}${'0'.repeat(40 - head.length - tail.length)}${tail}`;

export const CANARY = {
  fullName: 'Zephyrine Quoxley',
  dateOfBirth: '1909-07-23',
  address: '4417 Brambleworth Row, Testville, ZZ 00099',
  governmentId: '987-65-4329',
  email: 'zephyrine.quoxley@example.com',
  phone: '+1 202-555-0147',
  maskedEmail: 'z*******y@example.com',
  maskedPhone: '(•••) •••-0147',
  oneTimeCode: '731904',
  secondFactorCode: '286451',
  loginToken: 'cnylogin_Q7ZP4XV9LM2RT8WK3NS6BD1HY5JC0FE',
  accessToken: 'cnya2t_V3MX8QW1RZ6TP0YL4KD9HB2NF7GS5JC',
  tokenOwner: 'cny-member-8QX2V7ZK4M',
  kalshiApiKeyId: 'cnykey-6c1f9a2e-b7d4-4e3a-9f80-c4a5e6d7b8f9',
  kalshiPrivateKey: 'MIIEvQcnyPRIVATEq9ZxW3vL7tR2mK8pN4sB6dH1fJ0g',
  transferApproval: 'cnyapproval.R4TW8YQ2ZX6VN1MK9PB3LD7HF5JS0GC',
  selectedWallet: hex40('5e1ec7ed', 'a11ce5'),
  depositAddress: hex40('de9051d7', 'b0b0b5'),
  withdrawDestination: hex40('d0d0cafe', 'c4a1e5'),
  transactionHash: `0xfeedface${'0'.repeat(48)}cafe0001`,
  supportReference: 'CNY-SUPPORT-4Q7Z-9XK2',
  profileId: 'cny-profile-7f3e9a1c-2b4d-4e6f-8a0b-1c2d3e4f5a6b',
  searchText: 'zanzibar quokka futures',
  kycRejectionReason: 'cnyreason: glare on identity document page 7',
} as const;

export const PRIVACY_CANARIES: readonly PrivacyCanary[] = [
  canary('full-name', 'personal', CANARY.fullName, [
    literal(CANARY.fullName),
    literal('Quoxley', 'family-name'),
    literal('Zephyrine', 'given-name'),
  ]),
  canary('date-of-birth', 'personal', CANARY.dateOfBirth, [
    literal(CANARY.dateOfBirth, 'iso'),
    literal('07/23/1909', 'us'),
    { form: 'day-first', pattern: /23[./-]07[./-]1909/u },
    digits('19090723', 'compact'),
  ]),
  canary('address', 'personal', CANARY.address, [
    literal(CANARY.address),
    literal('4417 Brambleworth', 'street'),
  ]),
  canary('government-id', 'personal', CANARY.governmentId, [
    literal(CANARY.governmentId),
    digits('987654329', 'digits'),
    { form: 'spaced', pattern: /(?<!\d)987 65 4329(?!\d)/u },
  ]),
  canary('email', 'personal', CANARY.email, [
    literal(CANARY.email),
    literal('zephyrine.quoxley', 'local-part'),
    maskedEmailForm,
  ]),
  canary('phone', 'personal', CANARY.phone, [
    {
      form: 'full',
      pattern: /(?<!\d)(?:\+?1[\s.-]*)?\(?202\)?[\s.-]*555[\s.-]*0147(?!\d)/u,
    },
    ...lastFourForms,
  ]),
  canary('masked-email', 'personal', CANARY.maskedEmail, [maskedEmailForm]),
  canary('masked-phone', 'personal', CANARY.maskedPhone, lastFourForms),
  canary('one-time-code', 'secret', CANARY.oneTimeCode, [
    digits(CANARY.oneTimeCode, 'code'),
    { form: 'spaced', pattern: /(?<!\d)731[\s-]904(?!\d)/u },
  ]),
  canary('second-factor-code', 'secret', CANARY.secondFactorCode, [
    digits(CANARY.secondFactorCode, 'code'),
    { form: 'spaced', pattern: /(?<!\d)286[\s-]451(?!\d)/u },
  ]),
  canary(
    'login-token',
    'secret',
    CANARY.loginToken,
    tokenForms(CANARY.loginToken),
  ),
  canary(
    'access-token',
    'secret',
    CANARY.accessToken,
    tokenForms(CANARY.accessToken),
  ),
  canary('token-owner', 'secret', CANARY.tokenOwner, [
    literal(CANARY.tokenOwner),
  ]),
  canary('kalshi-api-key-id', 'secret', CANARY.kalshiApiKeyId, [
    literal(CANARY.kalshiApiKeyId),
    literal('6c1f9a2e-b7d4-4e3a-9f80-c4a5e6d7b8f9', 'uuid'),
  ]),
  canary(
    'kalshi-private-key',
    'secret',
    CANARY.kalshiPrivateKey,
    tokenForms(CANARY.kalshiPrivateKey),
  ),
  canary(
    'transfer-approval',
    'secret',
    CANARY.transferApproval,
    tokenForms(CANARY.transferApproval),
  ),
  canary(
    'selected-wallet',
    'identifier',
    CANARY.selectedWallet,
    addressForms(CANARY.selectedWallet),
  ),
  canary(
    'deposit-address',
    'identifier',
    CANARY.depositAddress,
    addressForms(CANARY.depositAddress),
  ),
  canary(
    'withdraw-destination',
    'identifier',
    CANARY.withdrawDestination,
    addressForms(CANARY.withdrawDestination),
  ),
  canary('transaction-hash', 'identifier', CANARY.transactionHash, [
    { form: 'full', pattern: /(?:0x)?feedface0{48}cafe0001/iu },
    {
      form: 'shortened',
      pattern: /0xfeed[0-9a-f]{0,4}(?:\.{2,3}|…)[0-9a-f]{0,4}0001/iu,
    },
  ]),
  canary('support-reference', 'identifier', CANARY.supportReference, [
    literal(CANARY.supportReference),
  ]),
  // The ticket forbids the MetaMask profile ID as an event property. It is
  // the deposit journal's identity scope on purpose, so storage may hold it.
  canary(
    'profile-id',
    'identifier',
    CANARY.profileId,
    [literal(CANARY.profileId)],
    ['analytics'],
  ),
  canary('search-text', 'search', CANARY.searchText, [
    literal(CANARY.searchText),
  ]),
  canary('kyc-rejection-reason', 'kyc', CANARY.kycRejectionReason, [
    literal(CANARY.kycRejectionReason),
    literal('cnyreason', 'marker'),
  ]),
];

const EXCERPT_RADIUS = 24;

/** Every canary form found in `text`, at most one match per canary and form. */
export const findCanaries = (
  text: string,
  canaries: readonly PrivacyCanary[] = PRIVACY_CANARIES,
): PrivacyCanaryMatch[] => {
  const matches: PrivacyCanaryMatch[] = [];
  canaries.forEach((entry) => {
    const seen = new Set<string>();
    entry.forms.forEach(({ form, pattern }) => {
      if (seen.has(form)) {
        return;
      }
      const found = pattern.exec(text);
      if (!found) {
        return;
      }
      seen.add(form);
      const start = Math.max(0, found.index - EXCERPT_RADIUS);
      const end = Math.min(
        text.length,
        found.index + found[0].length + EXCERPT_RADIUS,
      );
      matches.push({
        canary: entry.id,
        form,
        excerpt: text.slice(start, end),
      });
    });
  });
  return matches;
};

/**
 * A canary for a value only known at run time, such as device-key material
 * the real key generator wrote to SecureKeychain.
 */
export const runtimeCanary = (
  id: string,
  kind: PrivacyCanaryKind,
  value: string,
): PrivacyCanary => canary(id, kind, value, tokenForms(value));
