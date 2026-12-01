import {
  CARD_PROVIDER_ERROR_CODE_OVERRIDES,
  CARD_PROVIDER_ERROR_MESSAGE_KEYS,
  getCardProviderErrorMessage,
  getCardSignInErrorReason,
  isUnexpectedCardSignInError,
} from './getCardProviderErrorMessage';
import {
  CardProviderError,
  CardProviderErrorCode,
} from '../../../../core/Engine/controllers/card-controller/provider-types';
import { strings } from '../../../../../locales/i18n';

jest.mock('../../../../../locales/i18n', () => ({
  strings: jest.fn(),
}));

const mockStrings = strings as jest.MockedFunction<typeof strings>;

const RAW_MESSAGE = 'RAW_BACKEND_MESSAGE';
const RAW_CODE = 'SOME_ERROR_CODE';

describe('getCardProviderErrorMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStrings.mockImplementation((key: string) => `mocked_${key}`);
  });

  it.each(Object.values(CardProviderErrorCode))(
    'returns the mapped message for %s and hides the raw error',
    (code) => {
      const error = new CardProviderError(code, RAW_MESSAGE, 400, RAW_CODE);
      const expectedKey = CARD_PROVIDER_ERROR_MESSAGE_KEYS[code];

      const result = getCardProviderErrorMessage(error);

      expect(mockStrings).toHaveBeenCalledWith(expectedKey);
      expect(result).toBe(`mocked_${expectedKey}`);
      expect(result).not.toContain(RAW_MESSAGE);
      expect(result).not.toContain(RAW_CODE);
    },
  );

  it.each(Object.entries(CARD_PROVIDER_ERROR_CODE_OVERRIDES))(
    'uses the %s override instead of the code message',
    (errorCode, expectedKey) => {
      const error = new CardProviderError(
        CardProviderErrorCode.AuthRestartRequired,
        RAW_MESSAGE,
        403,
        errorCode,
      );

      const result = getCardProviderErrorMessage(error);

      expect(result).toBe(`mocked_${expectedKey}`);
      expect(result).not.toContain(RAW_MESSAGE);
      expect(result).not.toContain(errorCode);
    },
  );

  it('returns the rate-limited message for a 429 response', () => {
    const error = new CardProviderError(
      CardProviderErrorCode.Unknown,
      RAW_MESSAGE,
      429,
      RAW_CODE,
    );

    const result = getCardProviderErrorMessage(error);

    expect(result).toBe('mocked_card.card_authentication.errors.rate_limited');
    expect(result).not.toContain(RAW_MESSAGE);
    expect(result).not.toContain(RAW_CODE);
  });

  it.each([new Error(RAW_MESSAGE), null, undefined, 'boom'])(
    'returns the unknown message for a non-provider error',
    (error) => {
      const result = getCardProviderErrorMessage(error);

      expect(result).toBe(
        'mocked_card.card_authentication.errors.unknown_error',
      );
      expect(result).not.toContain(RAW_MESSAGE);
    },
  );
});

describe('getCardSignInErrorReason', () => {
  it('reports the provider code without the raw message', () => {
    const error = new CardProviderError(
      CardProviderErrorCode.ServerError,
      RAW_MESSAGE,
      500,
      RAW_CODE,
    );

    expect(getCardSignInErrorReason(error)).toEqual({
      error_code: CardProviderErrorCode.ServerError,
      provider_error_code: RAW_CODE,
      status_code: 500,
    });
  });

  it('reports a non-provider failure without a status', () => {
    expect(getCardSignInErrorReason(new Error(RAW_MESSAGE))).toEqual({
      error_code: 'non_provider_error',
      provider_error_code: null,
      status_code: null,
    });
  });
});

describe('isUnexpectedCardSignInError', () => {
  it.each([
    CardProviderErrorCode.Unknown,
    CardProviderErrorCode.ServerError,
    CardProviderErrorCode.InvalidRequest,
    CardProviderErrorCode.Conflict,
    CardProviderErrorCode.Forbidden,
  ])('reports %s', (code) => {
    expect(
      isUnexpectedCardSignInError(new CardProviderError(code, RAW_MESSAGE)),
    ).toBe(true);
  });

  it.each([
    CardProviderErrorCode.InvalidCredentials,
    CardProviderErrorCode.InvalidOtp,
    CardProviderErrorCode.AccountDisabled,
    CardProviderErrorCode.Network,
    CardProviderErrorCode.Timeout,
    CardProviderErrorCode.NotFound,
    CardProviderErrorCode.NoCard,
    CardProviderErrorCode.MfaDestinationMismatch,
    CardProviderErrorCode.AuthRestartRequired,
  ])('skips %s', (code) => {
    expect(
      isUnexpectedCardSignInError(new CardProviderError(code, RAW_MESSAGE)),
    ).toBe(false);
  });

  it('reports errors that are not provider errors', () => {
    expect(isUnexpectedCardSignInError(new Error(RAW_MESSAGE))).toBe(true);
  });
});
