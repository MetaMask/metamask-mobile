import React from 'react';
import ConfirmAddAsset from './ConfirmAddAsset';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import renderWithProvider, {
  DeepPartial,
} from '../../../../../util/test/renderWithProvider';
import {
  act,
  fireEvent,
  userEvent,
  waitFor,
} from '@testing-library/react-native';
import { RootState } from '../../../../../reducers';
import { mockNetworkState } from '../../../../../util/test/network';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { useParams } from '../../../../../util/navigation/navUtils';
import {
  TESTID_BOTTOMSHEETFOOTER_BUTTON,
  TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT,
} from '../../../../../component-library/components/BottomSheets/BottomSheetFooter/BottomSheetFooter.constants';
import Routes from '../../../../../constants/navigation/Routes';
import Logger from '../../../../../util/Logger';
import { strings } from '../../../../../../locales/i18n';
import { ImportTokenViewSelectorsIDs } from '../../ImportAssetView.testIds';
import NotificationManager from '../../../../../core/NotificationManager';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockAddTokenList = jest.fn().mockResolvedValue(undefined);

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
    }),
  };
});

jest.mock('../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(),
  useRoute: jest.fn(),
  createNavigationDetails: jest.fn(),
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

const mockAddNetworkIfMissing = jest.fn().mockResolvedValue(null);

jest.mock(
  '../../../../hooks/useAddNetworkIfMissing/useAddNetworkIfMissing',
  () => ({
    useAddNetworkIfMissingMutation: () => ({
      mutateAsync: mockAddNetworkIfMissing,
    }),
  }),
);

const mockLoggerError = Logger.error as jest.Mock;

const DEFAULT_ASSET = {
  address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
  symbol: 'USDT',
  name: 'Tether USD',
  image: 'https://example.com/usdt.png',
  decimals: 18,
  chainId: '0x1',
};

const mockInitialState: DeepPartial<RootState> = {
  settings: {},
  engine: {
    backgroundState: {
      ...backgroundState,
      NetworkController: {
        ...mockNetworkState({
          chainId: CHAIN_IDS.MAINNET,
          id: 'mainnet',
          nickname: 'Mainnet',
          ticker: 'ETH',
        }),
      },
    },
  },
};

const setupParams = (
  overrides: Partial<{
    selectedAsset: Record<string, unknown>[];
    addTokenList: jest.Mock;
  }> = {},
) => {
  (useParams as jest.Mock).mockReturnValue({
    selectedAsset: [DEFAULT_ASSET],
    addTokenList: mockAddTokenList,
    ...overrides,
  });
};

describe('ConfirmAddAsset', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAddNetworkIfMissing.mockResolvedValue(null);
    setupParams();
  });

  it('displays asset name and symbol', () => {
    const { getByText } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    expect(getByText('Tether USD')).toBeOnTheScreen();
    expect(getByText('USDT')).toBeOnTheScreen();
  });

  it('renders multiple assets', () => {
    const secondAsset = {
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      symbol: 'USDC',
      name: 'USD Coin',
      image: 'https://example.com/usdc.png',
      decimals: 6,
      chainId: '0x1',
    };

    setupParams({ selectedAsset: [DEFAULT_ASSET, secondAsset] });

    const { getByText } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    expect(getByText('Tether USD')).toBeOnTheScreen();
    expect(getByText('USDT')).toBeOnTheScreen();
    expect(getByText('USD Coin')).toBeOnTheScreen();
    expect(getByText('USDC')).toBeOnTheScreen();
  });

  it('calls goBack when HeaderStandard back button is pressed', async () => {
    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    await userEvent.press(getByTestId('button-icon'));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('calls goBack when back button is pressed', async () => {
    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    const backButton = getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON);
    await userEvent.press(backButton);

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('adds missing networks then imports tokens when import button is pressed', async () => {
    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    const importButton = getByTestId(
      TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT,
    );
    await userEvent.press(importButton);

    expect(mockAddNetworkIfMissing).toHaveBeenCalledTimes(1);
    expect(mockAddNetworkIfMissing).toHaveBeenCalledWith('0x1');
    expect(mockAddTokenList).toHaveBeenCalledTimes(1);
    expect(mockAddNetworkIfMissing.mock.invocationCallOrder[0]).toBeLessThan(
      mockAddTokenList.mock.invocationCallOrder[0],
    );
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.WALLET.TOKENS_FULL_VIEW,
      undefined,
      { pop: true },
    );
  });

  it('adds a missing network once per unique chain when importing multiple tokens', async () => {
    const sameChainAsset = {
      ...DEFAULT_ASSET,
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      symbol: 'USDC',
      name: 'USD Coin',
    };
    const otherChainAsset = {
      ...DEFAULT_ASSET,
      address: '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7',
      symbol: 'WAVAX',
      name: 'Wrapped AVAX',
      chainId: '0xa86a',
    };
    setupParams({
      selectedAsset: [DEFAULT_ASSET, sameChainAsset, otherChainAsset],
    });

    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    await userEvent.press(
      getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT),
    );

    expect(mockAddNetworkIfMissing).toHaveBeenCalledTimes(2);
    expect(mockAddNetworkIfMissing).toHaveBeenNthCalledWith(1, '0x1');
    expect(mockAddNetworkIfMissing).toHaveBeenNthCalledWith(2, '0xa86a');
    expect(mockAddTokenList).toHaveBeenCalledTimes(1);
  });

  it('does not import tokens when adding a missing network fails', async () => {
    mockAddNetworkIfMissing.mockRejectedValueOnce(
      new Error('Failed to add network'),
    );

    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    fireEvent.press(getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT));

    await waitFor(() => {
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.any(Error),
        'ConfirmAddAsset: failed to import tokens',
      );
    });

    expect(mockAddTokenList).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.WALLET.TOKENS_FULL_VIEW,
    );
    expect(
      getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT),
    ).toBeEnabled();
  });

  it('shows loading feedback and prevents duplicate import presses', async () => {
    let resolveImport: () => void = jest.fn();
    const pendingImport = new Promise<void>((resolve) => {
      resolveImport = resolve;
    });
    const addTokenList = jest.fn(() => pendingImport);
    setupParams({ addTokenList });

    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    fireEvent.press(getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT));

    await waitFor(() => {
      expect(addTokenList).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(
        getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT),
      ).toBeDisabled();
      expect(getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON)).toBeDisabled();
    });

    fireEvent.press(getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT));
    expect(addTokenList).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveImport();
      await pendingImport;
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.WALLET.TOKENS_FULL_VIEW,
        undefined,
        { pop: true },
      );
    });
  });

  it('resets loading state and logs when import fails', async () => {
    const addTokenList = jest
      .fn()
      .mockRejectedValue(new Error('Import failed'));
    setupParams({ addTokenList });

    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    fireEvent.press(getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT));

    await waitFor(() => {
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.any(Error),
        'ConfirmAddAsset: failed to import tokens',
      );
    });

    expect(
      getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT),
    ).toBeEnabled();
    expect(getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON)).toBeEnabled();
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.WALLET.TOKENS_FULL_VIEW,
      undefined,
      { pop: true },
    );
    expect(NotificationManager.showSimpleNotification).not.toHaveBeenCalled();
  });

  it('shows the single-token toast after navigation starts', async () => {
    mockAddTokenList.mockResolvedValue({ importedCount: 1 });

    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    await userEvent.press(
      getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT),
    );

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.WALLET.TOKENS_FULL_VIEW,
        undefined,
        { pop: true },
      );
    });

    expect(NotificationManager.showSimpleNotification).toHaveBeenCalledWith({
      status: 'import_success',
      duration: 5000,
      title: strings('wallet.token_toast.token_imported_title'),
      description: strings('wallet.token_toast.token_imported_desc_1'),
    });
    expect(mockNavigate.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(NotificationManager.showSimpleNotification).mock
        .invocationCallOrder[0],
    );
  });

  it('shows the multi-token toast after navigation starts', async () => {
    mockAddTokenList.mockResolvedValue({ importedCount: 3 });

    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    await userEvent.press(
      getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON_SUBSEQUENT),
    );

    await waitFor(() => {
      expect(NotificationManager.showSimpleNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          description: strings(
            'wallet.token_toast.tokens_import_success_multiple',
            { tokensNumber: 3 },
          ),
        }),
      );
    });
    expect(mockNavigate.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(NotificationManager.showSimpleNotification).mock
        .invocationCallOrder[0],
    );
  });

  it('renders without crashing when asset has no image', () => {
    const assetWithoutImage = {
      address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      symbol: 'USDT',
      name: 'Tether USD',
      decimals: 18,
      chainId: '0x1',
    };

    setupParams({ selectedAsset: [assetWithoutImage] });

    const { getByText } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    expect(getByText('Tether USD')).toBeOnTheScreen();
    expect(getByText('USDT')).toBeOnTheScreen();
  });

  it('renders HeaderStandard with the add asset title', () => {
    const { getByText } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    expect(getByText(strings('add_asset.title'))).toBeOnTheScreen();
  });

  it('renders SafeAreaView with left, right, and bottom edges only', () => {
    const { getByTestId } = renderWithProvider(<ConfirmAddAsset />, {
      state: mockInitialState,
    });

    expect(
      getByTestId(ImportTokenViewSelectorsIDs.ADD_CONFIRM_CUSTOM_ASSET).props
        .edges,
    ).toEqual(['left', 'right', 'bottom']);
  });
});
