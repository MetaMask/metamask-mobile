import {
  number,
  optional,
  string,
  type,
  union,
  create,
} from '@metamask/superstruct';

export const KALSHI_ONBOARDING_STATES = [
  'none',
  'link_pending',
  'kyc_pending',
  'kyc_review',
  'unsupported',
  'approved',
  'inconsistent',
  'cancelled',
  'active',
] as const;

export type KalshiOnboardingState = (typeof KALSHI_ONBOARDING_STATES)[number];

const toState = (value: string): KalshiOnboardingState =>
  (KALSHI_ONBOARDING_STATES as readonly string[]).includes(value)
    ? (value as KalshiOnboardingState)
    : 'unsupported';

const expireTs = optional(union([string(), number()]));

const StatusStruct = type({
  state: string(),
  intentStatus: optional(string()),
  expireTs,
  balanceDollars: optional(string()),
});

export interface KalshiOnboardingStatus {
  /** An unknown server state reads as `unsupported`. */
  state: KalshiOnboardingState;
  /** Raw Kalshi enum. Logs only: the phone branches on `state`. */
  intentStatus?: string;
  expireTs?: string | number;
  /** Linked account's balance, present when the server probed it. */
  balanceDollars?: string;
}

export const parseKalshiOnboardingStatus = (
  value: unknown,
): KalshiOnboardingStatus => {
  const parsed = create(value, StatusStruct);
  return {
    state: toState(parsed.state),
    ...(parsed.intentStatus === undefined
      ? {}
      : { intentStatus: parsed.intentStatus }),
    ...(parsed.expireTs === undefined ? {} : { expireTs: parsed.expireTs }),
    ...(parsed.balanceDollars === undefined
      ? {}
      : { balanceDollars: parsed.balanceDollars }),
  };
};

const ActivateStruct = type({
  intentStatus: string(),
  payoutMethodId: optional(string()),
});

export const parseKalshiActivate = (value: unknown) =>
  create(value, ActivateStruct);
