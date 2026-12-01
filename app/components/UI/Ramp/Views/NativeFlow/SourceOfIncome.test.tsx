import React from 'react';
import { render, waitFor, fireEvent, act } from '@testing-library/react-native';
import SourceOfIncome from './SourceOfIncome';
import { ThemeContext, mockTheme } from '../../../../../util/theme';
import { buildMicaMetadata } from '../../testUtils/micaKycMocks';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
  }),
}));

const mockStrings = jest.fn((key: string) => key);

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => mockStrings(key),
  I18nEvents: { addListener: jest.fn() },
}));

const mockMetadata = buildMicaMetadata({
  sourceOfFundsTypeOptions: [
    { name: 'Salary payments', value: 'salary_payment' },
    { name: 'Savings', value: 'savings' },
  ],
});

const mockSubmitSourceOfIncome = jest.fn().mockResolvedValue({
  status: 'SUBMITTED',
});

const mockGetKycRequirement = jest.fn();
const mockGetAdditionalRequirements = jest.fn();

jest.mock('../../hooks/useTransakController', () => ({
  useTransakController: () => ({
    submitSourceOfIncome: mockSubmitSourceOfIncome,
    getKycRequirement: mockGetKycRequirement,
    getAdditionalRequirements: mockGetAdditionalRequirements,
  }),
}));

const mockRouteAfterAuthentication = jest.fn();
const mockUseTransakRouting = jest.fn();
const mockLayoutProps = jest.fn();

jest.mock('./MicaKycFormLayout', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
  require('../../testUtils/micaKycMocks').mockMicaKycFormLayout(
    (props: Record<string, unknown>) => mockLayoutProps(props),
  ),
);

jest.mock('../../hooks/useTransakRouting', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
  require('../../testUtils/micaKycMocks').mockTransakRoutingModule(() => ({
    onConfig: mockUseTransakRouting,
    routeAfterAuthentication: mockRouteAfterAuthentication,
  })),
);

const mockUseParamsReturn: {
  quote: { quoteId: string; fiatAmount: number; fiatCurrency?: string };
  quoteId: string;
  metadata: typeof mockMetadata;
  headlessSessionId: string | undefined;
} = {
  quote: { quoteId: 'test-quote-id', fiatAmount: 100, fiatCurrency: 'EUR' },
  quoteId: 'test-quote-id',
  metadata: mockMetadata,
  headlessSessionId: undefined,
};

jest.mock('../../../../../util/navigation/navUtils', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
  require('../../testUtils/micaKycMocks').mockNavUtilsModule(
    () => mockUseParamsReturn,
  ),
);

