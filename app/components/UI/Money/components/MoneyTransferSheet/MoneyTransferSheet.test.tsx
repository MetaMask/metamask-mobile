import React from 'react';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import BigNumber from 'bignumber.js';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import MoneyTransferSheet from './MoneyTransferSheet';
import Routes from '../../../../../constants/navigation/Routes';
import { MoneyTransferSheetTestIds } from './MoneyTransferSheet.testIds';
import { strings } from '../../../../../../locales/i18n';
import { useMoneyAccountWithdrawal } from '../../hooks/useMoneyAccount';
import useMoneyAccountBalance from '../../hooks/useMoneyAccountBalance';
import { useMoneyPerpsDeposit } from '../../../../Views/confirmations/hooks/pay/useMoneyPerpsDeposit';
import { useMoneyPredictDeposit } from '../../../../Views/confirmations/hooks/pay/useMoneyPredictDeposit';
import { selectPerpsEligibility } from '../../../Perps/selectors/perpsController';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import {
  BOTTOM_SHEET_NAMES,
  COMPONENT_NAMES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { selectMoneyAccountAccessBlockReason } from '../../selectors/visibility';
import {
  navigateToBankWithdraw,
  resolveBankWithdrawDestination,
  selectBankWithdrawEntryVisibility,
} from '../../../Ramp/Views/BankWithdraw/bankWithdrawEntry';

jest.mock('../../../Ramp/Views/BankWithdraw/bankWithdrawEntry', () => ({
  selectBankWithdrawEntryVisibility: jest.fn(() => 'coming-soon'),
  navigateToBankWithdraw: jest.fn(),
  resolveBankWithdrawDestination: jest.fn(async () => ({
    to: 'accounts',
    recipient: 'own',
  })),
}));

const mockTrackBottomSheetViewed = jest.fn();
const mockTrackSurfaceClicked = jest.fn();

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

jest.mock('../../../../../selectors/transactionController', () => ({
  ...jest.requireActual('../../../../../selectors/transactionController'),
  selectHasUnapprovedTransactions: jest.fn(() => false),
}));

jest.mock('../../../../../selectors/preferencesController', () => ({
  ...jest.requireActual('../../../../../selectors/preferencesController'),
  selectPrivacyMode: jest.fn(() => false),
}));

jest.mock('../../selectors/visibility', () => ({
  ...jest.requireActual('../../selectors/visibility'),
  selectMoneyAccountAccessBlockReason: jest.fn(),
}));

const mockInitiateWithdrawal = jest.fn().mockResolvedValue(undefined);
const mockInitiatePerpsDeposit = jest.fn().mockResolvedValue(undefined);
const mockInitiatePredictDeposit = jest.fn().mockResolvedValue(undefined);
const mockOnCloseBottomSheet = jest.fn((cb?: () => void) => cb?.());
const mockGoBack = jest.fn();
const mockNavigate = jest.fn();

// Default: liquid balance unavailable (row is hidden).
const mockUseMoneyAccountBalance =
  useMoneyAccountBalance as unknown as jest.Mock;
mockUseMoneyAccountBalance.mockReturnValue({
  liquidMusd: undefined,
  withdrawableMusd: undefined,
  isBalanceLoading: false,
  isBalanceFetchError: false,
});

jest.mock('../../hooks/useMoneyAccount', () => ({
  useMoneyAccountWithdrawal: jest.fn(),
  useMoneyAccountDeposit: jest.fn(),
}));

jest.mock('../../hooks/useMoneyAccountBalance', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock(
  '../../../../Views/confirmations/hooks/pay/useMoneyPerpsDeposit',
  () => ({
    useMoneyPerpsDeposit: jest.fn(),
  }),
);

jest.mock(
  '../../../../Views/confirmations/hooks/pay/useMoneyPredictDeposit',
  () => ({
    useMoneyPredictDeposit: jest.fn(),
  }),
);

jest.mock('../../../Perps/selectors/perpsController', () => ({
  selectPerpsEligibility: jest.fn(() => true),
}));

let mockIsPredictEligible = true;
let mockIsPredictDepositAvailable = true;
jest.mock('../../../PredictNext', () => ({
  usePredictLegacyDepositEligibility: () => mockIsPredictEligible,
  usePredictLegacyDeposit: () => ({
    isAvailable: mockIsPredictDepositAvailable,
    isAvailableNow: () => mockIsPredictDepositAvailable,
  }),
}));

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: mockNavigate,
    }),
  };
});

