import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import { BottomSheet } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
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
import {
  PERPS_CONSTANTS,
  PERPS_EVENT_VALUE,
  type AccountState,
} from '@metamask/perps-controller';
import { usePerpsHomeActions } from '../../hooks/usePerpsHomeActions';
import { usePerpsCrossMarginSummary } from '../../hooks/usePerpsCrossMarginSummary';
import { createPerpsCrossMarginSummaryMock } from '../../__mocks__/perpsHooksMocks';
import type { PerpsVenueBalance } from '../../hooks/stream';

const mockHandleAddFunds = jest.fn();
const mockHandleWithdraw = jest.fn();
const mockCloseEligibilityModal = jest.fn();
let mockIsEligibilityModalVisible = false;
let mockIsEligible = true;

jest.mock('../../hooks/usePerpsHomeActions', () => ({
  usePerpsHomeActions: jest.fn(() => ({
    handleAddFunds: mockHandleAddFunds,
    handleWithdraw: mockHandleWithdraw,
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
  marginUsed: string;
} | null = {
  totalBalance: '1234.56',
  spendableBalance: '1000.00',
  unrealizedPnl: '50.25',
  marginUsed: '913.64',
};

let mockAggregate: { status: 'complete' | 'partial' } | null = null;
let mockIsMultiProviderEnabled = false;
let mockIsCrossMarginEnabled = false;
let mockVenues: PerpsVenueBalance[] = [];

jest.mock('../../selectors/featureFlags', () => ({
  ...jest.requireActual('../../selectors/featureFlags'),
  selectPerpsCrossMarginEnabledFlag: () => mockIsCrossMarginEnabled,
}));

/** A complete account state; only the fields a test varies need overrides. */
const venueState = (overrides: Partial<AccountState> = {}): AccountState => ({
  totalBalance: '0',
  spendableBalance: '0',
  withdrawableBalance: '0',
  marginUsed: '0',
  unrealizedPnl: '0',
  returnOnEquity: '0',
  ...overrides,
});

jest.mock('../../hooks/usePerpsProvider', () => ({
  usePerpsProvider: jest.fn(() => ({
    isMultiProviderEnabled: mockIsMultiProviderEnabled,
  })),
}));

jest.mock('../../hooks/stream', () => ({
  usePerpsLiveAccount: jest.fn(() => ({
    account: mockPerpsAccount,
    aggregate: mockAggregate,
    isInitialLoading: false,
  })),
  usePerpsVenueBalances: jest.fn(() => ({
    venues: mockVenues,
    total: mockPerpsAccount,
    aggregate: mockAggregate,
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

const hyperliquidFunded = (
  overrides: Partial<AccountState> = {},
): PerpsVenueBalance => ({
  providerId: 'hyperliquid',
  status: 'available',
  state: venueState({
    totalBalance: '70',
    spendableBalance: '70',
    unrealizedPnl: '5.25',
    marginUsed: '95.45',
    ...overrides,
  }),
});

const lighterEmpty = (): PerpsVenueBalance => ({
  providerId: 'lighter',
  status: 'available',
  state: venueState(),
});

describe('PerpsBalanceBottomSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsEligibilityModalVisible = false;
    mockIsEligible = true;
    mockIsMultiProviderEnabled = false;
    mockIsCrossMarginEnabled = false;
    mockVenues = [];
    mockAggregate = null;
    mockPerpsAccount = {
      totalBalance: '1234.56',
      spendableBalance: '1000.00',
      unrealizedPnl: '50.25',
      marginUsed: '913.64',
    };
    Object.assign(mockCrossMarginSummary, {
      providerId: 'hyperliquid',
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

  it('renders placeholders, not zero, when the account has not loaded yet', () => {
    mockPerpsAccount = null;
    const { getByTestId } = renderSheet();

    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE),
    ).toHaveTextContent('$---');
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.AVAILABLE_VALUE),
    ).toHaveTextContent('$---');
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
    ).toHaveTextContent('$--- (--%)');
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

  it('subscribes to the cross margin summary on the single-pool sheet', () => {
    renderSheet();

    expect(jest.mocked(usePerpsCrossMarginSummary)).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: true }),
    );
  });

  describe('per-exchange breakdown (Lighter flag on, two exchanges reporting)', () => {
    beforeEach(() => {
      mockIsMultiProviderEnabled = true;
      mockIsCrossMarginEnabled = true;
    });

    it('does not subscribe to the single-pool cross margin summary', () => {
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      renderSheet();

      expect(jest.mocked(usePerpsCrossMarginSummary)).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('titles the sheet Your perps account and shows the total with its P&L', () => {
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      const { getByText, getByTestId, queryByTestId } = renderSheet();

      expect(
        getByText(strings('perps.balance_bottom_sheet.title')),
      ).toBeOnTheScreen();
      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE),
      ).toHaveTextContent('$1,234.56');
      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
      ).toHaveTextContent('+$50.25 (+5.5%)');
      expect(
        queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.AVAILABLE_VALUE),
      ).not.toBeOnTheScreen();
    });

    it('has no close button on the per-exchange sheet', () => {
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      const { queryByTestId } = renderSheet();

      expect(
        queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.CLOSE_BUTTON),
      ).not.toBeOnTheScreen();
    });

    it('shows a negative P&L percentage with a minus', () => {
      mockVenues = [
        hyperliquidFunded({ unrealizedPnl: '-5.25' }),
        lighterEmpty(),
      ];
      const { getByTestId } = renderSheet();

      expect(
        getByTestId(getPerpsBalanceVenueSelector.pnl('hyperliquid')),
      ).toHaveTextContent('-$5.25 (-5.5%)');
    });

    it('shows each exchange with its own available and unrealized P&L', () => {
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      const { getByTestId } = renderSheet();

      expect(
        getByTestId(getPerpsBalanceVenueSelector.balance('hyperliquid')),
      ).toHaveTextContent('$70');
      expect(
        getByTestId(getPerpsBalanceVenueSelector.pnl('hyperliquid')),
      ).toHaveTextContent('+$5.25 (+5.5%)');
      expect(
        getByTestId(getPerpsBalanceVenueSelector.balance('lighter')),
      ).toHaveTextContent('$0');
      expect(
        getByTestId(getPerpsBalanceVenueSelector.pnl('lighter')),
      ).toHaveTextContent(/^-$/);
    });

    it('truncates Available to cents so it never exceeds what can be withdrawn', () => {
      mockVenues = [
        hyperliquidFunded({
          totalBalance: '12.345678',
          spendableBalance: '12.345678',
        }),
        lighterEmpty(),
      ];
      const { getByTestId } = renderSheet();

      expect(
        getByTestId(getPerpsBalanceVenueSelector.balance('hyperliquid')),
      ).toHaveTextContent('$12.34');
    });

    it('shows the Default tag on the default exchange only', () => {
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      const { getByTestId, queryByTestId } = renderSheet();

      expect(
        getByTestId(getPerpsBalanceVenueSelector.defaultTag('hyperliquid')),
      ).toHaveTextContent('Default');
      expect(
        queryByTestId(getPerpsBalanceVenueSelector.defaultTag('lighter')),
      ).not.toBeOnTheScreen();
    });

    it('shows the cross margin metric rows only on a funded exchange card', () => {
      mockIsCrossMarginEnabled = true;
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      const { getByTestId, queryByTestId } = renderSheet();

      expect(
        getByTestId(
          getPerpsBalanceVenueSelector.metricSelectors('hyperliquid')
            .accountRatioValue,
        ),
      ).toBeOnTheScreen();
      expect(
        getByTestId(
          getPerpsBalanceVenueSelector.metricSelectors('hyperliquid')
            .crossMarginUsageValue,
        ),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(
          getPerpsBalanceVenueSelector.metricSelectors('lighter')
            .accountRatioValue,
        ),
      ).not.toBeOnTheScreen();
    });

    it('hides per-exchange cross margin metrics when the cross margin flag is off', () => {
      mockIsCrossMarginEnabled = false;
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      const { queryByTestId } = renderSheet();

      expect(
        queryByTestId(
          getPerpsBalanceVenueSelector.metricSelectors('hyperliquid')
            .accountRatioValue,
        ),
      ).not.toBeOnTheScreen();
    });

    it('opens the explanation from a metric label on a venue card', () => {
      mockIsCrossMarginEnabled = true;
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      const { getByTestId } = renderSheet();

      fireEvent.press(
        getByTestId(
          getPerpsBalanceVenueSelector.metricSelectors('hyperliquid')
            .accountRatioLabel,
        ),
      );

      expect(
        getByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
      ).toBeOnTheScreen();
    });

    it('shows an error on the failed exchange card and keeps the other card figures', () => {
      mockAggregate = { status: 'partial' };
      mockVenues = [
        hyperliquidFunded(),
        {
          providerId: 'lighter',
          status: 'unavailable',
          error: 'Account state failed',
        },
      ];
      const { getByTestId, queryByTestId } = renderSheet();

      expect(
        getByTestId(getPerpsBalanceVenueSelector.error('lighter')),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(getPerpsBalanceVenueSelector.balance('lighter')),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(getPerpsBalanceVenueSelector.balance('hyperliquid')),
      ).toHaveTextContent('$70');
      expect(
        getByTestId(
          getPerpsBalanceVenueSelector.metricSelectors('hyperliquid')
            .accountRatioValue,
        ),
      ).toBeOnTheScreen();
    });

    it('does not present a partial total as the full total', () => {
      mockAggregate = { status: 'partial' };
      mockVenues = [
        hyperliquidFunded(),
        { providerId: 'lighter', status: 'pending' },
      ];
      const { getByTestId, queryByText } = renderSheet();

      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE),
      ).toHaveTextContent(PERPS_CONSTANTS.FallbackPriceDisplay);
      expect(queryByText('$1,234.56')).toBeNull();
      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
      ).toHaveTextContent(
        new RegExp(`^${PERPS_CONSTANTS.FallbackDataDisplay}$`),
      );
    });

    it('shows no total when every exchange is unavailable and there is no aggregate yet', () => {
      mockAggregate = null;
      mockVenues = [
        { providerId: 'hyperliquid', status: 'unavailable' },
        { providerId: 'lighter', status: 'unavailable' },
      ];
      const { getByTestId } = renderSheet();

      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE),
      ).toHaveTextContent(PERPS_CONSTANTS.FallbackPriceDisplay);
      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
      ).toHaveTextContent(
        new RegExp(`^${PERPS_CONSTANTS.FallbackDataDisplay}$`),
      );
    });

    it('offers Add funds when nothing is funded and every exchange reported', () => {
      mockVenues = [
        { ...hyperliquidFunded({ totalBalance: '0', spendableBalance: '0' }) },
        lighterEmpty(),
      ];
      const onClose = jest.fn();
      const { getByTestId } = renderSheet({ onClose });

      fireEvent.press(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON),
      );

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(mockHandleAddFunds).toHaveBeenCalledTimes(1);
    });

    it('has no Add funds footer when an exchange is funded', () => {
      mockVenues = [hyperliquidFunded(), lighterEmpty()];
      const { queryByTestId } = renderSheet();

      expect(
        queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON),
      ).not.toBeOnTheScreen();
    });

    it('has no Add funds footer while an exchange is still pending', () => {
      mockVenues = [
        { providerId: 'lighter', status: 'pending' },
        { ...hyperliquidFunded({ totalBalance: '0', spendableBalance: '0' }) },
      ];
      const { queryByTestId } = renderSheet();

      expect(
        queryByTestId(PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON),
      ).not.toBeOnTheScreen();
    });

    it('keeps the single-pool sheet when only one venue reports', () => {
      mockVenues = [hyperliquidFunded()];
      const { getByTestId, queryByText } = renderSheet();

      expect(
        queryByText(strings('perps.balance_bottom_sheet.title')),
      ).toBeNull();
      expect(
        getByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
      ).toBeOnTheScreen();
    });
  });

  it('keeps the single-pool sheet when the Lighter flag is off, even with two venues', () => {
    mockIsMultiProviderEnabled = false;
    mockVenues = [hyperliquidFunded(), lighterEmpty()];
    const { getByTestId, queryByTestId, queryByText } = renderSheet();

    expect(queryByText(strings('perps.balance_bottom_sheet.title'))).toBeNull();
    expect(
      getByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(getPerpsBalanceVenueSelector.row('lighter')),
    ).not.toBeOnTheScreen();
  });
});
