import {
  WithdrawalAccountError,
  type UsBankWithdrawalAccountDetails,
} from '@metamask/ramps-controller';
import { strings } from '../../../../../../locales/i18n';
import { US_STATES } from '../../constants';
import type { BankWithdrawRecipient } from './routes';

export const US_STATE_OPTIONS = [
  ...US_STATES,
  { code: 'DC', name: 'District of Columbia' },
]
  .map(({ code, name }) => ({ value: code, name }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const EMPTY_US_BANK_ACCOUNT_FORM = {
  holderName: '',
  street: '',
  city: '',
  state: '',
  postalCode: '',
  routingNumber: '',
  accountNumber: '',
  bankName: '',
  nickname: '',
};

export type UsBankAccountForm = typeof EMPTY_US_BANK_ACCOUNT_FORM;
export type UsBankAccountField = keyof UsBankAccountForm;
type RequiredField = Exclude<UsBankAccountField, 'nickname'>;

const digitsOf = (value: string) => value.replace(/[\s-]/gu, '');

/** Writes a valid ZIP code as 12345 or 12345-6789. */
const toZipCode = (value: string) =>
  digitsOf(value).replace(/^(\d{5})(\d{4})$/u, '$1-$2');

const isFilled = (value: string) => value.trim() !== '';

const RULES: Record<RequiredField, (value: string) => boolean> = {
  // MoonPay takes the first and last name of a person separately.
  holderName: (value) => /\S\s+\S/u.test(value),
  street: isFilled,
  city: isFilled,
  state: isFilled,
  postalCode: (value) => /^\d{5}(\d{4})?$/u.test(digitsOf(value)),
  routingNumber: (value) => /^\d{9}$/u.test(digitsOf(value)),
  accountNumber: (value) => /^\d{4,17}$/u.test(digitsOf(value)),
  bankName: isFilled,
};

/**
 * Checks the form before it is sent. Whether the routing number belongs to a
 * bank is left to MoonPay.
 *
 * @param form - The values as typed.
 * @returns A message for each field that needs a change.
 */
export const validateUsBankAccountForm = (
  form: UsBankAccountForm,
): Partial<Record<UsBankAccountField, string>> =>
  Object.fromEntries(
    (Object.keys(RULES) as RequiredField[])
      .filter((field) => !RULES[field](form[field]))
      .map((field) => [
        field,
        strings(`bank_withdraw.add_us_account.errors.${field}`),
      ]),
  );

/**
 * Turns a valid form into the account to save.
 *
 * @param form - A form without validation errors.
 * @param recipient - Whose account it is.
 * @returns The details for `RampsController.addUsBankWithdrawalAccount`.
 */
export const toUsBankAccountDetails = (
  form: UsBankAccountForm,
  recipient: BankWithdrawRecipient,
): UsBankWithdrawalAccountDetails => {
  const names = form.holderName.trim().split(/\s+/u);
  const nickname = form.nickname.trim();
  return {
    holder: {
      type: 'Individual',
      givenName: names.slice(0, -1).join(' '),
      familyName: names.at(-1) ?? '',
    },
    bankName: form.bankName.trim(),
    routingNumber: digitsOf(form.routingNumber),
    accountNumber: digitsOf(form.accountNumber),
    address: {
      street: form.street.trim(),
      city: form.city.trim(),
      state: form.state,
      postalCode: toZipCode(form.postalCode),
    },
    isThirdParty: recipient === 'someone_else',
    ...(nickname ? { label: nickname } : {}),
  };
};

export interface UsBankAccountSaveError {
  /** The field to show the message on; above the button when absent. */
  field?: UsBankAccountField;
  message: string;
}

/**
 * Reads why the account was not saved.
 *
 * @param error - Thrown by `RampsController.addUsBankWithdrawalAccount`.
 * @returns The message to show, and the field it belongs to.
 */
export const getUsBankAccountSaveError = (
  error: unknown,
): UsBankAccountSaveError => {
  const refused = (key: string) =>
    strings(`bank_withdraw.add_us_account.refused.${key}`);
  if (!(error instanceof WithdrawalAccountError)) {
    return { message: refused('unknown') };
  }
  if (error.reason === 'INVALID_ROUTING_NUMBER') {
    return { field: 'routingNumber', message: refused('routingNumber') };
  }
  if (error.reason === 'MISSING_POSTAL_ADDRESS') {
    return { field: 'street', message: refused('street') };
  }
  switch (error.code) {
    case 'registration_failed':
    case 'autoramp_rejected':
      return { message: refused('not_accepted') };
    default:
      return { message: refused(error.code) };
  }
};
