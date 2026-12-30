import { WithdrawalAccountError } from '@metamask/ramps-controller';
import { strings } from '../../../../../../locales/i18n';
import {
  EMPTY_US_BANK_ACCOUNT_FORM,
  getUsBankAccountSaveError,
  toUsBankAccountDetails,
  US_STATE_OPTIONS,
  validateUsBankAccountForm,
  type UsBankAccountForm,
} from './usBankAccountForm';

const validForm: UsBankAccountForm = {
  holderName: 'Jane Doe',
  street: '2 Main St',
  city: 'Oakland',
  state: 'CA',
  postalCode: '94607',
  routingNumber: '026009593',
  accountNumber: '4430087390',
  bankName: 'Bank of America',
  nickname: '',
};

describe('validateUsBankAccountForm', () => {
  it('accepts a complete form without a nickname', () => {
    expect(validateUsBankAccountForm(validForm)).toStrictEqual({});
  });

  it('reports every field except the nickname on an empty form', () => {
    const { nickname: _nickname, ...required } = EMPTY_US_BANK_ACCOUNT_FORM;

    const errors = validateUsBankAccountForm(EMPTY_US_BANK_ACCOUNT_FORM);

    expect(Object.keys(errors).sort()).toStrictEqual(
      Object.keys(required).sort(),
    );
  });

  it.each([
    ['holderName', 'Jane'],
    ['street', '   '],
    ['postalCode', '9460'],
    ['routingNumber', '02600959'],
    ['routingNumber', '0260095931'],
    ['accountNumber', '123'],
    ['accountNumber', '123456789012345678'],
  ] as const)('refuses %s "%s"', (field, value) => {
    const errors = validateUsBankAccountForm({ ...validForm, [field]: value });

    expect(errors).toStrictEqual({
      [field]: strings(`bank_withdraw.add_us_account.errors.${field}`),
    });
  });

  it.each([
    ['postalCode', '94607-1234'],
    ['routingNumber', '026-009-593'],
    ['accountNumber', '4430 0873 90'],
  ] as const)('accepts %s "%s"', (field, value) => {
    expect(
      validateUsBankAccountForm({ ...validForm, [field]: value }),
    ).toStrictEqual({});
  });
});

describe('US_STATE_OPTIONS', () => {
  it('lists the District of Columbia between Delaware and Florida', () => {
    const codes = US_STATE_OPTIONS.map(({ value }) => value);

    const index = codes.indexOf('DC');

    expect(codes.slice(index - 1, index + 2)).toStrictEqual(['DE', 'DC', 'FL']);
  });
});

describe('toUsBankAccountDetails', () => {
  it('splits the holder name before the last word and trims the values', () => {
    const details = toUsBankAccountDetails(
      {
        ...validForm,
        holderName: '  Maria  da Silva ',
        city: ' Oakland ',
        nickname: ' Mom ',
      },
      'someone_else',
    );

    expect(details).toStrictEqual({
      holder: {
        type: 'Individual',
        givenName: 'Maria da',
        familyName: 'Silva',
      },
      bankName: 'Bank of America',
      routingNumber: '026009593',
      accountNumber: '4430087390',
      address: {
        street: '2 Main St',
        city: 'Oakland',
        state: 'CA',
        postalCode: '94607',
      },
      isThirdParty: true,
      label: 'Mom',
    });
  });

  it.each([
    ['94607', '94607'],
    ['94607-1234', '94607-1234'],
    ['94607 1234', '94607-1234'],
    ['946071234', '94607-1234'],
  ])('sends the ZIP code "%s" as "%s"', (postalCode, expected) => {
    const details = toUsBankAccountDetails({ ...validForm, postalCode }, 'own');

    expect(details.address.postalCode).toBe(expected);
  });

  it('leaves the label out of an own account without a nickname', () => {
    const details = toUsBankAccountDetails(validForm, 'own');

    expect(details.isThirdParty).toBe(false);
    expect(details).not.toHaveProperty('label');
  });
});

describe('getUsBankAccountSaveError', () => {
  it.each([
    ['INVALID_ROUTING_NUMBER', 'routingNumber'],
    ['MISSING_POSTAL_ADDRESS', 'street'],
  ])('puts %s on the %s field', (reason, field) => {
    expect(
      getUsBankAccountSaveError(
        new WithdrawalAccountError('invalid_details', { reason }),
      ),
    ).toStrictEqual({
      field,
      message: strings(`bank_withdraw.add_us_account.refused.${field}`),
    });
  });

  it.each([
    ['invalid_details', 'invalid_details'],
    ['third_party_not_allowed', 'third_party_not_allowed'],
    ['registration_failed', 'not_accepted'],
    ['autoramp_rejected', 'not_accepted'],
    ['limit_reached', 'limit_reached'],
  ] as const)('shows %s above the button', (code, key) => {
    expect(
      getUsBankAccountSaveError(new WithdrawalAccountError(code)),
    ).toStrictEqual({
      message: strings(`bank_withdraw.add_us_account.refused.${key}`),
    });
  });

  it('asks to try again after any other failure', () => {
    expect(getUsBankAccountSaveError(new Error('offline'))).toStrictEqual({
      message: strings('bank_withdraw.add_us_account.refused.unknown'),
    });
  });
});
