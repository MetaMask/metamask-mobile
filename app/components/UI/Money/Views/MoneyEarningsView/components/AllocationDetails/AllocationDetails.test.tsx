import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { Skeleton, TextColor } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import {
  COMPONENT_NAMES,
  MONEY_TOOLTIP_NAMES,
  MONEY_TOOLTIP_TYPES,
} from '../../../../constants/moneyEvents';
import { useMoneyAnalytics } from '../../../../hooks/useMoneyAnalytics';
import AllocationDetails from './AllocationDetails';
import type { AllocationDetailsModel } from './AllocationDetails.model';
import { AllocationDetailsTestIds } from './AllocationDetails.testIds';

const mockNavigate = jest.fn();
const mockTrackTooltipClicked = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
  }),
}));

jest.mock('../../../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

const DEFAULT_MODEL: AllocationDetailsModel = {
  averageApyPercent: 5.2,
  incentivesRatePercent: 1,
  platformFeePercent: 1,
  performanceFeePercent: 9.1,
};

const renderAllocationDetails = (
  props: Partial<React.ComponentProps<typeof AllocationDetails>> = {},
): ReturnType<typeof renderWithProvider> =>
  renderWithProvider(<AllocationDetails model={DEFAULT_MODEL} {...props} />);

describe('AllocationDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useMoneyAnalytics).mockReturnValue({
      trackTooltipClicked: mockTrackTooltipClicked,
    } as unknown as ReturnType<typeof useMoneyAnalytics>);
  });

  it('renders a loading placeholder for the 30-day average APY', () => {
    const { getByTestId, getByText, queryByText } = renderAllocationDetails({
      isApyLoading: true,
    });

    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('average-apy')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.earnings.allocation_details.average_apy')),
    ).toBeOnTheScreen();
    expect(
      queryByText(strings('money.earnings.unavailable')),
    ).not.toBeOnTheScreen();
  });

  it('disables the loading skeleton animation when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderAllocationDetails({
      animationsEnabled: false,
      isApyLoading: true,
    });

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual([
      false,
    ]);
  });

  it('renders detail rows in the specified order', () => {
    const { getAllByTestId, getByTestId } = renderAllocationDetails();

    expect(
      getAllByTestId(/money-allocation-details-label-/).map(
        (row) => row.props.testID,
      ),
    ).toEqual([
      AllocationDetailsTestIds.LABEL('vault'),
      AllocationDetailsTestIds.LABEL('base-asset'),
      AllocationDetailsTestIds.LABEL('average-apy'),
      AllocationDetailsTestIds.LABEL('incentives-rate'),
      AllocationDetailsTestIds.LABEL('platform-fee'),
      AllocationDetailsTestIds.LABEL('performance-fee'),
      AllocationDetailsTestIds.LABEL('lockup-period'),
      AllocationDetailsTestIds.LABEL('managed-by'),
      AllocationDetailsTestIds.LABEL('monitored-by'),
    ]);

    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('vault')),
    ).toHaveTextContent(strings('money.earnings.allocation_details.vault'));
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('vault')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.vault_value'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('base-asset')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.base_asset'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('base-asset')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.base_asset_value'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('incentives-rate')),
    ).toHaveTextContent('1%');
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('platform-fee')),
    ).toHaveTextContent('1%');
    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('performance-fee')),
    ).toHaveTextContent('9.1%');
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('average-apy')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.average_apy'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('lockup-period')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.lockup_period'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('managed-by')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.managed_by'),
    );
    expect(
      getByTestId(AllocationDetailsTestIds.LABEL('monitored-by')),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.monitored_by'),
    );
  });

  it('renders a positive 30-day average APY with success color', () => {
    const { getByTestId, UNSAFE_getAllByProps: getAllByProps } =
      renderAllocationDetails();
    const apyValue = getByTestId(AllocationDetailsTestIds.VALUE('average-apy'));

    expect(apyValue).toHaveTextContent(
      strings('money.earnings.allocation_details.average_apy_value', {
        value: 5.2,
      }),
    );
    expect(
      getAllByProps({
        testID: AllocationDetailsTestIds.VALUE('average-apy'),
      }).find((node) => node.props.color !== undefined)?.props.color,
    ).toBe(TextColor.SuccessDefault);
  });

  it('renders zero APY as a dash with default color', () => {
    const { getByTestId, UNSAFE_getAllByProps: getAllByProps } =
      renderAllocationDetails({
        model: { ...DEFAULT_MODEL, averageApyPercent: 0 },
      });
    const apyValue = getByTestId(AllocationDetailsTestIds.VALUE('average-apy'));

    expect(apyValue).toHaveTextContent(
      strings('money.earnings.allocation_details.average_apy_zero'),
    );
    expect(
      getAllByProps({
        testID: AllocationDetailsTestIds.VALUE('average-apy'),
      }).find((node) => node.props.color !== undefined)?.props.color,
    ).toBe(TextColor.TextDefault);
  });

  it('renders unavailable APY with default color', () => {
    const { getByTestId, UNSAFE_getAllByProps: getAllByProps } =
      renderAllocationDetails({
        model: { ...DEFAULT_MODEL, averageApyPercent: undefined },
      });
    const apyValue = getByTestId(AllocationDetailsTestIds.VALUE('average-apy'));

    expect(apyValue).toHaveTextContent(strings('money.earnings.unavailable'));
    expect(
      getAllByProps({
        testID: AllocationDetailsTestIds.VALUE('average-apy'),
      }).find((node) => node.props.color !== undefined)?.props.color,
    ).toBe(TextColor.TextDefault);
  });

  it('renders composition rate skeletons while composition data loads', () => {
    const { getByTestId, UNSAFE_getAllByType: getAllByType } =
      renderAllocationDetails({ isCompositionLoading: true });

    expect(
      getByTestId(AllocationDetailsTestIds.VALUE('incentives-rate')),
    ).toBeOnTheScreen();
    expect(getAllByType(Skeleton)).toHaveLength(3);
  });

  it('configures the allocation component for analytics', () => {
    renderAllocationDetails();

    expect(useMoneyAnalytics).toHaveBeenCalledWith({
      component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_ALLOCATION,
    });
  });

  it.each([
    {
      feeKey: 'platform-fee',
      tooltipName: MONEY_TOOLTIP_NAMES.VAULT_PLATFORM_FEE,
    },
    {
      feeKey: 'performance-fee',
      tooltipName: MONEY_TOOLTIP_NAMES.VAULT_PERFORMANCE_FEE,
    },
    {
      feeKey: 'incentives-rate',
      tooltipName: MONEY_TOOLTIP_NAMES.VAULT_INCENTIVES_RATE,
    },
  ])('tracks the $feeKey tooltip press', ({ feeKey, tooltipName }) => {
    const { getByTestId } = renderAllocationDetails();

    fireEvent.press(getByTestId(AllocationDetailsTestIds.LABEL(feeKey)));

    expect(mockTrackTooltipClicked).toHaveBeenCalledWith({
      tooltip_name: tooltipName,
      tooltip_type: MONEY_TOOLTIP_TYPES.INFO,
    });
  });
});
