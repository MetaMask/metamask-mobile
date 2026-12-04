import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import { BottomSheet } from '@metamask/design-system-react-native';
import PerpsBalanceBottomSheet from './PerpsBalanceBottomSheet';
import PerpsBottomSheetTooltip from '../PerpsBottomSheetTooltip';
import {
  getPerpsBalanceVenueSelector,
  getPerpsCrossMarginSummaryLabelSelector,
  PerpsBalanceBottomSheetSelectorsIDs,
  PerpsTradeSheetSelectorsIDs,
} from '../../Perps.testIds';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { PERPS_EVENT_VALUE } from '@metamask/perps-controller';
import { usePerpsHomeActions } from '../../hooks/usePerpsHomeActions';
import { createPerpsCrossMarginSummaryMock } from '../../__mocks__/perpsHooksMocks';

const mockHandleAddFunds = jest.fn();
const mockHandleWithdraw = jest.fn();
const mockHandleDepositToProvider = jest.fn();
const mockHandleWithdrawFromProvider = jest.fn();
const mockCloseEligibilityModal = jest.fn();
let mockIsEligibilityModalVisible = false;
let mockIsEligible = true;

jest.mock('../../hooks/usePerpsHomeActions', () => ({
  usePerpsHomeActions: jest.fn(() => ({
    handleAddFunds: mockHandleAddFunds,
    handleWithdraw: mockHandleWithdraw,
    handleDepositToProvider: mockHandleDepositToProvider,
    handleWithdrawFromProvider: mockHandleWithdrawFromProvider,
    isEligibilityModalVisible: mockIsEligibilityModalVisible,
    closeEligibilityModal: mockCloseEligibilityModal,
    isEligible: mockIsEligible,
    isProcessing: false,
    error: null,
  })),
}));

let mockPerpsAccount: {
  totalBalance: string;
  spendableBalance: string;
  unrealizedPnl: string;
  returnOnEquity: string;
} | null = {
  totalBalance: '1234.56',
  spendableBalance: '1000.00',
  unrealizedPnl: '50.25',
  returnOnEquity: '5.5',
};

let mockIsMultiProviderEnabled = false;
let mockVenues: {
  providerId: 'hyperliquid' | 'lighter';
  status: 'available' | 'unavailable' | 'pending';
  state?: {
    spendableBalance: string;
    totalBalance: string;
  };
}[] = [];

jest.mock('../../hooks/usePerpsProvider', () => ({
  usePerpsProvider: jest.fn(() => ({
    isMultiProviderEnabled: mockIsMultiProviderEnabled,
  })),
}));

jest.mock('../../hooks/stream', () => ({
  usePerpsLiveAccount: jest.fn(() => ({
    account: mockPerpsAccount,
    isInitialLoading: false,
  })),
  usePerpsVenueBalances: jest.fn(() => ({
    venues: mockVenues,
    total: mockPerpsAccount,
    aggregate: null,
    isInitialLoading: false,
  })),
}));

const mockCrossMarginSummary = createPerpsCrossMarginSummaryMock({
  isCrossMarginEnabled: true,
});

jest.mock('../../hooks/usePerpsCrossMarginSummary', () => ({
  usePerpsCrossMarginSummary: jest.fn(() => mockCrossMarginSummary),
}));

jest.mock('../PerpsBottomSheetTooltip', () => {
  const { View, Text } = jest.requireActual('react-native');
  return jest.fn(({ isVisible, testID, onClose }) =>
    isVisible ? (
      // eslint-disable-next-line react/no-unknown-property
      <View testID={testID} onTouchEnd={onClose}>
        <Text>Mock Geo Block Tooltip</Text>
      </View>
    ) : null,
  );
});

const renderSheet = (
  props: Partial<React.ComponentProps<typeof PerpsBalanceBottomSheet>> = {},
  privacyMode = false,
) =>
  renderWithProvider(
    <PerpsBalanceBottomSheet
      isVisible
      onClose={jest.fn()}
      buttonLocation={PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME}
      {...props}
    />,
    {
      state: {
        engine: {
          backgroundState: {
            ...backgroundState,
            PreferencesController: {
              ...backgroundState.PreferencesController,
              privacyMode,
            },
          },
        },
      },
    },
  );

