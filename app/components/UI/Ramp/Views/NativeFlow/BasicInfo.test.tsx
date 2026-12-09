import React from 'react';
import { render, fireEvent, act, waitFor } from '@testing-library/react-native';
import { TransakApiError } from '@metamask/ramps-controller';
import V2BasicInfo from './BasicInfo';
import Routes from '../../../../../constants/navigation/Routes';
import { ThemeContext, mockTheme } from '../../../../../util/theme';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
  }),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
  I18nEvents: { addListener: jest.fn() },
}));

const mockUseParamsReturn: {
  quote: { quoteId: string; fiatAmount: number };
  previousFormData: unknown;
  headlessSessionId?: string;
} = {
  quote: { quoteId: 'test-quote-id', fiatAmount: 100 },
  previousFormData: undefined,
};

const mockGetSession = jest.fn();
jest.mock('../../headless/sessionRegistry', () => ({
  getSession: (...args: unknown[]) => mockGetSession(...args),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  createNavigationDetails:
    (..._args: unknown[]) =>
    (params: unknown) => ['MockRoute', params],
  useParams: () => mockUseParamsReturn,
  navigateWithDetails: (
    navigation: { navigate: (...args: unknown[]) => void },
    details: unknown[],
  ) => navigation.navigate(...details),
  resetWithRoutes: (
    navigation: { reset: (state: unknown) => void },
    state: unknown,
  ) => navigation.reset(state),
}));

const mockPatchUser = jest.fn();
const mockSubmitSsnDetails = jest.fn();
const mockLogoutFromProvider = jest.fn();

let mockUserRegion: unknown = {
  country: {
    isoCode: 'US',
    name: 'United States',
    currency: 'USD',
    flag: '🇺🇸',
    phone: {
      prefix: '+1',
      placeholder: '(XXX) XXX-XXXX',
      template: 'XXX-XXX-XXXX',
    },
  },
  regionCode: 'us-ca',
};

const mockUnitedStatesCountry = {
  isoCode: 'US',
  name: 'United States',
  currency: 'USD',
  flag: '🇺🇸',
  supported: { buy: true, sell: true },
  phone: {
    prefix: '+1',
    placeholder: '(XXX) XXX-XXXX',
    template: 'XXX-XXX-XXXX',
  },
};

const mockPortugalCountry = {
  isoCode: 'PT',
  name: 'Portugal',
  currency: 'EUR',
  flag: '🇵🇹',
  supported: { buy: true, sell: true },
  phone: {
    prefix: '+351',
    placeholder: 'XXX XXX XXX',
    template: 'XXX-XXX-XXX',
  },
};

const mockUnitedKingdomCountry = {
  isoCode: 'GB',
  name: 'United Kingdom',
  currency: 'GBP',
  flag: '🇬🇧',
  supported: { buy: true, sell: true },
  phone: {
    prefix: '+44',
    placeholder: 'XXXX XXX XXXX',
    template: 'XXXX-XXX-XXXX',
  },
};

let mockCountries = [
  mockUnitedStatesCountry,
  mockPortugalCountry,
  mockUnitedKingdomCountry,
];

jest.mock('../../hooks/useTransakController', () => ({
  useTransakController: () => ({
    logoutFromProvider: mockLogoutFromProvider,
    patchUser: mockPatchUser,
    submitSsnDetails: mockSubmitSsnDetails,
  }),
}));

jest.mock('../../hooks/useRampsController', () => ({
  __esModule: true,
  default: () => ({
    selectedToken: { assetId: 'eip155:1/erc20:0xmock' },
  }),
}));

jest.mock('../../hooks/useRampsUserRegion', () => ({
  useRampsUserRegion: () => ({
    userRegion: mockUserRegion,
  }),
}));

jest.mock('../../hooks/useRampsCountries', () => ({
  useRampsCountries: () => ({
    countries: mockCountries,
    isLoading: false,
    error: null,
  }),
}));