let mockDismissSheet: (() => void) | undefined;
jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockBottomSheet = forwardRef(
    (
      {
        children,
        testID,
        goBack,
      }: { children: React.ReactNode; testID?: string; goBack?: () => void },
      ref: React.Ref<{ onCloseBottomSheet: (cb?: () => void) => void }>,
    ) => {
      mockDismissSheet = goBack;
      useImperativeHandle(ref, () => ({
        onCloseBottomSheet: mockOnCloseBottomSheet,
        onOpenBottomSheet: jest.fn(),
      }));
      return <View testID={testID}>{children}</View>;
    },
  );
  const MockBottomSheetHeader = ({
    children,
  }: {
    children: React.ReactNode;
  }) => <View>{children}</View>;
  return {
    ...actual,
    BottomSheet: MockBottomSheet,
    BottomSheetHeader: MockBottomSheetHeader,
  };
});

describe('MoneyTransferSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(selectBankWithdrawEntryVisibility)
      .mockReturnValue('coming-soon');
    global.alert = jest.fn();
    mockUseMoneyAccountBalance.mockReturnValue({
      liquidMusd: undefined,
      withdrawableMusd: undefined,
      isBalanceLoading: false,
      isBalanceFetchError: false,
    });
    (useMoneyAccountWithdrawal as jest.Mock).mockReturnValue({
      initiateWithdrawal: mockInitiateWithdrawal,
    });
    (useMoneyPerpsDeposit as jest.Mock).mockReturnValue({
      isEnabled: false,
      initiatePerpsDeposit: mockInitiatePerpsDeposit,
    });
    (useMoneyPredictDeposit as jest.Mock).mockReturnValue({
      isEnabled: false,
      initiatePredictDeposit: mockInitiatePredictDeposit,
    });
    (selectPerpsEligibility as unknown as jest.Mock).mockReturnValue(true);
    mockIsPredictEligible = true;
    mockIsPredictDepositAvailable = true;
    (
      selectMoneyAccountAccessBlockReason as unknown as jest.Mock
    ).mockReturnValue(undefined);
    (useMoneyAnalytics as jest.Mock).mockReturnValue({
      trackBottomSheetViewed: mockTrackBottomSheetViewed,
      trackSurfaceClicked: mockTrackSurfaceClicked,
    });
  });

  describe('Money account availability', () => {
    it('redirects to the feature-unavailable modal when Money is disabled', () => {
      (
        selectMoneyAccountAccessBlockReason as unknown as jest.Mock
      ).mockReturnValue('feature_disabled');

      const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(queryByTestId(MoneyTransferSheetTestIds.CONTAINER)).toBeNull();
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.MODALS.DEEPLINK_MODAL,
        {
          title: strings('money.deeplink_modal.money_account_disabled.title'),
          description: strings(
            'money.deeplink_modal.money_account_disabled.description',
          ),
        },
      );
    });

    it('redirects to the geo-block sheet when Money is geo-ineligible', () => {
      (
        selectMoneyAccountAccessBlockReason as unknown as jest.Mock
      ).mockReturnValue('geo_blocked');

      const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(queryByTestId(MoneyTransferSheetTestIds.CONTAINER)).toBeNull();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.GEO_BLOCK_SHEET,
      });
    });
  });

  it('renders the sheet title', () => {
    const { getByText } = renderWithProvider(<MoneyTransferSheet />);

    expect(
      getByText(strings('money.transfer_sheet.move_title')),
    ).toBeOnTheScreen();
  });

  it('renders all five list items', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyTransferSheet />,
    );

    expect(
      getByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyTransferSheetTestIds.PERPS_ACCOUNT_OPTION),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
    ).toBeOnTheScreen();
  });

  it('renders "Coming soon" for withdraw to bank option', () => {
    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);
    const withdrawOption = getByTestId(
      MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW,
    );
    expect(
      within(withdrawOption).getByText(
        strings('money.add_money_sheet.coming_soon'),
      ),
    ).toBeOnTheScreen();
  });

  describe('withdraw to bank row', () => {
    it('is labelled "Withdraw to bank"', () => {
      const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(
        within(
          getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
        ).getByText(strings('money.transfer_sheet.bank_withdraw')),
      ).toBeOnTheScreen();
    });

    it('stays disabled and does not open the withdrawal while coming soon', () => {
      const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

      fireEvent.press(
        getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
      );

      expect(
        getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
      ).toBeDisabled();
      expect(mockOnCloseBottomSheet).not.toHaveBeenCalled();
      expect(mockTrackSurfaceClicked).not.toHaveBeenCalled();
      expect(resolveBankWithdrawDestination).not.toHaveBeenCalled();
    });

    describe('when enabled', () => {
      beforeEach(() => {
        jest
          .mocked(selectBankWithdrawEntryVisibility)
          .mockReturnValue('enabled');
      });

      it('is enabled without "Coming soon"', () => {
        const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);
        const row = getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW);

        expect(row).toBeEnabled();
        expect(
          within(row).queryByText(strings('money.add_money_sheet.coming_soon')),
        ).not.toBeOnTheScreen();
      });

      it('closes the sheet, then opens the destination', async () => {
        let closeCallback: (() => void) | undefined;
        mockOnCloseBottomSheet.mockImplementationOnce((cb?: () => void) => {
          closeCallback = cb;
        });
        const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

        fireEvent.press(
          getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
        );

        await waitFor(() =>
          expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1),
        );
        expect(navigateToBankWithdraw).not.toHaveBeenCalled();

        closeCallback?.();

        expect(navigateToBankWithdraw).toHaveBeenCalledWith(
          expect.objectContaining({ navigate: mockNavigate }),
          { to: 'accounts', recipient: 'own' },
        );
      });

      it('does not offer the choice when the sheet is dismissed before the load ends', async () => {
        let finishLoad: (destination: { to: 'recipient' }) => void = jest.fn();
        jest.mocked(resolveBankWithdrawDestination).mockImplementationOnce(
          async () =>
            await new Promise((resolve) => {
              finishLoad = resolve;
            }),
        );
        const { getByTestId, getByText } = renderWithProvider(
          <MoneyTransferSheet />,
        );
        fireEvent.press(
          getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
        );

        act(() => mockDismissSheet?.());
        await act(async () => finishLoad({ to: 'recipient' }));

        expect(mockGoBack).toHaveBeenCalledTimes(1);
        expect(
          getByText(strings('money.transfer_sheet.move_title')),
        ).toBeOnTheScreen();
      });

      it('tracks the withdraw to bank click', () => {
        const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

        fireEvent.press(
          getByTestId(MoneyTransferSheetTestIds.WITHDRAW_TO_BANK_ROW),
        );

        expect(mockTrackSurfaceClicked).toHaveBeenCalledWith(
          expect.objectContaining({
            component_name:
              COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_WITHDRAW_TO_BANK,
            redirect_target: SCREEN_NAMES.BANK_WITHDRAW,
          }),
        );
      });
    });
  });

  describe('mUSD rescue send row', () => {
    const setupMoneyBalance = ({
      liquidMusd = '99' as string | undefined,
      withdrawableMusd = '0' as string | undefined,
      isLoading = false,
      isError = false,
    } = {}) => {
      mockUseMoneyAccountBalance.mockReturnValue({
        liquidMusd:
          liquidMusd === undefined ? undefined : new BigNumber(liquidMusd),
        withdrawableMusd:
          withdrawableMusd === undefined
            ? undefined
            : new BigNumber(withdrawableMusd),
        isBalanceLoading: isLoading,
        isBalanceFetchError: isError,
      });
    };

    it('enables the row when liquid mUSD is positive and vmUSD balance is zero', () => {
      setupMoneyBalance();

      const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(
        getByTestId(MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW),
      ).toBeEnabled();
    });

    it('renders the enabled rescue row above disabled transfer options', () => {
      setupMoneyBalance();
      const { SEND_EXTERNAL_ROW, PERPS_ACCOUNT_OPTION, WITHDRAW_TO_BANK_ROW } =
        MoneyTransferSheetTestIds;
      const relevantIds = new Set<string>([
        SEND_EXTERNAL_ROW,
        PERPS_ACCOUNT_OPTION,
        WITHDRAW_TO_BANK_ROW,
      ]);

      const { getAllByTestId, getByTestId } = renderWithProvider(
        <MoneyTransferSheet />,
      );
      const order = getAllByTestId(/^money-transfer-sheet-/)
        .map((row) => row.props.testID)
        .filter((id) => relevantIds.has(id));

      expect(getByTestId(SEND_EXTERNAL_ROW)).toBeEnabled();
      expect(getByTestId(PERPS_ACCOUNT_OPTION)).toBeDisabled();
      expect(order).toEqual([
        SEND_EXTERNAL_ROW,
        PERPS_ACCOUNT_OPTION,
        WITHDRAW_TO_BANK_ROW,
      ]);
    });

    it('hides the row when liquid mUSD is zero', () => {
      setupMoneyBalance({ liquidMusd: '0' });

      const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(
        queryByTestId(MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW),
      ).toBeNull();
    });

    it('hides the row for a vmUSD-only balance (liquid zero)', () => {
      setupMoneyBalance({ liquidMusd: '0', withdrawableMusd: '25' });

      const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(
        queryByTestId(MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW),
      ).toBeNull();
    });

    it('hides the row when vmUSD-backed balance is nonzero', () => {
      setupMoneyBalance({ liquidMusd: '99', withdrawableMusd: '0.01' });

      const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(
        queryByTestId(MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW),
      ).toBeNull();
    });

    it('hides the row while the balance is loading', () => {
      setupMoneyBalance({
        liquidMusd: undefined,
        withdrawableMusd: undefined,
        isLoading: true,
      });

      const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(
        queryByTestId(MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW),
      ).toBeNull();
    });

    it('hides the row on a balance fetch error', () => {
      setupMoneyBalance({
        liquidMusd: undefined,
        withdrawableMusd: undefined,
        isError: true,
      });

      const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

      expect(
        queryByTestId(MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW),
      ).toBeNull();
    });

    it('navigates to the rescue review screen when enabled and pressed', () => {
      setupMoneyBalance();

      const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

      fireEvent.press(getByTestId(MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW));

      expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MUSD_RESCUE_SEND);
    });

    it('tracks the send-external surface click when enabled and pressed', () => {
      setupMoneyBalance();

      const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

      fireEvent.press(getByTestId(MoneyTransferSheetTestIds.SEND_EXTERNAL_ROW));

      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith(
        expect.objectContaining({
          component_name:
            COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_SEND_EXTERNAL,
          redirect_target: SCREEN_NAMES.MONEY_TRANSFER,
        }),
      );
    });
  });

  it('closes the sheet and calls initiateWithdrawal when "Another account" is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    fireEvent.press(
      getByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
    );

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockInitiateWithdrawal).toHaveBeenCalledTimes(1);
    expect(global.alert).not.toHaveBeenCalled();
  });

  it('disables the "Perps account" option when flag is disabled', () => {
    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    expect(
      getByTestId(MoneyTransferSheetTestIds.PERPS_ACCOUNT_OPTION),
    ).toBeDisabled();
  });

  it('does nothing when "Perps account" is pressed and flag is disabled', () => {
    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    fireEvent.press(
      getByTestId(MoneyTransferSheetTestIds.PERPS_ACCOUNT_OPTION),
    );

    expect(mockOnCloseBottomSheet).not.toHaveBeenCalled();
    expect(mockInitiatePerpsDeposit).not.toHaveBeenCalled();
  });

  it('enables the "Perps account" option when flag is enabled', () => {
    (useMoneyPerpsDeposit as jest.Mock).mockReturnValue({
      isEnabled: true,
      initiatePerpsDeposit: mockInitiatePerpsDeposit,
    });

    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    expect(
      getByTestId(MoneyTransferSheetTestIds.PERPS_ACCOUNT_OPTION),
    ).toBeEnabled();
  });

  it('closes the sheet and calls initiatePerpsDeposit when flag is enabled', () => {
    (useMoneyPerpsDeposit as jest.Mock).mockReturnValue({
      isEnabled: true,
      initiatePerpsDeposit: mockInitiatePerpsDeposit,
    });

    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    fireEvent.press(
      getByTestId(MoneyTransferSheetTestIds.PERPS_ACCOUNT_OPTION),
    );

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockInitiatePerpsDeposit).toHaveBeenCalledTimes(1);
  });

  it('hides the "Perps account" option when user is geo-blocked, even if flag is enabled', () => {
    (useMoneyPerpsDeposit as jest.Mock).mockReturnValue({
      isEnabled: true,
      initiatePerpsDeposit: mockInitiatePerpsDeposit,
    });
    (selectPerpsEligibility as unknown as jest.Mock).mockReturnValue(false);

    const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

    expect(
      queryByTestId(MoneyTransferSheetTestIds.PERPS_ACCOUNT_OPTION),
    ).toBeNull();
  });

  it('hides the "Predictions account" option while the legacy Predict deposit does not serve the Active Venue', () => {
    (useMoneyPredictDeposit as jest.Mock).mockReturnValue({
      isEnabled: true,
      initiatePredictDeposit: mockInitiatePredictDeposit,
    });
    mockIsPredictDepositAvailable = false;

    const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

    expect(
      queryByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
    ).toBeNull();
    expect(
      queryByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
    ).not.toBeNull();
  });

  it('disables the "Predictions account" option when flag is disabled', () => {
    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    expect(
      getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
    ).toBeDisabled();
  });

  it('does nothing when "Predictions account" is pressed and flag is disabled', () => {
    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    fireEvent.press(
      getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
    );

    expect(mockOnCloseBottomSheet).not.toHaveBeenCalled();
    expect(mockInitiatePredictDeposit).not.toHaveBeenCalled();
  });

  it('enables the "Predictions account" option when flag is enabled', () => {
    (useMoneyPredictDeposit as jest.Mock).mockReturnValue({
      isEnabled: true,
      initiatePredictDeposit: mockInitiatePredictDeposit,
    });

    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    expect(
      getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
    ).toBeEnabled();
  });

  it('closes the sheet and calls initiatePredictDeposit when flag is enabled', () => {
    (useMoneyPredictDeposit as jest.Mock).mockReturnValue({
      isEnabled: true,
      initiatePredictDeposit: mockInitiatePredictDeposit,
    });

    const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

    fireEvent.press(
      getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
    );

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockInitiatePredictDeposit).toHaveBeenCalledTimes(1);
  });

  it('hides the "Predictions account" option when user is geo-blocked, even if flag is enabled', () => {
    (useMoneyPredictDeposit as jest.Mock).mockReturnValue({
      isEnabled: true,
      initiatePredictDeposit: mockInitiatePredictDeposit,
    });
    mockIsPredictEligible = false;

    const { queryByTestId } = renderWithProvider(<MoneyTransferSheet />);

    expect(
      queryByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
    ).toBeNull();
  });

  describe('analytics', () => {
    it('initialises useMoneyAnalytics with MONEY_TRANSFER_MONEY_SHEET bottom_sheet_name', () => {
      renderWithProvider(<MoneyTransferSheet />);

      expect(useMoneyAnalytics).toHaveBeenCalledWith({
        bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_TRANSFER_MONEY_SHEET,
      });
    });

    it('calls trackBottomSheetViewed on mount', () => {
      renderWithProvider(<MoneyTransferSheet />);

      expect(mockTrackBottomSheetViewed).toHaveBeenCalledTimes(1);
    });

    it('calls trackSurfaceClicked with BETWEEN_ACCOUNTS component when "Another account" is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

      fireEvent.press(
        getByTestId(MoneyTransferSheetTestIds.BETWEEN_ACCOUNTS_OPTION),
      );

      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith(
        expect.objectContaining({
          component_name:
            COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_BETWEEN_ACCOUNTS,
          redirect_target: SCREEN_NAMES.MONEY_TRANSFER,
        }),
      );
    });

    it('calls trackSurfaceClicked with PERPS_ACCOUNT component when "Perps account" is pressed', () => {
      (useMoneyPerpsDeposit as jest.Mock).mockReturnValue({
        isEnabled: true,
        initiatePerpsDeposit: mockInitiatePerpsDeposit,
      });

      const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

      fireEvent.press(
        getByTestId(MoneyTransferSheetTestIds.PERPS_ACCOUNT_OPTION),
      );

      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        component_name:
          COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_PERPS_ACCOUNT,
        redirect_target: SCREEN_NAMES.MONEY_TRANSFER,
      });
    });

    it('calls trackSurfaceClicked with PREDICTIONS_ACCOUNT component when "Predictions account" is pressed', () => {
      (useMoneyPredictDeposit as jest.Mock).mockReturnValue({
        isEnabled: true,
        initiatePredictDeposit: mockInitiatePredictDeposit,
      });

      const { getByTestId } = renderWithProvider(<MoneyTransferSheet />);

      fireEvent.press(
        getByTestId(MoneyTransferSheetTestIds.PREDICTIONS_ACCOUNT_OPTION),
      );

      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        component_name:
          COMPONENT_NAMES.MONEY_TRANSFER_MONEY_SHEET_PREDICTIONS_ACCOUNT,
        redirect_target: SCREEN_NAMES.MONEY_TRANSFER,
      });
    });
  });
});