describe('PerpsBalanceBottomSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsEligibilityModalVisible = false;
    mockIsEligible = true;
    mockIsMultiProviderEnabled = false;
    mockVenues = [];
    mockPerpsAccount = {
      totalBalance: '1234.56',
      spendableBalance: '1000.00',
      unrealizedPnl: '50.25',
      returnOnEquity: '5.5',
    };
    Object.assign(mockCrossMarginSummary, {
      hasCrossExposure: false,
      accountRatio: undefined,
      maintenanceMargin: undefined,
      accountLeverage: undefined,
      crossMarginUsage: undefined,
    });
  });

  it('renders nothing when not visible', () => {
    const { queryByTestId } = renderSheet({ isVisible: false });

    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it.each([
    PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
    PERPS_EVENT_VALUE.BUTTON_LOCATION.PERP_MARKET_DETAILS,
  ])('attributes deposit and withdraw to the %s opener', (buttonLocation) => {
    renderSheet({ buttonLocation });

    expect(usePerpsHomeActions).toHaveBeenCalledWith({ buttonLocation });
  });

  it('renders the sheet with balance, available, and PnL values', () => {
    const { getByTestId } = renderSheet();

    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE),
    ).toHaveTextContent('$1,234.56');
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.AVAILABLE_VALUE),
    ).toHaveTextContent('$1,000');
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
    ).toHaveTextContent('+$50.25 (+5.5%)');
  });

  it('defaults balance values to zero when the account has not loaded yet', () => {
    mockPerpsAccount = null;
    const { getByTestId } = renderSheet();

    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE),
    ).toHaveTextContent('$0');
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.AVAILABLE_VALUE),
    ).toHaveTextContent('$0');
  });

  it('closes the sheet when the close button is pressed', () => {
    const onClose = jest.fn();
    const { getByTestId } = renderSheet({ onClose });

    fireEvent.press(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.CLOSE_BUTTON),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not render the history button', () => {
    const { queryByTestId } = renderSheet();

    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.HISTORY_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('closes the sheet and invokes handleWithdraw when the withdraw button is pressed', () => {
    const onClose = jest.fn();
    const { getByTestId } = renderSheet({ onClose });

    fireEvent.press(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockHandleWithdraw).toHaveBeenCalledTimes(1);
  });

  it('closes the sheet and invokes handleAddFunds when the add funds button is pressed', () => {
    const onClose = jest.fn();
    const { getByTestId } = renderSheet({ onClose });

    fireEvent.press(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockHandleAddFunds).toHaveBeenCalledTimes(1);
  });

  it('does not close the sheet when add funds is pressed while geo-blocked, so the eligibility tooltip can still render', () => {
    mockIsEligible = false;
    const onClose = jest.fn();
    const { getByTestId } = renderSheet({ onClose });

    fireEvent.press(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON),
    );

    expect(onClose).not.toHaveBeenCalled();
    expect(mockHandleAddFunds).toHaveBeenCalledTimes(1);
  });

  it('keeps the geo-block tooltip visible after add funds is pressed while ineligible', () => {
    mockIsEligible = false;
    mockIsEligibilityModalVisible = true;
    const { getByTestId } = renderSheet();

    fireEvent.press(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON),
    );

    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
      ),
    ).toBeOnTheScreen();
  });

  it('renders the geo-block tooltip when the eligibility modal is visible', () => {
    mockIsEligibilityModalVisible = true;
    const { getByTestId } = renderSheet();

    expect(
      getByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
      ),
    ).toBeOnTheScreen();
  });

  it('does not render the geo-block tooltip when the eligibility modal is hidden', () => {
    const { queryByTestId } = renderSheet();

    expect(
      queryByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
      ),
    ).not.toBeOnTheScreen();
  });

  it('does not render the cross margin summary without cross exposure', () => {
    const { queryByTestId } = renderSheet();

    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.CROSS_MARGIN_SUMMARY),
    ).not.toBeOnTheScreen();
  });

  it('shows a placeholder for cross margin metrics that cannot be computed', () => {
    Object.assign(mockCrossMarginSummary, { hasCrossExposure: true });

    const { getByTestId, queryByTestId } = renderSheet();

    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE),
    ).toHaveTextContent('--');
    expect(
      queryByTestId(
        `${PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE}-tone`,
      ),
    ).not.toBeOnTheScreen();
  });

  // Unit rather than component-view: this sheet is not a route, and the
  // cross-margin branch is already driven by the hook mock in this file.
  it('replaces the account summary with the explanation and restores it on back', () => {
    const previousExposure = mockCrossMarginSummary.hasCrossExposure;
    Object.assign(mockCrossMarginSummary, { hasCrossExposure: true });

    try {
      const { getByTestId, queryByTestId } = renderSheet();

      fireEvent.press(
        getByTestId(getPerpsCrossMarginSummaryLabelSelector('account_ratio')),
      );

      expect(
        getByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
      ).toBeOnTheScreen();
      // The explanation is the sheet's own content. The standalone tooltip
      // sheet, which used to stack on top, is never asked to show it.
      expect(
        jest
          .mocked(PerpsBottomSheetTooltip)
          .mock.calls.some(([props]) => props.contentKey === 'account_ratio'),
      ).toBe(false);
      expect(
        queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        getByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
      );

      expect(
        queryByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
      ).toBeOnTheScreen();
      expect(
        getByTestId(getPerpsCrossMarginSummaryLabelSelector('account_ratio')),
      ).toBeOnTheScreen();
    } finally {
      Object.assign(mockCrossMarginSummary, {
        hasCrossExposure: previousExposure,
      });
    }
  });

  it('shows the account summary again after the sheet is dismissed from the explanation', () => {
    const previousExposure = mockCrossMarginSummary.hasCrossExposure;
    Object.assign(mockCrossMarginSummary, { hasCrossExposure: true });

    try {
      const onClose = jest.fn();
      const { getByTestId, queryByTestId, UNSAFE_getByType } = renderSheet({
        onClose,
      });

      fireEvent.press(
        getByTestId(getPerpsCrossMarginSummaryLabelSelector('account_ratio')),
      );
      expect(
        getByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
      ).toBeOnTheScreen();

      // Swipe, backdrop and hardware back all reach the sheet's onClose.
      act(() => {
        UNSAFE_getByType(BottomSheet).props.onClose();
      });

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(
        queryByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
      ).toBeOnTheScreen();
    } finally {
      Object.assign(mockCrossMarginSummary, {
        hasCrossExposure: previousExposure,
      });
    }
  });

  it('hides balance, available, and PnL values when privacy mode is enabled', () => {
    const { getByTestId, queryByText } = renderSheet({}, true);

    expect(queryByText('$1,234.56')).toBeNull();
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE),
    ).toBeOnTheScreen();
  });

  it('lists each exchange, tags the default, and keeps a failed exchange off zero', () => {
    mockIsMultiProviderEnabled = true;
    mockVenues = [
      {
        providerId: 'lighter',
        status: 'available',
        state: { spendableBalance: '50', totalBalance: '50' },
      },
      {
        providerId: 'hyperliquid',
        status: 'unavailable',
      },
    ];
    const { getByTestId, queryByTestId } = renderSheet();

    expect(
      getByTestId(getPerpsBalanceVenueSelector.row('hyperliquid')),
    ).toBeOnTheScreen();
    expect(
      getByTestId(getPerpsBalanceVenueSelector.defaultTag('hyperliquid')),
    ).toHaveTextContent('Default');
    expect(
      getByTestId(getPerpsBalanceVenueSelector.error('hyperliquid')),
    ).toHaveTextContent("Couldn't load this balance");
    expect(
      queryByTestId(getPerpsBalanceVenueSelector.balance('hyperliquid')),
    ).toBeNull();
    expect(
      getByTestId(getPerpsBalanceVenueSelector.balance('lighter')),
    ).toHaveTextContent('$50');
    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
    ).toBeNull();

    fireEvent.press(
      getByTestId(getPerpsBalanceVenueSelector.deposit('lighter')),
    );
    expect(mockHandleDepositToProvider).toHaveBeenCalledWith('lighter');
  });

  it('keeps the breakdown to venue rows: no combined P&L, cross margin summary or shared footer (TAT-4415)', () => {
    mockIsMultiProviderEnabled = true;
    Object.assign(mockCrossMarginSummary, {
      hasCrossExposure: true,
      accountRatio: 0.2,
      maintenanceMargin: 100,
      accountLeverage: 2,
      crossMarginUsage: 0.4,
    });
    mockVenues = [
      {
        providerId: 'hyperliquid',
        status: 'available',
        state: { spendableBalance: '70', totalBalance: '70' },
      },
      {
        providerId: 'lighter',
        status: 'available',
        state: { spendableBalance: '50', totalBalance: '50' },
      },
    ];
    const { getByTestId, queryByTestId } = renderSheet();

    expect(
      getByTestId(getPerpsBalanceVenueSelector.row('hyperliquid')),
    ).toBeOnTheScreen();
    expect(
      getByTestId(getPerpsBalanceVenueSelector.row('lighter')),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
    ).toBeNull();
    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.AVAILABLE_VALUE),
    ).toBeNull();
    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.CROSS_MARGIN_SUMMARY),
    ).toBeNull();
    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON),
    ).toBeNull();
    expect(
      queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
    ).toBeNull();
  });

  it('keeps the full single-pool sheet when only one exchange reports', () => {
    mockIsMultiProviderEnabled = true;
    Object.assign(mockCrossMarginSummary, {
      hasCrossExposure: true,
      accountRatio: 0.2,
      maintenanceMargin: 100,
      accountLeverage: 2,
      crossMarginUsage: 0.4,
    });
    mockVenues = [
      {
        providerId: 'hyperliquid',
        status: 'available',
        state: { spendableBalance: '70', totalBalance: '70' },
      },
    ];
    const { getByTestId, queryByTestId } = renderSheet();

    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.CROSS_MARGIN_SUMMARY),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(getPerpsBalanceVenueSelector.row('hyperliquid')),
    ).toBeNull();
  });
});
