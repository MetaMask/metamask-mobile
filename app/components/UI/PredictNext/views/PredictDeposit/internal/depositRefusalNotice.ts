import { strings } from '../../../../../../../locales/i18n';
import {
  signatureRefusal,
  type DepositOutcome,
  type DepositRefusal,
} from '../../../funding';

type RefusedDeposit = Extract<
  DepositOutcome,
  { kind: 'plan_mismatch' | 'signature_unverified' | 'signing_refused' }
>;

/** The same refusal and cancellation state on the deposit screen and status line. */
export function depositRefusalNotice(
  outcome: DepositOutcome | undefined,
):
  | { refusal: DepositRefusal; unpaidDeposit?: RefusedDeposit['unpaidDeposit'] }
  | undefined {
  switch (outcome?.kind) {
    case 'signing_refused':
      return { refusal: outcome.refusal, unpaidDeposit: outcome.unpaidDeposit };
    case 'signature_unverified':
      return {
        refusal: signatureRefusal(outcome.reason),
        unpaidDeposit: outcome.unpaidDeposit,
      };
    case 'plan_mismatch':
      return {
        refusal:
          outcome.reason === 'expiry' ? 'address_expired' : 'plan_mismatch',
        unpaidDeposit: outcome.unpaidDeposit,
      };
    default:
      return undefined;
  }
}

/** Expiry on Home or Portfolio points back to the entry point, not the sheet. */
export function depositRefusalMessage(refusal: DepositRefusal): string {
  return strings(`predict_next.deposit.${refusal}`);
}
