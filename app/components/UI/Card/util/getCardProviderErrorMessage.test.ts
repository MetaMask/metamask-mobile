import {
  CARD_PROVIDER_ERROR_CODE_OVERRIDES,
  CARD_PROVIDER_ERROR_MESSAGE_KEYS,
  getCardProviderErrorMessage,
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