describe('SourceOfIncome', () => {
  afterEach(() => {
    mockStrings.mockImplementation((key: string) => key);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseParamsReturn.metadata = mockMetadata;
    mockUseParamsReturn.headlessSessionId = undefined;
    mockUseParamsReturn.quote = {
      quoteId: 'test-quote-id',
      fiatAmount: 100,
      fiatCurrency: 'EUR',
    };
    mockSubmitSourceOfIncome.mockResolvedValue({ status: 'SUBMITTED' });
    mockGetKycRequirement.mockResolvedValue(undefined);
    mockGetAdditionalRequirements.mockResolvedValue(undefined);
  });

  const renderScreen = () =>
    render(
      <ThemeContext.Provider value={mockTheme}>
        <SourceOfIncome />
      </ThemeContext.Provider>,
    );

  it('renders the title and subtitle copy', async () => {
    const { getByText } = renderScreen();

    await waitFor(() => {
      expect(getByText('deposit.source_of_income.title')).toBeOnTheScreen();
      expect(getByText('deposit.source_of_income.subtitle')).toBeOnTheScreen();
    });
  });

  it('renders monthly volume dropdown and source of funds only', async () => {
    const { getByTestId, queryByText } = renderScreen();

    await waitFor(() => {
      expect(
        getByTestId('source-of-income-monthly-volume-select'),
      ).toBeOnTheScreen();
      expect(
        getByTestId('source-of-income-source-of-funds-select'),
      ).toBeOnTheScreen();
      expect(
        queryByText('deposit.source_of_income.employment_status_label'),
      ).not.toBeOnTheScreen();
      expect(
        queryByText('deposit.source_of_income.nationality_label'),
      ).not.toBeOnTheScreen();
    });
  });

  it('opens the option selector sheet with the monthly volume ranges', async () => {
    const { getByTestId } = renderScreen();

    fireEvent.press(getByTestId('source-of-income-monthly-volume-select'));

    expect(mockNavigate).toHaveBeenCalledWith(
      'MockRoute',
      expect.objectContaining({
        title: 'deposit.source_of_income.monthly_volume_label',
        options: [
          {
            name: 'deposit.source_of_income.monthly_volume_under_1000',
            value: '1000',
          },
          {
            name: 'deposit.source_of_income.monthly_volume_1000_5000',
            value: '5000',
          },
          {
            name: 'deposit.source_of_income.monthly_volume_5000_10000',
            value: '10000',
          },
          {
            name: 'deposit.source_of_income.monthly_volume_over_10000',
            value: '10001',
          },
        ],
      }),
    );
  });

  it('resolves the monthly volume labels with strings() at render time', () => {
    mockStrings.mockImplementation((key: string) => `localized:${key}`);

    const { getByTestId } = renderScreen();
    fireEvent.press(getByTestId('source-of-income-monthly-volume-select'));

    const params = mockNavigate.mock.lastCall?.[1] as {
      options: { name: string; value: string }[];
    };
    expect(params.options).toEqual([
      {
        name: 'localized:deposit.source_of_income.monthly_volume_under_1000',
        value: '1000',
      },
      {
        name: 'localized:deposit.source_of_income.monthly_volume_1000_5000',
        value: '5000',
      },
      {
        name: 'localized:deposit.source_of_income.monthly_volume_5000_10000',
        value: '10000',
      },
      {
        name: 'localized:deposit.source_of_income.monthly_volume_over_10000',
        value: '10001',
      },
    ]);
  });

  it('opens the option selector sheet with the source of funds options', async () => {
    const { getByTestId } = renderScreen();

    fireEvent.press(getByTestId('source-of-income-source-of-funds-select'));

    expect(mockNavigate).toHaveBeenCalledWith(
      'MockRoute',
      expect.objectContaining({
        title: 'deposit.source_of_income.source_of_funds_label',
        options: mockMetadata.sourceOfFundsTypeOptions,
      }),
    );
  });

  it('does not show the missing fields banner when options are present', () => {
    const { queryByText } = renderScreen();

    expect(
      queryByText('deposit.source_of_income.fields_missing_title'),
    ).not.toBeOnTheScreen();
  });

  it('shows the missing fields banner when source of funds options are absent', () => {
    mockUseParamsReturn.metadata = {
      ...mockMetadata,
      sourceOfFundsTypeOptions: [],
    };

    const { getByText } = renderScreen();

    expect(
      getByText('deposit.source_of_income.fields_missing_title'),
    ).toBeOnTheScreen();
    expect(
      getByText('deposit.source_of_income.source_of_funds_missing_description'),
    ).toBeOnTheScreen();
  });

  it('refetches the form and re-navigates when retrying', async () => {
    mockUseParamsReturn.metadata = {
      ...mockMetadata,
      sourceOfFundsTypeOptions: [],
    };
    const freshMetadata = {
      sourceOfFundsTypeOptions: [{ name: 'Savings', value: 'savings' }],
    };
    mockGetAdditionalRequirements.mockResolvedValue({
      formsRequired: [{ type: 'SOURCE_OF_INCOME', metadata: freshMetadata }],
    });

    const { getByText } = renderScreen();
    fireEvent.press(getByText('deposit.mica.retry_button'));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        'RampSourceOfIncome',
        expect.objectContaining({
          quoteId: 'test-quote-id',
          metadata: freshMetadata,
        }),
      );
    });
  });

  it('shows an error when retrying fails', async () => {
    mockUseParamsReturn.metadata = {
      ...mockMetadata,
      sourceOfFundsTypeOptions: [],
    };
    mockGetAdditionalRequirements.mockRejectedValue(new Error('network down'));

    const { getByText, findByText } = renderScreen();
    fireEvent.press(getByText('deposit.mica.retry_button'));

    expect(await findByText('deposit.mica.errorTitle')).toBeOnTheScreen();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('keeps the retry action available after a failed retry', async () => {
    mockUseParamsReturn.metadata = {
      ...mockMetadata,
      sourceOfFundsTypeOptions: [],
    };
    mockGetAdditionalRequirements.mockRejectedValue(new Error('network down'));

    const { getByText, findByText } = renderScreen();
    fireEvent.press(getByText('deposit.mica.retry_button'));
    await findByText('deposit.mica.errorTitle');

    mockGetAdditionalRequirements.mockClear();
    fireEvent.press(getByText('deposit.mica.retry_button'));

    await waitFor(() => {
      expect(mockGetAdditionalRequirements).toHaveBeenCalledTimes(1);
    });
  });

  it('routes back to the headless host when a headless session is active', () => {
    mockUseParamsReturn.headlessSessionId = 'headless-1';

    renderScreen();

    expect(mockUseTransakRouting).toHaveBeenCalledWith(
      expect.objectContaining({
        baseRoute: 'RampHeadlessHost',
        baseRouteParams: { headlessSessionId: 'headless-1' },
      }),
    );
  });

  it('does not override the base route outside headless flows', () => {
    renderScreen();

    const config = mockUseTransakRouting.mock.calls[0][0];
    expect(config.baseRoute).toBeUndefined();
  });

  const fillAndSubmit = async (
    utils: ReturnType<typeof renderScreen>,
  ): Promise<void> => {
    fireEvent.press(
      utils.getByTestId('source-of-income-monthly-volume-select'),
    );
    let params = mockNavigate.mock.calls[0][1] as {
      onSelect: (value: string) => void;
    };
    act(() => {
      params.onSelect('5000');
    });

    fireEvent.press(
      utils.getByTestId('source-of-income-source-of-funds-select'),
    );
    params = mockNavigate.mock.calls[1][1] as {
      onSelect: (value: string) => void;
    };
    act(() => {
      params.onSelect('savings');
    });
    await act(async () => {
      fireEvent.press(
        utils.getByText('deposit.source_of_income.continue_button'),
      );
    });
  };

  it('submits the selected values and continues the KYC flow', async () => {
    const utils = renderScreen();

    await fillAndSubmit(utils);

    expect(mockSubmitSourceOfIncome).toHaveBeenCalledWith('5000', 'savings');
    expect(mockGetKycRequirement).toHaveBeenCalledWith('test-quote-id');
    expect(mockRouteAfterAuthentication).toHaveBeenCalledWith(
      mockUseParamsReturn.quote,
    );
  });

  it('shows an error and stops when the submission fails', async () => {
    mockSubmitSourceOfIncome.mockResolvedValue({ status: 'FAILED' });
    const utils = renderScreen();

    await fillAndSubmit(utils);

    expect(
      utils.getByText('deposit.mica.sourceOfIncomeSubmitError'),
    ).toBeOnTheScreen();
    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();
  });

  it('shows an error when the submission throws', async () => {
    mockSubmitSourceOfIncome.mockRejectedValue(new Error('boom'));
    const utils = renderScreen();

    await fillAndSubmit(utils);

    expect(utils.getByText('deposit.mica.errorTitle')).toBeOnTheScreen();
    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();
  });

  it('renders the continue button', async () => {
    const { getByText } = renderScreen();

    await waitFor(() => {
      expect(
        getByText('deposit.source_of_income.continue_button'),
      ).toBeOnTheScreen();
    });
  });

  it('shows the missing fields banner when the metadata has no source of funds options', () => {
    mockUseParamsReturn.metadata = {
      ...mockMetadata,
      sourceOfFundsTypeOptions: undefined as never,
    };

    const { getByText } = renderScreen();

    expect(
      getByText('deposit.source_of_income.fields_missing_title'),
    ).toBeOnTheScreen();
  });

  describe('input validation', () => {
    const selectSourceOfFunds = (
      utils: ReturnType<typeof renderScreen>,
    ): void => {
      fireEvent.press(
        utils.getByTestId('source-of-income-source-of-funds-select'),
      );
      const params = mockNavigate.mock.lastCall?.[1] as {
        onSelect: (value: string) => void;
      };
      act(() => {
        params.onSelect('savings');
      });
    };

    const selectMonthlyVolume = (
      utils: ReturnType<typeof renderScreen>,
      value: string,
    ): void => {
      fireEvent.press(
        utils.getByTestId('source-of-income-monthly-volume-select'),
      );
      const params = mockNavigate.mock.lastCall?.[1] as {
        onSelect: (value: string) => void;
      };
      act(() => {
        params.onSelect(value);
      });
    };

    it('requires a monthly volume when the handler runs without one selected', async () => {
      const utils = renderScreen();

      await act(async () => {
        await mockLayoutProps.mock.lastCall?.[0].onSubmit();
      });

      expect(
        utils.getByText('deposit.mica.monthlyVolumeRequired'),
      ).toBeOnTheScreen();
      expect(mockSubmitSourceOfIncome).not.toHaveBeenCalled();
    });

    it('requires a source of funds when the handler runs without one selected', async () => {
      const utils = renderScreen();
      selectMonthlyVolume(utils, '5000');

      await act(async () => {
        await mockLayoutProps.mock.lastCall?.[0].onSubmit();
      });

      expect(
        utils.getByText('deposit.mica.sourceOfFundsRequired'),
      ).toBeOnTheScreen();
      expect(mockSubmitSourceOfIncome).not.toHaveBeenCalled();
      expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();
    });

    it('clears a previous validation error when the form is submitted again', async () => {
      const utils = renderScreen();
      await act(async () => {
        await mockLayoutProps.mock.lastCall?.[0].onSubmit();
      });

      await waitFor(() => {
        expect(
          utils.getByText('deposit.mica.monthlyVolumeRequired'),
        ).toBeOnTheScreen();
      });

      selectMonthlyVolume(utils, '1000');
      selectSourceOfFunds(utils);
      await act(async () => {
        fireEvent.press(
          utils.getByText('deposit.source_of_income.continue_button'),
        );
      });

      await waitFor(() => {
        expect(
          utils.queryByText('deposit.mica.monthlyVolumeRequired'),
        ).not.toBeOnTheScreen();
      });
      expect(mockSubmitSourceOfIncome).toHaveBeenCalledWith('1000', 'savings');
    });

    it('submits with "1000" for under €1,000 range', async () => {
      const utils = renderScreen();
      selectMonthlyVolume(utils, '1000');
      selectSourceOfFunds(utils);
      await act(async () => {
        fireEvent.press(
          utils.getByText('deposit.source_of_income.continue_button'),
        );
      });
      expect(mockSubmitSourceOfIncome).toHaveBeenCalledWith('1000', 'savings');
    });

    it('submits with "5000" for €1,000 – €5,000 range', async () => {
      const utils = renderScreen();
      selectMonthlyVolume(utils, '5000');
      selectSourceOfFunds(utils);
      await act(async () => {
        fireEvent.press(
          utils.getByText('deposit.source_of_income.continue_button'),
        );
      });
      expect(mockSubmitSourceOfIncome).toHaveBeenCalledWith('5000', 'savings');
    });

    it('submits with "10000" for €5,000 – €10,000 range', async () => {
      const utils = renderScreen();
      selectMonthlyVolume(utils, '10000');
      selectSourceOfFunds(utils);
      await act(async () => {
        fireEvent.press(
          utils.getByText('deposit.source_of_income.continue_button'),
        );
      });
      expect(mockSubmitSourceOfIncome).toHaveBeenCalledWith('10000', 'savings');
    });

    it('submits with "10001" for over €10,000 range', async () => {
      const utils = renderScreen();
      selectMonthlyVolume(utils, '10001');
      selectSourceOfFunds(utils);
      await act(async () => {
        fireEvent.press(
          utils.getByText('deposit.source_of_income.continue_button'),
        );
      });
      expect(mockSubmitSourceOfIncome).toHaveBeenCalledWith('10001', 'savings');
    });
  });
});