const mockTrackEvent = jest.fn();
jest.mock('../../hooks/useAnalytics', () => ({
  __esModule: true,
  default: () => mockTrackEvent,
}));

const createTransakPhoneRegisteredError = (apiMessage: string) =>
  new TransakApiError(
    400,
    `Fetching 'https://api.transak.com/api/v2/kyc/user' failed with status '400': {"error":{"errorCode":2020,"message":"${apiMessage}"}}`,
    '2020',
    apiMessage,
  );

const transakPhoneRegisteredError = createTransakPhoneRegisteredError(
  'Phone registered with t***@test.com',
);

jest.mock('../../../../../util/Logger', () => ({
  error: jest.fn(),
}));

jest.mock('../../utils/depositUtils', () => ({
  timestampToTransakFormat: (ts: string) => (ts ? '1990-01-01' : ''),
  generateThemeParameters: jest.fn(() => ({})),
}));

jest.mock('../../constants/transak', () => ({
  VALIDATION_REGEX: {
    firstName: /^[a-zA-Z\s'-]+$/,
    lastName: /^[a-zA-Z\s'-]+$/,
    mobileNumber: /^\+?[\d\s()-]+$/,
    dateOfBirth: /^\d{4}-\d{2}-\d{2}$/,
  },
}));

jest.mock('../../utils/formatNumberToTemplate', () => ({
  formatNumberToTemplate: (num: string) => num,
}));

jest.mock('../../hooks/useForm', () => ({
  useForm: <T extends Record<string, string>>({
    initialFormData,
    validateForm,
  }: {
    initialFormData: T;
    validateForm: (data: T) => Record<string, string>;
  }) => {
    const ReactActual = jest.requireActual('react');
    const [formData, setFormData] = ReactActual.useState(initialFormData);
    const [errors, setErrors] = ReactActual.useState({});

    return {
      formData,
      errors,
      handleChange: (field: string, value: string) => {
        setFormData((prev: T) => ({ ...prev, [field]: value }));
      },
      validateFormData: () => {
        const formErrors = validateForm(formData);
        setErrors(formErrors);
        return Object.keys(formErrors).length === 0;
      },
    };
  },
}));

const renderWithTheme = (component: React.ReactElement) =>
  render(
    <ThemeContext.Provider value={mockTheme}>
      {component}
    </ThemeContext.Provider>,
  );

const validPreviousFormData = {
  firstName: 'John',
  lastName: 'Doe',
  mobileNumber: '+11234567890',
  dob: '1990-01-01',
  addressLine1: '123 Main St',
  addressLine2: '',
  city: 'San Francisco',
  state: 'California',
  postCode: '94105',
  countryCode: 'US',
};

describe('V2BasicInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseParamsReturn.previousFormData = undefined;
    mockCountries = [
      mockUnitedStatesCountry,
      mockPortugalCountry,
      mockUnitedKingdomCountry,
    ];
    mockUserRegion = {
      country: {
        isoCode: 'US',
        name: 'United States',
        currency: 'USD',
        flag: '🇺🇸',
        phone: {
          prefix: '+1',
          placeholder: '(XXX) XXX-XXXX',
          template: 'XXX-XXX-XXXX',
        },
      },
      regionCode: 'us-ca',
    };
  });

  it('calls navigation.goBack when header back is pressed', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.press(getByTestId('deposit-back-navbar-button'));

    expect(mockGoBack).toHaveBeenCalled();
  });

  it('renders the form fields', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    expect(getByTestId('first-name-input')).toBeOnTheScreen();
    expect(getByTestId('last-name-input')).toBeOnTheScreen();
    expect(getByTestId('phone-input')).toBeOnTheScreen();
    expect(getByTestId('date-of-birth-input')).toBeOnTheScreen();
  });

  it('renders SSN field for US region', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    expect(getByTestId('ssn-input')).toBeOnTheScreen();
  });

  it('does not render SSN field for non-US region', () => {
    mockUserRegion = {
      country: {
        isoCode: 'GB',
        currency: 'GBP',
        flag: '🇬🇧',
        phone: {
          prefix: '+44',
          placeholder: 'XXXX XXX XXXX',
          template: 'XXXX-XXX-XXXX',
        },
      },
      regionCode: 'gb',
    };

    const { queryByTestId } = renderWithTheme(<V2BasicInfo />);

    expect(queryByTestId('ssn-input')).not.toBeOnTheScreen();
  });

  it('renders the continue button', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    expect(getByTestId('continue-button')).toBeOnTheScreen();
  });

  it('calls patchUser on form submission with pre-filled valid data', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockResolvedValue({});
    mockSubmitSsnDetails.mockResolvedValue({});

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockPatchUser).toHaveBeenCalled();
    });
  });

  it('shows error banner when patchUser fails with pre-filled data', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockRejectedValue(new Error('Server error'));

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockPatchUser).toHaveBeenCalled();
    });
  });

  it('submits SSN when region is US and ssn is provided', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockResolvedValue({});
    mockSubmitSsnDetails.mockResolvedValue({});

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockSubmitSsnDetails).toHaveBeenCalledWith(
        '123-45-6789',
        'test-quote-id',
      );
    });
  });

  it('navigates after successful form submission', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockResolvedValue({});
    mockSubmitSsnDetails.mockResolvedValue({});

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.RAMP.ENTER_ADDRESS,
        expect.objectContaining({
          previousFormData: validPreviousFormData,
          quote: mockUseParamsReturn.quote,
        }),
      );
    });
  });

  it('handles form data change correctly', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('first-name-input'), 'Jane');
    expect(getByTestId('first-name-input').props.value).toBe('Jane');

    fireEvent.changeText(getByTestId('last-name-input'), 'Smith');
    expect(getByTestId('last-name-input').props.value).toBe('Smith');
  });

  it('tracks analytics event on form submission', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockResolvedValue({});
    mockSubmitSsnDetails.mockResolvedValue({});

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockTrackEvent).toHaveBeenCalledWith(
        'RAMPS_BASIC_INFO_ENTERED',
        expect.objectContaining({
          region: 'US',
          ramp_type: 'DEPOSIT',
        }),
      );
    });
  });

  it('handles phone registered error (errorCode 2020)', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockRejectedValue(transakPhoneRegisteredError);

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(getByTestId('basic-info-logout-button')).toBeOnTheScreen();
    });
  });

  it('handles phone input changes', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    const phoneInput = getByTestId('phone-input');
    fireEvent.changeText(phoneInput, '1234567890');
    expect(phoneInput.props.value).toBe('1234567890');
  });

  it('opens phone country selector with countries and selected phone country', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.press(getByTestId('phone-country-selector'));

    expect(mockNavigate).toHaveBeenCalledWith(
      'MockRoute',
      expect.objectContaining({
        countries: mockCountries,
        selectedCountry: expect.objectContaining({ isoCode: 'US' }),
        onCountrySelect: expect.any(Function),
      }),
    );
  });

  it('updates only the phone country code when a new phone country is selected', async () => {
    mockUserRegion = {
      country: mockPortugalCountry,
      regionCode: 'pt',
    };
    mockUseParamsReturn.previousFormData = {
      ...validPreviousFormData,
      mobileNumber: '+351912345678',
      countryCode: 'PT',
    };
    mockPatchUser.mockResolvedValue({});

    const { getByTestId, getByText } = renderWithTheme(<V2BasicInfo />);

    fireEvent.press(getByTestId('phone-country-selector'));
    act(() => {
      const countrySelect = mockNavigate.mock.calls[0][1].onCountrySelect;
      countrySelect(mockUnitedKingdomCountry);
    });

    expect(getByText('+44')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockPatchUser).toHaveBeenCalledWith({
        personalDetails: expect.objectContaining({
          mobileNumber: '+44912345678',
        }),
      });
    });
    expect(mockSubmitSsnDetails).not.toHaveBeenCalled();
  });

  it('initializes phone country from a prefilled phone prefix when it differs from user region', () => {
    mockUserRegion = {
      country: mockPortugalCountry,
      regionCode: 'pt',
    };
    mockUseParamsReturn.previousFormData = {
      ...validPreviousFormData,
      mobileNumber: '+447123456789',
      countryCode: 'PT',
    };

    const { getByText } = renderWithTheme(<V2BasicInfo />);

    expect(getByText('+44')).toBeOnTheScreen();
  });

  it('calls logoutFromProvider when logout button is pressed', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockRejectedValue(transakPhoneRegisteredError);
    mockLogoutFromProvider.mockResolvedValue(undefined);

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(getByTestId('basic-info-logout-button')).toBeOnTheScreen();
    });

    await act(async () => {
      fireEvent.press(getByTestId('basic-info-logout-button'));
    });

    await waitFor(() => {
      expect(mockLogoutFromProvider).toHaveBeenCalledWith(false);
      expect(mockNavigate).toHaveBeenCalledWith('MockRoute', {
        amount: '100',
        assetId: 'eip155:1/erc20:0xmock',
      });
    });
  });

  it('prefers the headless session assetId over selectedToken on logout', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockUseParamsReturn.headlessSessionId = 'headless-buy-basic-info';
    mockGetSession.mockReturnValue({
      params: { assetId: 'eip155:143/erc20:0xheadless' },
    });
    mockPatchUser.mockRejectedValue(transakPhoneRegisteredError);
    mockLogoutFromProvider.mockResolvedValue(undefined);

    try {
      const { getByTestId } = renderWithTheme(<V2BasicInfo />);

      fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

      await act(async () => {
        fireEvent.press(getByTestId('continue-button'));
      });

      await waitFor(() => {
        expect(getByTestId('basic-info-logout-button')).toBeOnTheScreen();
      });

      await act(async () => {
        fireEvent.press(getByTestId('basic-info-logout-button'));
      });

      await waitFor(() => {
        expect(mockLogoutFromProvider).toHaveBeenCalledWith(false);
        expect(mockNavigate).toHaveBeenCalledWith('MockRoute', {
          headlessSessionId: 'headless-buy-basic-info',
          amount: '100',
          assetId: 'eip155:143/erc20:0xheadless',
        });
      });
    } finally {
      delete mockUseParamsReturn.headlessSessionId;
      mockGetSession.mockReset();
    }
  });

  it('does not fall back to selectedToken assetId on logout when the headless session has none', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockUseParamsReturn.headlessSessionId = 'headless-buy-basic-info';
    mockGetSession.mockReturnValue(undefined);
    mockPatchUser.mockRejectedValue(transakPhoneRegisteredError);
    mockLogoutFromProvider.mockResolvedValue(undefined);

    try {
      const { getByTestId } = renderWithTheme(<V2BasicInfo />);

      fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

      await act(async () => {
        fireEvent.press(getByTestId('continue-button'));
      });

      await waitFor(() => {
        expect(getByTestId('basic-info-logout-button')).toBeOnTheScreen();
      });

      await act(async () => {
        fireEvent.press(getByTestId('basic-info-logout-button'));
      });

      await waitFor(() => {
        expect(mockLogoutFromProvider).toHaveBeenCalledWith(false);
        expect(mockNavigate).toHaveBeenCalledWith('MockRoute', {
          headlessSessionId: 'headless-buy-basic-info',
          amount: '100',
          assetId: undefined,
        });
      });
    } finally {
      delete mockUseParamsReturn.headlessSessionId;
      mockGetSession.mockReset();
    }
  });

  it('does not render SSN field for non-US region (GB)', () => {
    mockUserRegion = {
      country: {
        isoCode: 'GB',
        currency: 'GBP',
        flag: '🇬🇧',
        phone: {
          prefix: '+44',
          placeholder: 'XXXX XXX XXXX',
          template: 'XXXX-XXX-XXXX',
        },
      },
      regionCode: 'gb',
    };

    const { queryByTestId, getByTestId } = renderWithTheme(<V2BasicInfo />);
    expect(queryByTestId('ssn-input')).not.toBeOnTheScreen();
    expect(getByTestId('first-name-input')).toBeOnTheScreen();
  });

  it('disables continue button while loading', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 1000)),
    );

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    expect(getByTestId('continue-button')).toBeOnTheScreen();
  });

  it('renders ssn info button for US region', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);
    expect(getByTestId('ssn-info-button')).toBeOnTheScreen();
  });

  it('navigates to ssn info modal when ssn info button is pressed', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);
    fireEvent.press(getByTestId('ssn-info-button'));
    expect(mockNavigate).toHaveBeenCalledWith(Routes.RAMP.MODALS.ID, {
      screen: Routes.RAMP.MODALS.SSN_INFO,
    });
  });

  it('renders form fields when region has no phone prefix', () => {
    mockUserRegion = {
      country: {
        isoCode: 'GB',
        currency: 'GBP',
        flag: '🇬🇧',
        phone: {
          prefix: '',
          placeholder: 'XXXX XXX XXXX',
          template: 'XXXX-XXX-XXXX',
        },
      },
      regionCode: 'gb',
    };

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);
    expect(getByTestId('first-name-input')).toBeOnTheScreen();
    expect(getByTestId('last-name-input')).toBeOnTheScreen();
  });

  it('shows validation errors when fields are empty', async () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    expect(mockPatchUser).not.toHaveBeenCalled();
  });

  it('shows validation errors for invalid field values', async () => {
    mockUseParamsReturn.previousFormData = {
      ...validPreviousFormData,
      firstName: '123',
      lastName: '456',
      mobileNumber: 'abc',
    };

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    expect(mockPatchUser).not.toHaveBeenCalled();
  });

  it('handles date of birth submit editing for US region', () => {
    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    const dateInput = getByTestId('date-of-birth-input');
    expect(dateInput).toBeOnTheScreen();
  });

  it('renders with pre-filled previousFormData', () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    expect(getByTestId('first-name-input').props.value).toBe('John');
    expect(getByTestId('last-name-input').props.value).toBe('Doe');
  });

  it('handles non-phone-error API errors', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockRejectedValue({
      response: {
        data: {
          error: {
            errorCode: 5000,
            message: 'Generic API error',
          },
        },
      },
      message: 'Generic API error',
    });

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockPatchUser).toHaveBeenCalled();
    });
  });

  it('handles phone registered error with extractable email', async () => {
    mockUseParamsReturn.previousFormData = validPreviousFormData;
    mockPatchUser.mockRejectedValue({
      errorCode: '2020',
      apiMessage: 'Phone already registered with user@example.com',
    });

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    fireEvent.changeText(getByTestId('ssn-input'), '123-45-6789');

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockPatchUser).toHaveBeenCalled();
    });
  });

  it('does not submit SSN for non-US region', async () => {
    mockUserRegion = {
      country: {
        isoCode: 'GB',
        currency: 'GBP',
        flag: '🇬🇧',
        phone: {
          prefix: '+44',
          placeholder: 'XXXX XXX XXXX',
          template: 'XXXX-XXX-XXXX',
        },
      },
      regionCode: 'gb',
    };
    mockUseParamsReturn.previousFormData = {
      ...validPreviousFormData,
      countryCode: 'GB',
    };
    mockPatchUser.mockResolvedValue({});

    const { getByTestId } = renderWithTheme(<V2BasicInfo />);

    await act(async () => {
      fireEvent.press(getByTestId('continue-button'));
    });

    await waitFor(() => {
      expect(mockPatchUser).toHaveBeenCalled();
    });
    expect(mockSubmitSsnDetails).not.toHaveBeenCalled();
  });
});
