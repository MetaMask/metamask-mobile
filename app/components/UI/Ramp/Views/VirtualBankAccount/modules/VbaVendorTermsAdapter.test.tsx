import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import VbaVendorTermsAdapter from './VbaVendorTermsAdapter';
import { CreateVirtualBankAccountSelectorsIDs } from '../CreateVirtualBankAccount.testIds';
import { useKycDisclaimers } from '../hooks/useKycDisclaimers';
import { useVbaArrivalTime } from '../hooks/useVbaArrivalTime';
import useMoneyVaultApy from '../../../../Money/hooks/useMoneyVaultApy';

const mockAdvance = jest.fn();
const mockAcceptDisclaimers = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: (): { goBack: jest.Mock } => ({ goBack: jest.fn() }),
}));

jest.mock('../hooks/useVbaOnboardingRouting', () => ({
  useOpenVbaOnboarding: (): typeof mockAdvance => mockAdvance,
}));

jest.mock('../../../../../../core/Engine', () => ({
  context: {
    KycService: {
      fetchIdosEnclaveJwks: jest.fn().mockResolvedValue(undefined),
      fetchIdosRelayJwks: jest.fn().mockResolvedValue(undefined),
    },
    KycController: {
      ensureLocalUserSecret: jest.fn().mockResolvedValue(undefined),
    },
  },
}));

jest.mock('../../../../../../util/Logger', () => ({
  error: jest.fn(),
}));

jest.mock('../vbaAnalytics', () => ({
  ...jest.requireActual('../vbaAnalytics'),
  trackVbaEvent: jest.fn(),
}));

jest.mock('../hooks/useKycDisclaimers');
jest.mock('../hooks/useVbaArrivalTime');
jest.mock('../../../../Money/hooks/useMoneyVaultApy', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../../../../../hooks/useScreenPerformance');

const mockUseKycDisclaimers = jest.mocked(useKycDisclaimers);
const mockUseVbaArrivalTime = jest.mocked(useVbaArrivalTime);
const mockUseMoneyVaultApy = jest.mocked(useMoneyVaultApy);

describe('VbaVendorTermsAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseKycDisclaimers.mockReturnValue({
      disclaimers: [
        {
          id: 'd-1',
          url: 'https://moonpay.example/terms',
          display_name: 'Terms and Conditions',
        },
      ],
      isLoading: false,
      isAccepting: false,
      error: null,
      acceptDisclaimers: mockAcceptDisclaimers,
      retry: jest.fn(),
    });
    mockUseVbaArrivalTime.mockReturnValue({
      arrivalTitle: 'Arrives in a few business days',
    });
    mockUseMoneyVaultApy.mockReturnValue({
      apyPercent: 4.2,
    } as unknown as ReturnType<typeof useMoneyVaultApy>);
    mockAdvance.mockResolvedValue(undefined);
  });

  it('marks the splash seen before advancing when Get account details succeeds', async () => {
    mockAcceptDisclaimers.mockResolvedValue(true);
    const { getByTestId, store } = renderWithProvider(
      <VbaVendorTermsAdapter />,
    );
    let seenWhenAdvancing: boolean | undefined;
    mockAdvance.mockImplementation(async () => {
      seenWhenAdvancing = store.getState().user.vbaSplashSeen;
    });
    expect(store.getState().user.vbaSplashSeen).toBe(false);

    fireEvent.press(
      getByTestId(
        CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
      ),
    );

    await waitFor(() => expect(mockAdvance).toHaveBeenCalledTimes(1));
    expect(seenWhenAdvancing).toBe(true);
    expect(store.getState().user.vbaSplashSeen).toBe(true);
  });

  it('leaves the splash unseen when vendor terms are not saved', async () => {
    mockAcceptDisclaimers.mockResolvedValue(false);
    const { getByTestId, store } = renderWithProvider(
      <VbaVendorTermsAdapter />,
    );

    fireEvent.press(
      getByTestId(
        CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
      ),
    );

    await waitFor(() => expect(mockAcceptDisclaimers).toHaveBeenCalledTimes(1));
    expect(mockAdvance).not.toHaveBeenCalled();
    expect(store.getState().user.vbaSplashSeen).toBe(false);
  });
});
