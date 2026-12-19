import { AccessibilityInfo } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { strings } from '../../../../../locales/i18n';
import type { PredictDepositOperation } from '../types';

/** The reference support asks for: the review's own, else the operation ID. */
export const getSupportReference = (
  deposit: PredictDepositOperation,
): string =>
  deposit.next?.kind === 'review'
    ? deposit.next.supportReference
    : deposit.operationId;

/** Copies a support reference and announces it, since a copy shows no other feedback. */
export const copySupportReference = (reference: string): void => {
  Clipboard.setString(reference);
  AccessibilityInfo.announceForAccessibility(
    strings('predict_next.deposit.status.reference_copied'),
  );
};
